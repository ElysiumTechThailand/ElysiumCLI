# Elysium CLI Router — Elysium Tech fork

**Display name:** Elysium CLI Router
**Package:** `@elysiumtech/elysium-cli` @ `1.32.0-eg.0` (independent — the old "keep `@siteboon` for drop-in" rule is RETIRED)
**Base:** `@cloudcli-ai/cloudcli` v1.32.0, upstream commit `951f587` (siteboon/claudecodeui)
**Fork branch:** `eg/v1.32-refork`
**Owner:** ElysiumTechThailand
**Origin remote:** `https://github.com/ElysiumTechThailand/ElysiumCLI.git` (this repo is the fork home)
**Upstream remote:** `https://github.com/siteboon/claudecodeui.git` (for future syncs)

This is a **re-fork** onto a newer upstream baseline. Upstream jumped from v1.26.3 → v1.32.0 and
refactored heavily (provider/adapter + session-store unification #558, plugins → TypeScript #557,
**server is now TypeScript compiled** via `tsc` → `dist-server/`). So the EG patches were
**re-derived against the new code**, not blindly copied from the old fork (`/workspace/CloudCLI-EG`,
branch `eg/v1.27-ollama-and-fixes`, base v1.26.3).

---

## ⚠️ Package name changed → HolyClaude image MUST be updated

The old fork kept the upstream package name so the global install path was identical (silent drop-in).
**That is no longer true.** The HolyClaude Dockerfile / image build must be updated:

- Old global path: `/usr/local/lib/node_modules/@siteboon/claude-code-ui/`
- New global path: `/usr/local/lib/node_modules/@elysiumtech/elysium-cli/`
- Install from the packed tarball (we do **not** publish to npm):
  `npm i -g elysiumtech-elysium-cli-1.32.0-eg.0.tgz`
- `bin` exposes three aliases (all → the same CLI): **`elysium-cli`**, **`elysiumcli`**, and `cloudcli`
  (kept for muscle-memory / existing start scripts).

This is **not** a silent drop-in anymore — update the image before deploying.

---

## Build / pack

```bash
npm install
npm run build          # vite -> dist/  AND  tsc + tsc-alias -> dist-server/
npm pack               # -> elysiumtech-elysium-cli-1.32.0-eg.0.tgz
```
Both `npm run build` and `node --check` on the JS engine/routes pass clean. The server source is
TypeScript-type-checked (`tsc -p server/tsconfig.json`); the legacy `.js` spawners (incl.
`server/ollama-engine.js`) compile as passthrough (`allowJs: true, checkJs: false`).

Do **not** commit `node_modules/`, `dist/`, `dist-server/`, secrets, or `*.tgz` (already in `.gitignore`).

---

## Per-patch checklist (re-derived against 1.32.0 — all ✅ build clean)

