# Elysium CLI Router — ElysiumTech fork of CloudCLI

**Display name:** Elysium CLI Router
**Package:** `@elysiumtech/elysium-cli` @ `1.32.0-eg.0`
**Base:** `@cloudcli-ai/cloudcli` **v1.32.0** (upstream commit `951f587`, branch `main`)
**Fork branch:** `eg/v1.32-refork`
**Owner:** ElysiumTechThailand · Repo: `github.com/ElysiumTechThailand/ElysiumCLI`

This is an **independent re-fork** onto a newer upstream baseline. Upstream jumped from
v1.26.3 → v1.32.0, which refactored the provider/adapter + session-store architecture
(upstream #558) and moved plugins to TypeScript (#557). EG patches were **re-derived**
against the new code, not copied from the old `CloudCLI-EG` (v1.27.0-eg.0) fork.

The old fork's "keep the `@siteboon` name for drop-in" rule is **RETIRED** — this fork has
its own scoped package name.

---

## ⚠️ HolyClaude image change (NOT a silent drop-in anymore)

Because the package name changed, the HolyClaude Docker image's global-install path must be
updated:

```diff
- npm i -g @cloudcli-ai/cloudcli            # (or the old siteboon-* tarball)
+ npm i -g @elysiumtech/elysium-cli
# installs to /usr/local/lib/node_modules/@elysiumtech/elysium-cli/
# bin: `elysium-cli` (also `elysiumcli`, and `cloudcli` kept as a back-compat alias)
```

Or install the packed tarball directly: `npm i -g ./elysiumtech-elysium-cli-1.32.0-eg.0.tgz`.

---

## Per-patch checklist (re-derived against 1.32.0)

| # | EG patch | Status on 1.32.0 | Notes |
|---|----------|------------------|-------|
| 1 | **Ollama provider** (server engine + declarative module + UI) | ✅ Done, builds clean | See "Ollama" below. Re-implemented against the new TS provider arch, not the old JS adapter. |
| 2 | **Free-form custom model input** (all providers) | ✅ Done | Custom-model `<input>` in `ProviderSelectionEmptyState.tsx`; types any model + Enter → `handleModelSelect`. |
| 3 | **Patches in SOURCE, never dist/** | ✅ Enforced | All edits in `src/` + `server/`. `npm run build` (vite + tsc) regenerates `dist/` + `dist-server/`. No sed/perl on the bundle. |
| 4 | **EG rebrand → "Elysium CLI Router"** | ✅ Done | index.html, manifest, 8 locales (`app.title`/`mainContent.loading`/`login.description`), auth + settings + sidebar brand strings. Functional ids (URLs, GitHub stars args) kept. |
| 5 | **Remove upstream version banner** | ✅ Done | `src/hooks/useVersionCheck.ts` GitHub-releases poll deleted → `updateAvailable` permanently false; all 5 banner consumers collapse. |
| 6 | **New PWA icon + mobile app name** | ✅ Done | "E" monogram (indigo→violet) authored by Ollama (qwen2.5-coder on the NUC), rendered to the full icon set. Install name = "Elysium CLI Router", never "cloudcli". |
| 7 | **Service-worker cache bump** | ✅ Done | `public/sw.js` `CACHE_NAME` `claude-ui-v2` → `elysium-cli-v3` (purges stale CloudCLI assets/icons on next load). |
| 8 | **Typing-storm / Thai IME fix** | 🔶 To verify | Spec verdict: *partially-needed* — upstream 1.32.0 may already handle composition. Needs a live Thai-IME test before re-applying anything. **Deferred.** |
| 9 | **Zero-login Platform mode + auto-seeded user** | ⬜ Deferred | Re-derive against the new TS auth flow (`server/routes/auth.js`, `users.ts`). Env-gated auto-seed. `IS_PLATFORM` env is plumbed; seeding not yet wired. |
| 10 | **iPad / mobile fixes** (keyboard-shift, rename ✓ tappable) | ⬜ Deferred | Re-derive against the new `SidebarSessionItem.tsx` (upstream #781 changed rename-input visibility — reconcile first). |
| 11 | **Voice chat (STT/TTS) + natural voice mode** | ✅ Done, builds clean | `useTextToSpeech` (auto-speak assistant replies, Thai/EN auto-detect) + `useSpeechToText` (mic dictation) + `useVoiceConversation` (continuous "speaks naturally like Gemini" hands-free mode: mic → provider → TTS, re-arm on speech end). Wired in `ChatInterface`. Works with any provider incl. Ollama/Gemini. |
| 12 | **Council mode** (broadcast one prompt to N providers) | 🔶 Landing | `'council'` tab added to `AppTab`; `CouncilView` + tab-switcher wiring in progress. Verify build after it lands. |
| 13 | **Split-pane terminal** (independent PTYs) | ⬜ Deferred | Port `SplitShell.tsx` (~200 lines) + `Shell.tsx` wiring. |

Legend: ✅ done & builds · 🔶 needs verification · ⬜ deferred to next pass.

`npm run build` is **green** with everything marked ✅. Deferred items are isolated and do
not affect the current build.

---

## Ollama (the headline EG feature)

- **Endpoint:** default `http://192.168.1.115:11435` (Elysium LAN llm-router → **NUC RTX 5080
  PRIMARY**). Override via `OLLAMA_BASE_URL`. Default code model `qwen2.5-coder:14b`.
- **NEVER the QNAP CPU fallback** (`127.0.0.1:11436`): the engine health-gates on
  `activeName === "primary"` and refuses to run otherwise.
- **Auto-wake:** `OLLAMA_AUTO_WAKE=1` (default) + `NUC_TOKEN` → first chat sends Wake-on-LAN
  via the router `/admin/wake` and polls `/health` until the NUC boots, streaming status.
- **Two integration surfaces** (the 1.32.0 arch splits them):
  1. **Turn execution** — `server/ollama-engine.js` (plain JS, like `opencode-cli.js`):
     streams Ollama `/api/chat` NDJSON into `writer.send(createNormalizedMessage(...))`.
     Wired into `chat-websocket.service.ts` (`ollama-command` dispatch + abort/status/active
     branches) and injected via the `chat:{…}` deps in `server/index.js`.
  2. **Declarative provider** — `server/modules/providers/list/ollama/*.ts` (7 files)
     implementing `IProvider`: models from `/api/tags` (static fallback catalog), login-free
     auth (router reachability), in-memory sessions, no-op mcp/skills/synchronizer.
     Registered in `provider.registry.ts`.
- **Keystone type change:** `'ollama'` added to `LLMProvider` (server `server/shared/types.ts`
  and client `src/types/app.ts`). `McpProvider` and `AgentProvider` are deliberately narrowed
  to `Exclude<LLMProvider, 'ollama'>` (Ollama has no MCP and no login tile).
- **Routes:** `GET /api/ollama/health`, `GET /api/ollama/models` (`server/routes/ollama.js`).

---

## Build / pack

```bash
npm install
npm run build      # vite -> dist/ ; tsc + tsc-alias -> dist-server/   (must be clean)
npm pack           # -> elysiumtech-elysium-cli-1.32.0-eg.0.tgz
```

Do **not** commit `node_modules/`, `dist/`, `dist-server/`, secrets, or `*.tgz`.

## Deploy

See `deploy/elysium/` — Container Station bundle: container **`elysiumCLI`** on **port 3012**,
Tailscale sidecar publishing **https://egcli.elysiumtech.co.th**. `cp .env.example .env` then
`docker compose up -d --build`.

---

## Upstream-sync recipe

`origin` = our fork (`ElysiumTechThailand/ElysiumCLI`); `upstream` =
`siteboon/claudecodeui` (the genuine upstream).

```bash
git fetch upstream
# 1) advance a clean baseline branch to the new upstream tag (NO EG patches on it)
git checkout -B upstream-baseline upstream/main
# 2) rebase the EG feature branch onto the new baseline
git checkout eg/v1.32-refork
git rebase upstream-baseline
# 3) resolve conflicts in SOURCE only. NEVER take upstream's dist/ or dist-server/ —
#    delete any such conflicts and rebuild ours:
npm install && npm run build
# 4) re-verify the per-patch checklist above (esp. the provider arch — upstream may
#    refactor providers again) and re-pack.
```

Never merge upstream's build outputs; always rebuild. When upstream touches the provider
registry / `chat-websocket.service.ts` / `LLMProvider` union, re-check the Ollama wiring.
