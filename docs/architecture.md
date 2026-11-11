# System architecture & alignment

Verified against code on 2026-11-04 (branch `fix/logical-flow-review`).
This is the entry point for "what was meant, what exists, what's missing".
Live tracking stays in [`backlog.md`](backlog.md); history stays in
[`gap-ledger.md`](gap-ledger.md); full verification passes live in
[`audits/`](audits/2026-11-04-alignment.md).

## 1. Intent

### What it is

A ChatGPT-style assistant that runs on the phone. It works offline, looks
things up on the web when asked, and never sends chats anywhere except in
four explicit cases (see Privacy boundaries below).

### Who it's for

1. Privacy-minded Android users (first launch target).
2. Local-AI hobbyists.
3. Travelers / bad-signal users, professionals with sensitive text, students.

Full positioning in [`marketing.md`](marketing.md).

### Locked decisions

- **On-device inference only.** ExecuTorch primary, llama.rn fallback for
  user-registered GGUF. No server inference, ever.
- **No search backend of ours.** Device talks straight to DuckDuckGo (keyless,
  default) with automatic Bing fallback, or to Brave/Tavily with the user's
  own key. Search traffic never touches our server.
- **Own server holds accounts and sync only.** Email + password, threads /
  settings / memory sync, share links, account deletion. No API keys
  server-side (schema + guards + negative tests enforce this).
- **Local-first.** App is fully usable signed out. Sync is opt-in.
- **Encrypted at rest.** MMKV AES-256 with a key in the OS keychain/keystore;
  provider API keys in SecureStore directly, never in MMKV or backups.
- **Model catalog:** LFM2.5 1.2B (default), Gemma 4 e2b (writing), Phi-4-mini
  3.8B (reasoning). Custom GGUF import supported.

### Non-goals (v1)

Voice input/output, vision/multimodal, server-side inference, remote push,
social login, web client beyond share/deletion pages, iOS build (planned,
not shipped).

### Open product decisions

