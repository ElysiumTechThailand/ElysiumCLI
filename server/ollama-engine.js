/**
 * Ollama Engine (Elysium fork)
 *
 * Talks to an Ollama-compatible HTTP API (default: Elysium Tech LAN llm-router
 * at http://192.168.1.115:11435 → NUC RTX 5080 primary). Streams NDJSON chunks
 * back into the CloudCLI WebSocket writer using the same normalized event
 * shape every other provider produces.
 *
 * Unlike claude/cursor/codex/gemini, there is no subprocess to spawn — Ollama
 * is a long-running HTTP service. We keep a Map of active AbortControllers so
 * abort-session can cancel an in-flight stream.
 *
 * @module ollama-engine
 */

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sessionManager from './sessionManager.js';
import { createNormalizedMessage } from './shared/utils.js';

const PROVIDER = 'ollama';

/**
 * Resolve the Ollama base URL. Per ET policy, the default points at the
 * llm-router which transparently fails over NUC→QNAP-CPU — but the boss rule is
 * "NEVER use QNAP CPU fallback". The engine checks /health and refuses to start
 * a session unless activeName === 'primary'.
 */
function getBaseUrl() {
  return (
    process.env.OLLAMA_BASE_URL ||
    process.env.OLLAMA_HOST ||
    'http://192.168.1.115:11435'
  ).replace(/\/$/, '');
}

/**
 * Active sessions: sessionId → { controller, model, startedAt }.
 * @type {Map<string, { controller: AbortController, model: string, startedAt: number }>}
 */
const activeSessions = new Map();

/**
 * Probe the router /health to confirm the NUC primary is serving.
 * Returns { ok, activeName, primaryUp, message }.
 */
export async function probeOllamaHealth() {
  const url = `${getBaseUrl()}/health`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, activeName: null, primaryUp: false, message: `health HTTP ${res.status}` };
    }
    const data = await res.json().catch(() => ({}));
    const activeName = data.activeName ?? null;
    const primaryUp = Boolean(data.primary?.up);
    const isPrimary = activeName === 'primary';
    return {
      ok: isPrimary && primaryUp,
      activeName,
      primaryUp,
      message: isPrimary && primaryUp
        ? 'NUC primary is serving'
        : `Router active="${activeName}", primary.up=${primaryUp} — refusing to use QNAP CPU fallback`,
    };
  } catch (err) {
    return {
      ok: false,
      activeName: null,
      primaryUp: false,
      message: `health probe failed: ${err.message || err}`,
    };
  }
}

/**
 * Auto-wake support (boss request: "Can I have ollama chat that turns on NUC
 * automatically").
 *
 * The llm-router exposes:
 *   POST /admin/wake     → broadcasts WoL magic packet to the NUC's MAC (requires NUC_TOKEN)
 *   GET  /health         → { activeName, primary: { up } }
 * We POST /admin/wake then poll /health until primary.up === true (or timeout).
 *
 * Token lookup matches the bash `nuc.sh` helper:
 *   1. process.env.NUC_TOKEN
 *   2. /workspace/ESS-Studio/.secrets/nuc-token
 *   3. ~/.claude/.secrets/nuc-token
 *
 * Disable auto-wake by setting OLLAMA_AUTO_WAKE=0 in the container env.
 */
const AUTO_WAKE_ENABLED = process.env.OLLAMA_AUTO_WAKE !== '0';
const WAKE_TIMEOUT_MS = Number(process.env.OLLAMA_WAKE_TIMEOUT_MS) || 180000; // 3 min
const WAKE_POLL_MS = 4000;

const NUC_TOKEN_PATHS = [
  '/workspace/ESS-Studio/.secrets/nuc-token',
  `${process.env.HOME || '/home/claude'}/.claude/.secrets/nuc-token`,
];

function loadNucToken() {
  if (process.env.NUC_TOKEN) return process.env.NUC_TOKEN.trim();
  for (const p of NUC_TOKEN_PATHS) {
    try {
      const v = readFileSync(p, 'utf8').trim();
      if (v) return v;
    } catch (_e) { /* file missing — try next */ }
  }
  return '';
}

async function postWake(token) {
  const url = `${getBaseUrl()}/admin/wake`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    return { ok: res.ok, status: res.status, body: await res.text().catch(() => '') };
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, status: 0, body: err.message || String(err) };
  }
}

/**
 * Try to wake the NUC. Emits status updates to `writer` (if provided) so the
 * client sees "Waking NUC…" rather than a silent stall.
 *
 * Returns { ok, message }. On `ok: true`, primary is up and ready for chat.
 */