| # | EG patch | Status on 1.32.0 | Where it lives now |
|---|----------|------------------|--------------------|
| 1 | **Ollama provider** (server) | ✅ re-implemented against the new provider arch | See "Ollama" section below. |
| 1a | Ollama endpoint policy | ✅ enforced | Default `http://192.168.1.115:11435` (LAN router → **NUC RTX 5080 PRIMARY**). Override `OLLAMA_BASE_URL`. Engine **health-gates on `activeName=="primary"`** and refuses the QNAP CPU fallback (`127.0.0.1:11436` appears only in a guard comment, never a code path). Default model `qwen2.5-coder:14b`. NUC auto-wake (router `/admin/wake`, `OLLAMA_AUTO_WAKE`, `NUC_TOKEN`). |
| 2 | **Custom model input** (all providers) | ✅ re-derived onto the new catalog UI | Free-form model `<input>` in `ProviderSelectionEmptyState.tsx` → `handleModelSelect(provider, value)`. |
| 3 | **Typing-storm / Thai IME** | ☑️ partially needed — re-applied the still-broken parts | Chat-composer IME guard (`isComposing` on Enter) was **already fixed upstream** → no change. Still-broken **code-editor** focus/re-render loss re-derived in `useCodeEditorDocument.ts` + `CodeEditor.tsx` (primitive-keyed effect/memo deps); `ChatComposer` memoized. |
| 4 | **Patches in SOURCE, never dist/** | ✅ enforced | Every change is in `src/` + `server/` + `public/`. No minified-bundle patching. Survives a clean build. |
| 5 | **Zero-login Platform mode** | ✅ re-derived against new auth/db | `EG_BOOTSTRAP_USER=user:pass` seeds a user at startup (helper `server/modules/database/auth-bootstrap.js`, called from `init-db.ts`, same bcrypt path as setup); `VITE_IS_PLATFORM=true` for full platform mode (build- **and** run-time). Slimmer status banner (`ClaudeStatus.tsx`). SW cache bumped `claude-ui-v2 → elysium-cli-v1`. Degrades to normal login when unset. |
| 6 | **iPad / mobile fixes** | ☑️ partially needed — re-applied | Rename ✓/✗ reliably tappable on touch (`onPointerDown` preventDefault + bigger hit area) in `SidebarSessionItem.tsx`, reconciled with upstream #781. Focused chat input scrolls above the iOS keyboard (`onFocus` scrollIntoView) in `ChatComposer.tsx`. |
| 7 | **Rebrand → "Elysium CLI Router" + drop version banner** | ✅ done | Brand strings across `index.html`, `manifest.json`, `api-docs.html`, `clear-cache.html`, `sw.js`, auth views, sidebar, server boot banner, i18n (`common`/`sidebar`/`auth` × 8 locales). Version-update banner disabled at the hook (`useVersionCheck.ts`) → gone from all consumers. Functional ids kept (cloudcli.ai/GitHub URLs, `useGitHubStars('siteboon','claudecodeui')`). |
| 8 | **Voice chat (STT/TTS) + natural conversation** | ✅ re-implemented browser-native | `useTextToSpeech.ts` + `TtsToggle.tsx` (ported); `useSpeechToText.ts` + `MicToggle.tsx` (new Web Speech API — old server-Whisper endpoint doesn't exist in new); `useVoiceConversation.ts` + `ConversationToggle.tsx` — continuous mic → 700 ms-silence auto-submit → TTS auto-speak → barge-in/turn-taking. "Speaks naturally like Gemini" and **codes on the project** because it's ordinary provider chat with voice I/O (default Gemini; Ollama→NUC; any provider). Self-hides on unsupported/non-secure browsers. |
| 9 | **Council mode** | ✅ re-derived | `CouncilView.tsx` broadcasts one prompt to all 6 providers (incl. Ollama), retargeted to `LLMProvider` + new `NormalizedMessage` kinds; `council` tab in the switcher + `MainContent`. |
| 10 | **Split-pane terminal** | ✅ ported near-verbatim | `standalone-shell/view/SplitShell.tsx` (two independent PTYs), wired into the `MainContent` shell branch. |
| 11 | **New PWA icon + mobile app name** | ✅ done | Icon authored by **Ollama (qwen2.5-coder on the NUC)** — white "E" monogram on indigo→violet gradient — rasterized to the full PWA set (72→512), favicon, logo, apple-touch-180. `manifest.json` name/short_name = "Elysium CLI Router"/"Elysium CLI"; `index.html` title + iOS app title de-"cloudcli"-ed. |

**Build result:** `npm run build` exit 0 (vite + server tsc); `npm pack` → `elysiumtech-elysium-cli-1.32.0-eg.0.tgz`.
**Runtime smoke:** boots on **port 3012**, `/health` ok, `/api/ollama/health` → 401 (route mounted under auth),
Ollama provider registered, branding correct, no version banner.

---

## Ollama (the headline EG feature) — two integration surfaces

The 1.32.0 arch splits a provider into turn-execution vs. declarative metadata:

1. **Turn execution** — `server/ollama-engine.js` (plain JS, like `opencode-cli.js`): streams Ollama
   `/api/chat` NDJSON into `writer.send(createNormalizedMessage(...))`. Wired into
   `server/modules/websocket/services/chat-websocket.service.ts` (`ollama-command` dispatch + abort /
   status / active-sessions branches + `readProvider` allowlist) and injected via the `chat:{…}` deps
   in `server/index.js`. Route `server/routes/ollama.js` (`GET /api/ollama/health|models`).
2. **Declarative provider** — `server/modules/providers/list/ollama/*.ts` (7 files) implementing
   `IProvider`: models from `/api/tags` (+ static fallback catalog, default `qwen2.5-coder:14b`),
   login-free auth (router reachability), in-memory sessions, no-op mcp/skills/synchronizer.
   Registered in `provider.registry.ts`.

**Keystone type change:** `'ollama'` added to `LLMProvider` (server `shared/types.ts` + client
`src/types/app.ts`). `McpProvider` and `AgentProvider` are deliberately `Exclude<LLMProvider, 'ollama'>`
(Ollama has no MCP config and no login tile), which keeps every exhaustive `Record<LLMProvider,…>` map
green while hiding Ollama from the MCP/agent-settings UIs.

---

## Deployment (container `elysiumCLI`, port 3012, Tailscale `egcli.elysiumtech.co.th`)

See `docker/elysium/` (Dockerfile + docker-compose.yml + tailscale-serve.json + README). Summary:
- App container **`elysiumCLI`** on host port **3012** (chosen because it is free on the QNAP).
- Tailscale sidecar (node `egcli`, shares the app netns) serves **https://egcli.elysiumtech.co.th**
  → `127.0.0.1:3012`.
- Env in `docker/elysium/.env` (see `.env.example`): `JWT_SECRET`, `OLLAMA_BASE_URL` (LAN router),
  `EG_BOOTSTRAP_USER` for zero-login, `TS_AUTHKEY`.

```bash
cp docker/elysium/.env.example docker/elysium/.env   # fill in secrets
docker compose -f docker/elysium/docker-compose.yml --env-file docker/elysium/.env up -d --build
```

---

## Upstream sync recipe

`origin` = ElysiumTechThailand/ElysiumCLI (fork home); `upstream` = siteboon/claudecodeui.

```bash
git fetch upstream
git checkout -B upstream-baseline upstream/main      # clean baseline, NO EG patches
git checkout eg/v1.32-refork
git rebase upstream-baseline
#  Resolve conflicts in src/ + server/ ONLY. NEVER take upstream's dist/ or dist-server/ —
#  delete any such conflicts and rebuild ours:
npm install && npm run build && npm pack
```

Notes for the next sync:
- The Ollama **engine** (`server/ollama-engine.js`) is self-contained and rarely conflicts; the
  **wiring** (chat-websocket dispatch, `LLMProvider` union, exhaustive `Record<LLMProvider,…>` maps)
  is where upstream refactors bite. After a sync, grep `Record<LLMProvider` in `src/` + `server/` and
  add the `ollama` key to any new exhaustive map (or it won't compile).
- Keep `McpProvider` / `AgentProvider` as `Exclude<LLMProvider, 'ollama'>` if upstream adds new
  MCP/agent maps.
- Re-verify each checklist row against the new code; keep all fixes in source — never re-introduce
  minified-bundle patching.
