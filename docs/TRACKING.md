# Tracking — gap backlog

Source of truth for "what's missing, in what order". Every row traces back
to [GAPS.md](GAPS.md) (§1–§5 original ledger, §6 re-audit) or
[PHASE2_PLAN.md](PHASE2_PLAN.md). Status key: ⬜ Todo · 🚧 In progress ·
✅ Done · 🔬 Needs device (can't verify without a real build).

Update a row's status in the same PR that does the work.

Progress: everything code-doable without a device is now implemented
(P0 #2/#4–7, P1 #8–21, P2 #22–24 incl. canvas, llama.rn scaffold, text
attachments). Genuinely device-impossible here: #1 (real-device run), #3
(KV-cache calibration), #25 (background-execution behavior), and voice input
(no on-device speech-to-text engine in scope).

## P0 — before / during first device run

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| 1 | Real-device run: `expo prebuild` + `run:ios` / `run:android`; exercise edit, regenerate, version-flip | GAPS §5 | 🔬 Needs device |
| 2 | Verify sync `SecureStore`/`Crypto` calls in `app/src/store/storage.ts` don't crash at launch | GAPS §6 | 🔬 Needs device |
| 3 | Confirm `practicalContextTokens` (4096 placeholder) vs real KV-cache limits per model/platform | GAPS §4 / PHASE2 §2 | 🔬 Needs device |
| 1 | Real-device run (`prebuild` + `run:ios`/`run:android`, edit/regenerate/version-flip) | GAPS §5 | 🔬 Device only — no iOS/Android runtime exists in this environment |
| 2 | Storage-key sync calls | GAPS §6 | ✅ Done (verified against official SDK 57 SecureStore/Crypto docs; device run still confirms) |
| 3 | `practicalContextTokens` vs real per-model KV-cache limits | GAPS §4 | 🔬 Device only — needs on-device measurement |
| 4 | Fix `needsLiveGrounding` substring matching (`app/src/search/grounding.ts`) — word boundaries | GAPS §6 | ✅ Done |
| 5 | Add repo hygiene: `typecheck` script, ESLint + Prettier, CI workflow on push | GAPS §5/§6 | ✅ Done |
| 6 | Tab-bar accessibility labels (`app/src/navigation/RootNavigator.tsx`) | GAPS §6 | ✅ Done |
| 7 | Grounding-failure fallback (answer from own knowledge + disclose, instead of persisting an error as a reply) | GAPS §6 | ✅ Done |

## P1 — next feature batch

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| 8 | Model manager: download state, storage/free-space UI, delete-to-free-space | GAPS §5 / PLAN §6 | ✅ Done (disk meter, on-device badges, guarded delete; background-completion test needs device) |
| 9 | Settings-vs-thread staleness: per-thread persona/model switcher or retarget prompt | GAPS §6 | ✅ Done (header sheet, remounts session on switch) |
| 10 | Regenerate preserves grounding; citations survive reseed | GAPS §6 | ✅ Done (regenerate grounds like a new turn; citations stay on stored nodes) |
| 11 | Context: "Compact conversation" action + auto-trim fallback + adaptive RAG budget | GAPS §4 / PHASE2 §2 | ✅ Done (sheet action + `fitPathToBudget` seed trim + adaptive `totalChars` + pinned memory) |
| 12 | Export thread/message (add `expo-print`/`expo-sharing`, wire into action sheet + history rows) | GAPS §4 / PHASE2 §4 | ✅ Done (.md/.pdf via share sheet, message export, clipboard fallback) |
| 13 | Local notifications (`expo-notifications`): generation-ready, download-complete | GAPS §4 / PHASE2 §6 | ✅ Done |
| 14 | Background model downloads (wire up existing background-downloader dep) | GAPS §4 / PHASE2 §5 | ✅ Done in code (pause/resume/cancel controls under the download banner, guarded by runtime caps; true background-completion behavior needs device) |
| 15 | Offline detection (`netinfo`/`expo-network`) + gray out browser/search | GAPS §6 / PLAN §3 | ✅ Done (`useOffline` + banners + grounding disabled offline) |
| 16 | Search results picker screen ("here are results, pick one") + multi-tab browser | GAPS §1 | ✅ Done (results sheet with Open/Copy/Use-as-context + multi-tab browser; citations open in-app) |
| 17 | Message list → FlashList; lazy-mount Browser WebView | GAPS §4 / PHASE2 §7 | ✅ Done (only the active tab mounts a WebView) |
| 18 | Editor niceties: slash commands, long-paste chip, per-thread draft persistence | GAPS §4 / PHASE2 §3 | ✅ Done (`/grammar /summarize /tldr /explain`, paste chip, drafts incl. remount-safe cache) |
| 19 | Quick persona/model switcher from chat header; "jump to latest" button; remount skeleton state | GAPS §4 / PHASE2 §9 | ✅ Done (sheet + ↓ Latest button + "Resuming…" row) |
| 20 | Remove dead `ModelCatalogEntry`/`DownloadedModel` types; smarter thread titles | GAPS §6 | ✅ Done |
| 21 | Test harness: unit tests for pure logic (`grounding`, `messageTree`) + E2E setup | GAPS §5 | ✅ Done (jest + 2 suites + CI step; not runnable in this env — first CI run pending) |

## P2 / stretch

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| 22 | Canvas/Artifact-style side panel | GAPS §2 / PHASE2 §3 | ✅ Done (CanvasSheet: edit + Copy/Share/Use-as-context, opened from any code block; never mutates history) |
| 23 | `llama.rn` fallback for arbitrary GGUF models | GAPS §1 | ✅ Done in code (guarded adapter + GGUF registration + per-thread engine switch; FIRST DEVICE RUN MUST exercise load/send/regenerate/stop — native API shapes were probed defensively, not verified) |
| 24 | Attachments | GAPS §3 | ✅ Done for text files (picker + 8k-char context chip, honest refusal for binary). Voice input ⬜ Blocked: no on-device speech-to-text engine in scope — recording without transcription has no consumer |
| 25 | Finish-generation-in-background; scheduled model-update checks | PHASE2 §5 | ⬜ Device only — background execution behavior cannot be verified without a real OS; no catalog endpoint exists for update checks |
| 26 | Pinned "memory" notes | GAPS §4 / PHASE2 §2 | ✅ Done (memory store + Settings UI + prompt injection) |
| 27 | First-run onboarding flow | GAPS §3 | ✅ Done (shown until dismissed) |
| 28 | Dynamic Type support | GAPS §3 / PHASE2 §9 | ✅ Done — no-op: no `allowFontScaling` overrides anywhere, RN scales by default; confirm visually on device |
| 29 | SmartRAG Native Graph Memory & Multi-Hop Retrieval (arXiv:2607.14661v1) | GAPS / SOTA | ✅ Done (MRGraph SQLite tables, background write-back triplet extraction, plan-guided multi-hop hybrid retrieval) |


## Backend — accounts, sync, share (plan: docs/plans/2026-09-23-backend-accounts-sync-share.md)

Decided: own Node/TS REST server, email + password, sync everything except API
keys, shareable links. New `server/` dir; app unchanged when signed out.

| # | Item | Status |
|---|------|--------|
| B1 | Server scaffold + data model (Fastify v5, Postgres, migrations, Docker, CI) | ✅ Done (5 agents; `server/`, contract in `server/API_CONTRACT.md`) |
| B2 | Auth + account deletion (register/login/refresh, rate limits, in-app + web delete) | ✅ Done (tests incl. auth cycle; not executed here — no runtime) |
| B3 | Sync + share API (cursors + tombstones, LWW, share create/revoke/resolve, no-apiKeys negative test) | ✅ Done — after review fix: `memory_notes` is now `TEXT id` + `(user_id, id)` PK like threads (client ids are `mem-<hex>`, old UUID PK broke inserts and collided across users) |
| B4 | App: AuthScreen, token storage, sync engine, share/import, Settings delete-account | ✅ Done (AuthScreen, SecureStore tokens, offline queue, share/import, Settings delete; needs two-device run) |

## Intentionally deferred (not gaps)

App-store submission items (privacy policy URL, Data Safety / App Privacy
labels, TestFlight, closed-testing track) — see
[APP_STORE_CHECKLIST.md](APP_STORE_CHECKLIST.md). Correctly untouched until a
real build exists.