export async function wakeNucWithStatus(writer, sessionId) {
  const emit = (text, kind = 'status') => {
    if (!writer || typeof writer.send !== 'function') return;
    writer.send(createNormalizedMessage({
      sessionId: sessionId || '',
      provider: PROVIDER,
      kind,
      text,
      content: text,
      canInterrupt: true,
    }));
  };

  // Check first — caller may have called this without verifying.
  const initial = await probeOllamaHealth();
  if (initial.ok) return { ok: true, message: 'already up' };

  const token = loadNucToken();
  if (!token) {
    return {
      ok: false,
      message: 'NUC is asleep and no wake token is configured. Set NUC_TOKEN or drop the token at /workspace/ESS-Studio/.secrets/nuc-token.',
    };
  }

  emit('NUC is asleep — sending wake-on-LAN packet and waiting for boot…');
  const wakeRes = await postWake(token);
  if (!wakeRes.ok && wakeRes.status !== 200) {
    if (wakeRes.status === 401 || wakeRes.status === 503) {
      return {
        ok: false,
        message: `Router refused wake (HTTP ${wakeRes.status}). Token may be wrong, or the router is missing NUC_MAC/NUC_SHUTDOWN_CMD config.`,
      };
    }
    return {
      ok: false,
      message: `Wake call failed: ${wakeRes.status ? `HTTP ${wakeRes.status}` : wakeRes.body}`,
    };
  }

  emit('Wake packet sent. Polling NUC health every 4s…');
  const startedAt = Date.now();
  let lastEmittedSecond = 0;
  while (Date.now() - startedAt < WAKE_TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, WAKE_POLL_MS));
    const probe = await probeOllamaHealth();
    if (probe.ok) {
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      emit(`NUC primary online after ${elapsed}s — starting your request.`);
      return { ok: true, message: `up after ${elapsed}s` };
    }
    const elapsed = Math.round((Date.now() - startedAt) / 1000);
    // Throttle status emits to once per ~10s so we don't spam the UI.
    if (elapsed - lastEmittedSecond >= 10) {
      emit(`Still waiting for NUC… (${elapsed}s elapsed)`);
      lastEmittedSecond = elapsed;
    }
  }
  return {
    ok: false,
    message: `NUC did not come up within ${Math.round(WAKE_TIMEOUT_MS / 1000)}s. It may be powered off at the wall, or NIC WoL is disabled in BIOS.`,
  };
}

/**
 * List available models from /api/tags.
 */
export async function listOllamaModels() {
  const url = `${getBaseUrl()}/api/tags`;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    return Array.isArray(data?.models) ? data.models : [];
  } catch (err) {
    console.warn(`[Ollama] /api/tags failed: ${err.message || err}`);
    return [];
  }
}

/**
 * Cancel an in-flight Ollama session by sessionId.
 * Returns true if a session was found and aborted.
 */
export function abortOllamaSession(sessionId) {
  const entry = activeSessions.get(sessionId);
  if (!entry) return false;
  try {
    entry.controller.abort();
  } catch (_e) {
    /* ignore */
  }
  activeSessions.delete(sessionId);
  return true;
}

export function isOllamaSessionActive(sessionId) {
  return activeSessions.has(sessionId);
}

export function getActiveOllamaSessions() {
  return Array.from(activeSessions.keys());
}

/**
 * Run a single user turn against Ollama. Streams content back via the writer.
 *
 * @param {string} command - User prompt
 * @param {{
 *   sessionId?: string,
 *   model?: string,
 *   projectPath?: string,
 *   cwd?: string,
 *   systemPrompt?: string,
 *   sessionSummary?: string,
 * }} options
 * @param {{ send: (obj: any) => void, getSessionId?: () => string|null, setSessionId?: (id: string) => void }} writer
 */
