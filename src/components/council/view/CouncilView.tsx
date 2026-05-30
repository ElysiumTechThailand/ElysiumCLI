/**
 * EG-fork P5: Council mode — broadcast one prompt to N providers in parallel.
 *
 * Architecture choice (boss-asked 2026-05-28: "make one chat use all model
 * simultaneously"):
 *   • Reuse the existing per-provider command pipeline (claude-command,
 *     cursor-command, codex-command, gemini-command, opencode-command,
 *     ollama-command). Each enabled provider gets its own session id namespace
 *     `council-<provider>-<ts>` so the server demuxes naturally.
 *   • Demux on the client by inspecting incoming WebSocket NormalizedMessage
 *     `sessionId`/`provider` fields and routing into per-provider response state.
 *   • Render columns side-by-side on desktop, vertical on narrow viewports.
 *
 * MVP scope: text-only rendering. Tool calls / diffs / images are NOT shown
 * (Council is for comparing answers, not running tools). Selected provider
 * model is the same one the user picked in the regular Chat tab.
 *
 * Retargeted to the NEW @cloudcli-ai/cloudcli v1.32.0 arch:
 *   • SessionProvider → LLMProvider (NEW has no SessionProvider type).
 *   • NormalizedMessage uses `kind` (not `type`); streaming text lives in
 *     `msg.content` for kind 'stream_delta'/'text'. Completion is
 *     'complete'/'stream_end'; errors are 'error'.
 *   • Per-provider send shape mirrors useChatComposerState (sessionId at top
 *     level for non-claude + inside options; claude omits the top-level field).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Send, Loader2, Square } from 'lucide-react';
import type { Project, LLMProvider } from '../../../types/app';
import { useWebSocket } from '../../../contexts/WebSocketContext';
import SessionProviderLogo from '../../llm-logo-provider/SessionProviderLogo';

type CouncilViewProps = {
  selectedProject: Project | null;
  isActive: boolean;
};

type ProviderRunState = {
  sessionId: string;
  text: string;
  status: 'idle' | 'streaming' | 'done' | 'error' | 'aborted';
  error?: string;
  startedAt?: number;
  finishedAt?: number;
};

const PROVIDERS: { id: LLMProvider; label: string; accent: string }[] = [
  { id: 'claude', label: 'Claude', accent: 'border-primary/50' },
  { id: 'gemini', label: 'Gemini', accent: 'border-blue-500/50' },
  { id: 'codex',  label: 'Codex',  accent: 'border-emerald-500/50' },
  { id: 'cursor', label: 'Cursor', accent: 'border-violet-500/50' },
  { id: 'opencode', label: 'OpenCode', accent: 'border-amber-500/50' },
  { id: 'ollama', label: 'Ollama', accent: 'border-orange-500/50' },
];

// MUST be exhaustive over LLMProvider or tsc errors on a missing index.
const COMMAND_TYPE_BY_PROVIDER: Record<LLMProvider, string> = {
  claude: 'claude-command',
  cursor: 'cursor-command',
  codex:  'codex-command',
  gemini: 'gemini-command',
  opencode: 'opencode-command',
  ollama: 'ollama-command',
};

const LS_ENABLED_KEY = 'council-enabled-providers';
const DEFAULT_ENABLED: LLMProvider[] = ['claude', 'gemini'];

function readModel(provider: LLMProvider): string {
  try {
    const key = `${provider}-model`;
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function extractDeltaText(msg: unknown): string {
  // NEW server normalizes streaming deltas as { kind: 'stream_delta', content }.
  // Claude SDK + others may also emit assistant message blocks with content arrays.
  const m = msg as { text?: unknown; content?: unknown; delta?: unknown };
  if (typeof m?.content === 'string') return m.content;
  if (typeof m?.text === 'string') return m.text;
  if (typeof m?.delta === 'string') return m.delta;
  if (Array.isArray(m?.content)) {
    return m.content
      .filter((seg: unknown): seg is { type?: string; text?: string } => Boolean(seg))
      .map((seg) => (typeof seg.text === 'string' ? seg.text : ''))
      .join('');
  }
  return '';
}

export default function CouncilView({ selectedProject, isActive }: CouncilViewProps) {
  const { t } = useTranslation('chat');
  const { sendMessage, latestMessage, isConnected } = useWebSocket();

  const [enabledProviders, setEnabledProviders] = useState<LLMProvider[]>(() => {
    try {
      const raw = window.localStorage.getItem(LS_ENABLED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed) && parsed.every((v) => typeof v === 'string')) {
          const valid = (parsed as string[]).filter((v): v is LLMProvider =>
            PROVIDERS.some((p) => p.id === v),
          );
          if (valid.length > 0) return valid;
        }
      }
    } catch {
      /* ignore */
    }
    return DEFAULT_ENABLED;
  });

  const [prompt, setPrompt] = useState('');
  const [runs, setRuns] = useState<Record<string, ProviderRunState>>({});
  const runsRef = useRef(runs);
  runsRef.current = runs;
  const sessionIdToProviderRef = useRef<Record<string, LLMProvider>>({});
  const seenMessageRef = useRef<unknown | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(LS_ENABLED_KEY, JSON.stringify(enabledProviders));
    } catch {
      /* ignore */
    }
  }, [enabledProviders]);

  const toggleProvider = (id: LLMProvider) => {
    setEnabledProviders((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
  };

  const canSend = useMemo(
    () => Boolean(prompt.trim()) && isConnected && enabledProviders.length > 0 && selectedProject,
    [prompt, isConnected, enabledProviders, selectedProject],
  );

  const dispatchToProvider = useCallback(
    (provider: LLMProvider, command: string, sessionId: string) => {
      if (!selectedProject) return;
      const cwd = selectedProject.fullPath || selectedProject.path || '';
      const commandType = COMMAND_TYPE_BY_PROVIDER[provider];
      const model = readModel(provider);
      const options: Record<string, unknown> = {
        cwd,
        projectPath: cwd,
        sessionId,
        resume: false,
        sessionSummary: 'council',
      };
      if (model) options.model = model;
      if (provider === 'claude') {
        sendMessage({ type: commandType, command, options });
      } else {
        sendMessage({ type: commandType, command, sessionId, options });
      }
    },
    [selectedProject, sendMessage],
  );

  const handleSend = useCallback(() => {
    if (!canSend) return;
    const cmd = prompt.trim();
    if (!cmd) return;
    const ts = Date.now();
    const fresh: Record<string, ProviderRunState> = {};
    const newMap: Record<string, LLMProvider> = {};
    enabledProviders.forEach((provider) => {
      const sessionId = `council-${provider}-${ts}`;
      fresh[provider] = {
        sessionId,
        text: '',
        status: 'streaming',
        startedAt: ts,
      };
      newMap[sessionId] = provider;
    });
    sessionIdToProviderRef.current = newMap;
    setRuns(fresh);
    setPrompt('');
    enabledProviders.forEach((provider) => {
      const sessionId = fresh[provider].sessionId;
      dispatchToProvider(provider, cmd, sessionId);
    });
  }, [canSend, prompt, enabledProviders, dispatchToProvider]);

  const handleAbort = useCallback(
    (provider: LLMProvider) => {
      const run = runsRef.current[provider];
      if (!run || run.status !== 'streaming') return;
      sendMessage({
        type: 'abort-session',
        sessionId: run.sessionId,
        provider,
      });
      setRuns((prev) => ({
        ...prev,
        [provider]: { ...prev[provider], status: 'aborted', finishedAt: Date.now() },
      }));
    },
    [sendMessage],
  );

  const handleAbortAll = useCallback(() => {
    enabledProviders.forEach((p) => handleAbort(p));
  }, [enabledProviders, handleAbort]);

  // Demux incoming WS messages: route deltas and completion events to the
  // matching provider column based on sessionId. Only act when the tab is the
  // active one to avoid stealing the chat tab's stream.
  useEffect(() => {
    if (!isActive || !latestMessage || latestMessage === seenMessageRef.current) return;
    seenMessageRef.current = latestMessage;
    const msg = latestMessage as {
      sessionId?: string;
      provider?: string;
      kind?: string;
      type?: string;
      error?: string;
      content?: unknown;
      exitCode?: number;
    };
    const sid = typeof msg?.sessionId === 'string' ? msg.sessionId : '';
    if (!sid.startsWith('council-')) return;
    const provider = sessionIdToProviderRef.current[sid];
    if (!provider) return;
    const kind = msg?.kind || msg?.type || '';
    setRuns((prev) => {
      const current = prev[provider];
      if (!current) return prev;
      if (kind === 'stream_delta' || kind === 'text' || kind === 'assistant' || kind === 'message') {
        const chunk = extractDeltaText(msg);
        if (!chunk) return prev;
        return {
          ...prev,
          [provider]: { ...current, text: current.text + chunk },
        };
      }
      if (kind === 'complete' || kind === 'stream_end') {
        return {
          ...prev,
          [provider]: {
            ...current,
            status: current.status === 'aborted' ? 'aborted' : 'done',
            finishedAt: Date.now(),
          },
        };
      }
      if (kind === 'error') {
        return {
          ...prev,
          [provider]: {
            ...current,
            status: 'error',
            error:
              typeof msg.error === 'string'
                ? msg.error
                : typeof msg.content === 'string'
                  ? msg.content
                  : 'Unknown error',
            finishedAt: Date.now(),
          },
        };
      }
      return prev;
    });
  }, [latestMessage, isActive]);

  const hasActive = useMemo(
    () => Object.values(runs).some((r) => r.status === 'streaming'),
    [runs],
  );

  return (
    <div className="flex h-full w-full flex-col bg-background">
      {/* Header — provider toggles */}
      <div className="border-b border-border/40 px-3 py-2">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            {t('council.title', { defaultValue: 'Council' })}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t('council.subtitle', {
              defaultValue: 'Broadcast one prompt to multiple providers; compare replies side-by-side.',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PROVIDERS.map((p) => {
            const on = enabledProviders.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleProvider(p.id)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                  on
                    ? `${p.accent} bg-primary/5 text-foreground`
                    : 'border-border/40 bg-muted/30 text-muted-foreground hover:bg-muted/60'
                }`}
              >
                <SessionProviderLogo provider={p.id} className="h-3.5 w-3.5" />
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Response columns */}
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {enabledProviders.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {t('council.selectProviders', {
              defaultValue: 'Select one or more providers above to start.',
            })}
          </div>
        ) : (
          <div
            className="grid h-full gap-3"
            style={{
              gridTemplateColumns: `repeat(${Math.min(enabledProviders.length, 3)}, minmax(0, 1fr))`,
            }}
          >
            {enabledProviders.map((provider) => {
              const run = runs[provider];
              const meta = PROVIDERS.find((p) => p.id === provider);
              return (
                <div
                  key={provider}
                  className={`flex min-h-[200px] flex-col rounded-lg border ${meta?.accent ?? 'border-border/40'} bg-card/30`}
                >
                  <div className="flex items-center justify-between border-b border-border/30 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <SessionProviderLogo provider={provider} className="h-4 w-4" />
                      <span className="text-xs font-semibold text-foreground">{meta?.label}</span>
                      {run?.status === 'streaming' && (
                        <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                      )}
                      {run?.status === 'done' && (
                        <span className="text-[10px] text-muted-foreground">
                          {run.finishedAt && run.startedAt
                            ? `${((run.finishedAt - run.startedAt) / 1000).toFixed(1)}s`
                            : ''}
                        </span>
                      )}
                      {run?.status === 'error' && (
                        <span className="text-[10px] text-destructive">error</span>
                      )}
                      {run?.status === 'aborted' && (
                        <span className="text-[10px] text-muted-foreground">aborted</span>
                      )}
                    </div>
                    {run?.status === 'streaming' && (
                      <button
                        type="button"
                        onClick={() => handleAbort(provider)}
                        title={t('council.abort', { defaultValue: 'Abort' })}
                        className="rounded p-1 text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                      >
                        <Square className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap">
                    {run?.error ? (
                      <span className="text-destructive">{run.error}</span>
                    ) : run?.text ? (
                      run.text
                    ) : (
                      <span className="text-muted-foreground/60">
                        {t('council.waiting', { defaultValue: 'Waiting for prompt…' })}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Prompt input */}
      <div className="border-t border-border/40 bg-background px-3 py-3">
        <div className="flex items-end gap-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={t('council.placeholder', {
              defaultValue: 'Ask the council… (Enter to send, Shift+Enter for newline)',
            })}
            rows={2}
            className="min-h-[44px] flex-1 resize-none rounded-lg border border-border/50 bg-muted/30 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20"
            disabled={!isConnected || !selectedProject}
          />
          {hasActive ? (
            <button
              type="button"
              onClick={handleAbortAll}
              title={t('council.abortAll', { defaultValue: 'Abort all' })}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-destructive text-destructive-foreground transition-colors hover:bg-destructive/90"
            >
              <Square className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend}
              title={t('council.send', { defaultValue: 'Send to all' })}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
        {!selectedProject && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            {t('council.needProject', {
              defaultValue: 'Select a project in the sidebar to enable Council mode.',
            })}
          </p>
        )}
      </div>
    </div>
  );
}