License (open source or not — `app/LICENSE` is still Expo's template),
pricing, hosted-sync E2EE posture, domain + contact email (placeholders in
`app/src/config.ts` and `website/.env.example`). See
[`marketing.md`](marketing.md) §3 and backlog.

## 2. Architecture

### System map

```text
Phone (Expo RN app)                    Our server (optional)        Third parties
─────────────────────                    ───────────────────        ─────────────
Chat UI + browser + models + settings
  │ Orchestration (TS): freshness, search providers,
  │ page fetch + readability + rank, prompt assembly
  ├─ Inference: ExecuTorch builtin ─┐
  │               llama.rn GGUF ────┤ on-device only
  ├─ Memory: SQLite (op-sqlite) ────┘ FTS5 + vec0-or-BLOB, 4 caches
  ├─ Storage: MMKV (AES-256) + SecureStore keys
  │
  ├─ search ───────────── DuckDuckGo / Bing / Brave / Tavily (direct)
  ├─ models ───────────── Hugging Face (direct download)
  ├─ browse ───────────── any website (direct, WebView)
  └─ sync/share ───────── Fastify + Postgres (only when signed in)
```

Website (Next.js static) is marketing + privacy policy + blog/changelog.
It shares no code or data with the app beyond copy accuracy.

### Per-message pipeline

Every chat turn runs six steps (`app/src/memory/pipeline.ts`, planned in
[`memory-pipeline.md`](memory-pipeline.md)):

1. Load state (session, summary, recent turns, facts).
2. Rewrite follow-up + classify intent (chat / web_search / memory_recall /
   tool_action). Rules first, tiny LLM second opinion when unsure.
3. Retrieve in parallel (facts, hybrid memory, cached web).
4. Build fixed token-budget context (system + facts + summary + memories +
   web, shed in drop order).
5. Stream reply with searching / reading / answering status.
6. Background write-back (log turn, embed, extract facts + graph triplets,
   roll summary, enforce caps).

### Privacy boundaries

| Leaves phone | When | To whom | Via us? |
|---|---|---|---|
| Nothing | Chatting offline | — | — |
| Question (+ topic words on follow-ups) | Search armed | DuckDuckGo / Bing / Brave / Tavily | Never |
| Page fetches | Grounding / browser | Target sites | Never |
| Model files | First use per model | Hugging Face | Never |
| Threads / settings / memory | Sync on, signed in | Configured sync server | Yes (operator-readable, no E2EE) |
| Snapshot | Share link created | Anyone with link | Yes |

Backups are local files, unencrypted, keys/tokens excluded. Logs contain no
IP, content, or share tokens. Full text in the privacy policy
(`website/src/app/privacy/page.tsx`) — policy first, then code.

### Tech stack (verified)

| Concern | Choice |
|---|---|
| App | Expo SDK 57 / RN 0.86 / TS, dev-client (not Expo Go) |
| Inference | `react-native-executorch` (XNNPACK LLM) + `llama.rn` GGUF fallback |
| Browser | `react-native-webview`, multi-tab |
| Memory | op-sqlite, one file, FTS5 + vec0-or-BLOB, HashEmbedder 256-dim |
| State | Zustand + MMKV (AES-256) + SecureStore keys |
| Server | Fastify v5 + Postgres + bcryptjs + JWT access / opaque refresh |
| Website | Next.js App Router static export, Tailwind v4, no tracking |
| Tests | jest (app), vitest (server, DB-free), node:test (website), eval harness |

## 3. Codebase

Counts verified 2026-11-04. Test counts are `it(`/`test(` matches.

| Area | Files | Tests | Notes |
|---|---|---|---|
| `app/src` | 171 | 54 suites / 526 tests | Includes `dev/quality` lab |
| `app/scripts/eval` | cases + fixtures + runner + reports | 17 shipped + 13 hard-bench cases | Latest: 92.8% / 89.0% hard (2026-10-27) |
| `app/scripts/analyze` | runner + device pull | — | Grades device backups with same checks |
| `server/src` | 15 | 4 suites (DB-free `app.inject`) | + 2 migrations |
| `website/src` | 32 | 2 suites (copy + routes) | + 8 blog posts + changelog |

### App modules (`app/src`)

| Dir | Purpose | Key files |
|---|---|---|
| `account/` | Sign-in / registration UI | `AuthScreen.tsx` |
| `attachments/` | PDF/image/text picker → staged files, on-device OCR, bubble previews | `index.ts`, `extract.ts`, `ocr.ts`, `files.ts` |
| `backup/` | Full backup to user folder, restore/merge | `format.ts`, `index.ts` |
| `browser/` | Multi-tab WebView, send-tab-to-chat | `BrowserScreen.tsx`, `tabs.ts`, `pageContext.ts` |
| `chat/` | Threads, streaming, canvas, reader, results sheet, trace viewer, history sidebar | `AssistantSession.tsx`, `ChatScreen.tsx`, `chatLogic.ts` |
| `dev/quality/` | On-device Quality Lab (debug) | `answerChecks.ts`, `report.ts`, `QualityLabScreen.tsx` |
| `export/` | Thread/message → .md/.pdf via share sheet | `exportThread.ts` |
| `llm/` | ExecuTorch + llama.rn engines, classify, sanitize | `useAssistant.ts`, `sharedEngine.ts`, `llamaEngine.ts` |
| `logging/` | Per-turn traces + feature probes (coverage report) | `traceLogger.ts`, `probes.ts` |
| `memory/` | Pipeline, SQLite store, recall, graph, Memory screen | `pipeline.ts`, `store.ts`, `context.ts`, `graph.ts` |
| `models/` | Catalog, picker, storage meter, GGUF registration | `catalog.ts`, `ModelsScreen.tsx`, `storage.ts` |
| `navigation/` | Native-stack shell, onboarding gate, deep links (sidebar UI is `chat/ChatHistoryPanel.tsx`) | `RootNavigator.tsx`, `linking.ts` |
| `network/` | Offline detection | `useOffline.ts` |
| `notifications/` | Download-complete, response-ready (local only) | `index.ts` |
| `onboarding/` | First-run explainer | `OnboardingScreen.tsx` |
| `personas/` | 8 system-prompt presets + slash commands | `index.ts` |
| `search/` | DDG + Bing fallback, Brave/Tavily, grounding, passages | `grounding.ts`, `duckduckgo.ts`, `passages.ts` |
| `settings/` | Providers, keys, memory notes, backup, account | `SettingsScreen.tsx`, `settingsLogic.ts` |
| `store/` | Chat tree, settings, memory (MMKV + SecureStore keys) | `chatStore.ts`, `settingsStore.ts`, `apiKeys.ts` |
| `sync/` | Auth/sync client, dirty queue, share/import | `syncEngine.ts`, `api.ts`, `payload.ts` |
| `theme/`, `ui/`, `types/` | Theming, primitives, shared types | `theme/index.ts`, `ui/Sheet.tsx` |

Outside `src/`, `app/modules/pdf-render/` is a local Expo module (Android
PdfRenderer → page PNGs) used for PDF OCR and the in-app file viewer.

### Server (`server/`)

- `src/app.ts` — Fastify builder, auth decorator, error envelope, log redaction.
- `src/routes/` — `auth` (register/login/refresh/logout/password),
  `sync` (settings/threads/memory + pull), `share` (create/list/resolve/revoke
  + `/s/:token` page), `account` (delete + web form), `health`.
- `src/auth/`, `src/sync/` — password hashing (bcrypt cost 12), token utils,
  Pg + Memory stores (LWW, tombstones 30d, no-apiKeys guards).
- `migrations/` — `001_init` (users, refresh_tokens, sync_settings,
  memory_notes, threads, share_links), `002_token_version`.
- Contract in [`../server/API_CONTRACT.md`](../server/API_CONTRACT.md).

### Website (`website/`)

Home, privacy policy, 8-post blog, changelog, waitlist form (mailto-compose),
SEO routes (sitemap, robots, manifest with PNG icons, OG image), copy + route
tests. No cookies, analytics, or third-party requests.

### Key invariants

- Provider keys never leave the device: SecureStore → memory mirror (never
  MMKV) → excluded from sync/share/backup payloads; server rejects any casing.
- Sync is LWW per row with cursors + tombstones; pulls are idempotent;
  sign-out resets cursor/meta.
- Grounding runs only when armed AND needed (`web_search` intent or explicit
  globe force); stale cache is labeled; citations cite only text the model saw.
- Stop aborts in-flight search/page fetches (AbortError exits silently, never
  an error banner); staged attachment files are deleted unless sent.
- Canvas preview is locked to `about:blank`; fetched text is data, never
  instructions.
- Storage never bricks launch: SecureStore failures fall back to ephemeral
  keys with health flags.

## 4. Gaps

Source of truth is [`backlog.md`](backlog.md). Headlines:

**Device-only (cannot verify without a real build):** first device run
(edit/regenerate/version-flip), KV-cache calibration
(`practicalContextTokens` still placeholder 2048/4096), background-execution
behavior, two-device sync run.

**Partial / pending:** background model downloads (foreground only;
dep installed, never imported), EmbeddingGemma upgrade (HashEmbedder today),
Phase-5 background jobs while charging, server-side waitlist tracking (form
ships, no backend), AAB packaging (APK doc exists; checklist wants AAB).

**Pre-submission:** `targetSdkVersion`, Play listing assets, Data Safety form,
closed-testing track, domain + contact email, license decision.

**New (2026-11-11 batch):** prefill overflow on dense prompts (F12),
attachment reseed fidelity + thread-delete file GC (F13/F14), iOS PDF gap
(F15), determinate prepare progress (F16), open device validation (F17), ML
Kit model weight (F18).

**Docs debt fixed in code, now logged:** the 2026-10-20 logical-flow review
(36 P0 · ~100 P1 · 14 P2) is largely fixed in code; the fix pass is logged in
[`gap-ledger.md`](gap-ledger.md) §8 and
[`audits/2026-11-04-alignment.md`](audits/2026-11-04-alignment.md) §A. A full
every-line verification the same day (audit §G: all 160 `app/src` files, all
`server` + `website` sources and tests) found 3 P0 (privacy-doc staleness,
vestigial `deleted_at` vs contract, apiKeys-guard gap), 23 P1 (stale doc lines
fixed in place; code bugs filed as backlog F4–F8, F11), and 6 P2 nits.

**Intentionally deferred:** voice I/O (no STT engine in scope), vision,
iOS build, remote push, social login.

## 5. Verification

- App: `npm run typecheck`, `npm run lint`, `npm test -- --ci`,
  `npx prettier --check .` (all in CI).
- Server: `npm run typecheck`, `npm test` (DB-free).
- Website: `npm test`, `npm run lint`, `npm run build` (needs
  `NEXT_PUBLIC_SITE_URL` + `NEXT_PUBLIC_CONTACT_EMAIL`).
- Eval: `node scripts/eval/run.mjs` against local llama.cpp (LFM2.5 1.2B,
  c2048); Quality Lab on debug builds grades on-device chats with the same
  checks.
- Device checklist before release: edit/regenerate/version-flip,
  KV-cache timing on weakest phone, background behavior, two-device sync,
  share revoke/import, account deletion both surfaces.

## 6. History & pointers

- Plan: [`project-plan.md`](project-plan.md) (architecture, catalog,
  milestones). Pipeline: [`memory-pipeline.md`](memory-pipeline.md).
- Backlog: [`backlog.md`](backlog.md). Ledger: [`gap-ledger.md`](gap-ledger.md).
- Audits: [`audits/`](audits/2026-11-04-alignment.md) (latest first).
- Backend design: [`plans/2026-09-23-backend-accounts-sync-share.md`](plans/2026-09-23-backend-accounts-sync-share.md);
  contract: [`../server/API_CONTRACT.md`](../server/API_CONTRACT.md).
- Launch: [`marketing.md`](marketing.md), [`app-store-checklist.md`](app-store-checklist.md),
  [`android-build.md`](android-build.md), [`phase2-plan.md`](phase2-plan.md),
  [`sota-gap-analysis.md`](sota-gap-analysis.md).