export async function queryOllama(command, options = {}, writer) {
  const requestedModel = options.model || 'qwen2.5-coder:14b';
  const baseUrl = getBaseUrl();

  // 1. Health gate — never fan out to QNAP CPU fallback (ET policy 2026-05-28).
  //    If NUC is asleep AND auto-wake is enabled (default), try to wake first
  //    so the user doesn't have to drop to a shell. Status updates stream to
  //    the UI so the user sees "Waking NUC…" rather than a silent wait.
  let health = await probeOllamaHealth();
  if (!health.ok) {
    if (AUTO_WAKE_ENABLED) {
      const wakeRes = await wakeNucWithStatus(writer, options.sessionId);
      if (wakeRes.ok) {
        health = await probeOllamaHealth();
      } else {
        writer.send(createNormalizedMessage({
          sessionId: options.sessionId || '',
          provider: PROVIDER,
          kind: 'error',
          content: `Couldn't auto-wake NUC: ${wakeRes.message}`,
        }));
        writer.send(createNormalizedMessage({
          sessionId: options.sessionId || '',
          provider: PROVIDER,
          kind: 'complete',
        }));
        return;
      }
    }
    if (!health.ok) {
      writer.send(createNormalizedMessage({
        sessionId: options.sessionId || '',
        provider: PROVIDER,
        kind: 'error',
        content: `NUC is offline — ${health.message}. Wake it: \`bash /workspace/ESS-Studio/06_tools/scripts/nuc.sh ensure-up\``,
      }));
      writer.send(createNormalizedMessage({
        sessionId: options.sessionId || '',
        provider: PROVIDER,
        kind: 'complete',
      }));
      return;
    }
  }

  // 2. Resolve / create session id.
  let sessionId = options.sessionId;
  if (!sessionId) {
    sessionId = `ollama-${Date.now()}-${randomUUID().slice(0, 8)}`;
    writer.send(createNormalizedMessage({
      sessionId,
      provider: PROVIDER,
      kind: 'session_created',
      newSessionId: sessionId,
    }));
    if (typeof writer.setSessionId === 'function') {
      writer.setSessionId(sessionId);
    }
  }

  // 3. Build message history from sessionManager.
  const priorMessages = [];
  try {
    const raw = sessionManager.getSessionMessages(sessionId) || [];
    for (const entry of raw) {
      const role = entry.message?.role || entry.role;
      const content = entry.message?.content || entry.content;
      if (!role || typeof content !== 'string' || !content.trim()) continue;
      priorMessages.push({
        role: role === 'user' ? 'user' : 'assistant',
        content,
      });
    }
  } catch (_e) {
    /* fresh session, no history */
  }

  const messages = [];
  if (options.systemPrompt) {
    messages.push({ role: 'system', content: options.systemPrompt });
  }
  messages.push(...priorMessages);
  messages.push({ role: 'user', content: command });

  // Persist the user turn immediately so resume sees it even if the stream
  // is aborted before the assistant finishes.
  try {
    sessionManager.addMessage(sessionId, 'user', command);
  } catch (_e) {
    /* best-effort */
  }

  // 4. Stream.
  const controller = new AbortController();
  activeSessions.set(sessionId, {
    controller,
    model: requestedModel,
    startedAt: Date.now(),
  });

  writer.send(createNormalizedMessage({
    sessionId,
    provider: PROVIDER,
    kind: 'status',
    text: `Calling Ollama (${requestedModel}) on NUC…`,
    canInterrupt: true,
  }));

  let assistantText = '';
  let usagePromptTokens = 0;
  let usageCompletionTokens = 0;

  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: requestedModel,
        messages,
        stream: true,
      }),
      signal: controller.signal,
    });

    if (!res.ok || !res.body) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Ollama HTTP ${res.status}: ${detail.slice(0, 200)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // NDJSON: one JSON object per line.
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;

        let evt;
        try {
          evt = JSON.parse(line);
        } catch (_e) {
          continue;
        }

        const chunk = evt?.message?.content || '';
        if (chunk) {
          assistantText += chunk;
          writer.send(createNormalizedMessage({
            sessionId,
            provider: PROVIDER,
            kind: 'stream_delta',
            content: chunk,
          }));
        }

        if (evt.done) {
          usagePromptTokens = Number(evt.prompt_eval_count || 0);
          usageCompletionTokens = Number(evt.eval_count || 0);
        }
      }
    }

    writer.send(createNormalizedMessage({
      sessionId,
      provider: PROVIDER,
      kind: 'stream_end',
    }));

    // Persist assistant turn.
    if (assistantText.trim()) {
      try {
        sessionManager.addMessage(sessionId, 'assistant', assistantText);
      } catch (_e) { /* best-effort */ }
    }

    writer.send(createNormalizedMessage({
      sessionId,
      provider: PROVIDER,
      kind: 'status',
      text: 'Complete',
      tokens: usagePromptTokens + usageCompletionTokens,
      canInterrupt: false,
    }));

    writer.send(createNormalizedMessage({
      sessionId,
      provider: PROVIDER,
      kind: 'complete',
    }));
  } catch (err) {
    if (err?.name === 'AbortError') {
      writer.send(createNormalizedMessage({
        sessionId,
        provider: PROVIDER,
        kind: 'status',
        text: 'Aborted by user',
        canInterrupt: false,
      }));
    } else {
      writer.send(createNormalizedMessage({
        sessionId,
        provider: PROVIDER,
        kind: 'error',
        content: `Ollama stream error: ${err?.message || err}`,
      }));
    }
    writer.send(createNormalizedMessage({
      sessionId,
      provider: PROVIDER,
      kind: 'complete',
    }));
  } finally {
    activeSessions.delete(sessionId);
  }
}
