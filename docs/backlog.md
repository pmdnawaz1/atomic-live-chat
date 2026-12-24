# Tracking — gap backlog

Source of truth for "what's missing, in what order". Every row traces back
to [gap-ledger.md](gap-ledger.md) (§1–§5 original ledger, §6 re-audit) or
[phase2-plan.md](phase2-plan.md). Status key: ⬜ Todo · 🚧 In progress ·
✅ Done · 🔬 Needs device (can't verify without a real build).

Update a row's status in the same PR that does the work.

Progress: everything code-doable without a device is now implemented
(P0 #2/#4–7, P1 #8–21 except #14 (partial: foreground downloads only), P2 #22–24 incl. canvas, llama.rn scaffold, text
attachments). Genuinely device-impossible here: #1 (real-device run), #3
(KV-cache calibration), #25 (background-execution behavior), and voice input
(no on-device speech-to-text engine in scope).

## P0 — before / during first device run

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| 1 | Real-device run (`prebuild` + `run:ios`/`run:android`, edit/regenerate/version-flip) | gap-ledger §5 | 🔬 Device only — no iOS/Android runtime exists in this environment |
| 2 | Storage-key sync calls | gap-ledger §6 | ✅ Done (verified against official SDK 57 SecureStore/Crypto docs; device run still confirms) |
| 3 | `practicalContextTokens` vs real per-model KV-cache limits | gap-ledger §4 | 🔬 Device only — needs on-device measurement |
| 4 | Fix `needsLiveGrounding` substring matching (`app/src/search/grounding.ts`) — word boundaries | gap-ledger §6 | ✅ Done |
| 5 | Add repo hygiene: `typecheck` script, ESLint + Prettier, CI workflow on push | gap-ledger §5/§6 | ✅ Done |
| 6 | Tab-bar accessibility labels (`app/src/navigation/RootNavigator.tsx`) | gap-ledger §6 | ✅ Done — moot as written: the shell is now a native stack + sidebar with no tab bar (see audit 2026-10-20-consolidation C5); icon-button labels live on the sidebar/chat controls |
| 7 | Grounding-failure fallback (answer from own knowledge + disclose, instead of persisting an error as a reply) | gap-ledger §6 | ✅ Done |

## P1 — next feature batch

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| 8 | Model manager: download state, storage/free-space UI, delete-to-free-space | gap-ledger §5 / project-plan §6 | ✅ Done (disk meter, on-device badges, guarded delete; background-completion test needs device) |
| 9 | Settings-vs-thread staleness: per-thread persona/model switcher or retarget prompt | gap-ledger §6 | ✅ Done (header sheet, remounts session on switch) |
| 10 | Regenerate preserves grounding; citations survive reseed | gap-ledger §6 | ✅ Done (regenerate grounds like a new turn; citations stay on stored nodes) |
| 11 | Context: "Compact conversation" action + auto-trim fallback + adaptive RAG budget | gap-ledger §4 / phase2-plan §2 | ✅ Done (sheet action + `fitPathToBudget` seed trim + adaptive `totalChars` + pinned memory) |
| 12 | Export thread/message (add `expo-print`/`expo-sharing`, wire into action sheet + history rows) | gap-ledger §4 / phase2-plan §4 | ✅ Done (.md/.pdf via share sheet, message export, clipboard fallback) |
| 13 | Local notifications (`expo-notifications`): generation-ready, download-complete | gap-ledger §4 / phase2-plan §6 | ✅ Done |
| 14 | Background model downloads (wire up existing background-downloader dep) | gap-ledger §4 / phase2-plan §5 | 🟡 Partial — pause/resume/cancel UI + download-complete notification exist but drive ExecuTorch's foreground downloader; `react-native-background-downloader` is installed yet never imported, so nothing survives backgrounding (see audit 2026-10-20-consolidation A2) |
| 15 | Offline detection (`netinfo`/`expo-network`) + gray out browser/search | gap-ledger §6 / project-plan §3 | ✅ Done (`useOffline` + banners + grounding disabled offline) |
| 16 | Search results picker screen ("here are results, pick one") + multi-tab browser | gap-ledger §1 | ✅ Done (results sheet with Open/Copy/Use-as-context + multi-tab browser; citations open in-app) |
| 17 | Message list → FlashList; lazy-mount Browser WebView | gap-ledger §4 / phase2-plan §7 | ✅ Done (FlashList shipped; with the stack+sidebar shell the Browser screen mounts on push, and only the active tab mounts a WebView) |
| 18 | Editor niceties: slash commands, long-paste chip, per-thread draft persistence | gap-ledger §4 / phase2-plan §3 | ✅ Done (`/grammar /summarize /tldr /explain`, paste chip, drafts incl. remount-safe cache) |
| 19 | Quick persona/model switcher from chat header; "jump to latest" button; remount skeleton state | gap-ledger §4 / phase2-plan §9 | ✅ Done (sheet + ↓ Latest button + "Resuming…" row) |
| 20 | Remove dead `ModelCatalogEntry`/`DownloadedModel` types; smarter thread titles | gap-ledger §6 | ✅ Done |
| 21 | Test harness: unit tests for pure logic (`grounding`, `messageTree`) + E2E setup | gap-ledger §5 | ✅ Done (jest, 51 suites / ~485 tests + CI step; counts verified 2026-11-04) |

## P2 / stretch

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| 22 | Canvas/Artifact-style side panel | gap-ledger §2 / phase2-plan §3 | ✅ Done (CanvasSheet: edit + Copy/Share/Use-as-context, opened from any code block; never mutates history) |
| 23 | `llama.rn` fallback for arbitrary GGUF models | gap-ledger §1 | ✅ Done in code (guarded adapter + GGUF registration + per-thread engine switch; FIRST DEVICE RUN MUST exercise load/send/regenerate/stop — native API shapes were probed defensively, not verified) |
| 24 | Attachments | gap-ledger §3 | ✅ Done for text files (picker + 8k-char context chip, honest refusal for binary). Voice input ⬜ Blocked: no on-device speech-to-text engine in scope — recording without transcription has no consumer |
| 25 | Finish-generation-in-background; scheduled model-update checks | phase2-plan §5 | ⬜ Device only — background execution behavior cannot be verified without a real OS; no catalog endpoint exists for update checks |
| 26 | Pinned "memory" notes | gap-ledger §4 / phase2-plan §2 | ✅ Done (memory store + Settings UI + prompt injection) |
| 27 | First-run onboarding flow | gap-ledger §3 | ✅ Done (shown until dismissed) |
| 28 | Dynamic Type support | gap-ledger §3 / phase2-plan §9 | ✅ Done — no-op: no `allowFontScaling` overrides anywhere, RN scales by default; confirm visually on device |
| 29 | SmartRAG Native Graph Memory & Multi-Hop Retrieval (arXiv:2607.14661v1) | gap-ledger / SOTA | ✅ Done (MRGraph SQLite tables, background write-back triplet extraction, plan-guided multi-hop hybrid retrieval) |


## Backend — accounts, sync, share (plan: docs/plans/2026-09-23-backend-accounts-sync-share.md)

Decided: own Node/TS REST server, email + password, sync everything except API
keys, shareable links. New `server/` dir; app unchanged when signed out.

| # | Item | Status |
|---|------|--------|
| B1 | Server scaffold + data model (Fastify v5, Postgres, migrations, Docker, CI) | ✅ Done (5 agents; `server/`, contract in `server/API_CONTRACT.md`) |
| B2 | Auth + account deletion (register/login/refresh, rate limits, in-app + web delete) | ✅ Done (tests incl. auth cycle; not executed here — no runtime) |
| B3 | Sync + share API (cursors + tombstones, LWW, share create/revoke/resolve, no-apiKeys negative test) | ✅ Done — after review fix: `memory_notes` is now `TEXT id` + `(user_id, id)` PK like threads (client ids are `mem-<hex>`, old UUID PK broke inserts and collided across users) |
| B4 | App: AuthScreen, token storage, sync engine, share/import, Settings delete-account | ✅ Done (AuthScreen, SecureStore tokens, offline queue, share/import, Settings delete; needs two-device run) |

## Website / docs follow-ups (audit 2026-10-20 logical-flow review)

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| W1 | Blog + changelog routes for the 8 planned SEO posts and weekly changelog (`docs/marketing.md` §5, §4) — site ships home + privacy + 404 only | audit 2026-10-20-logical-flow-review (website MISSING-UI) | ✅ Done (8 posts + changelog + sitemap/nav, static, no new deps) |
| W2 | In-app "Send feedback" email link (`mailto:` entry in app Settings; promised by `docs/marketing.md` §8) — trivial link, but app-owned UI so scheduled here rather than in the website pass | audit 2026-10-20-logical-flow-review (website MISSING-UI) | ✅ Done (Settings row + CONTACT_EMAIL + placeholder gating) |
| W3 | Beta waitlist signup: replace the bare `mailto:` CTA (`website/src/lib/site.ts`) with a form + confirmation + signup tracking once a backend or form provider is chosen | audit 2026-10-20-logical-flow-review (website P2) | 🟡 Partial — validated form + confirmation shipped (mailto-compose, zero tracking); server-side signup tracking still needs a form provider decision |

## Packaging / docs follow-ups (audit 2026-11-04-alignment)

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| F1 | Confirm GGUF cache→persistent migration runs (`ModelsScreen.tsx:248` still `copyToCacheDirectory: true`; `updateCustomModelUri` exists — verify the move before relying on it) | audit 2026-11-04-alignment B11 | ✅ Done (migration runs on every Models mount — audit §G) |
| F2 | AAB packaging: checklist wants `.aab` for production but `android-build.md` covers APK only — add AAB/EAS steps or downgrade checklist to APK-first | audit 2026-11-04-alignment B10 | ✅ Done (.aab section in android-build.md) |
| F3 | Confirm Play-listing title (`Smart AI: Private Offline Chat`) vs `app.json` name (`Personal Smart AI`) — intentional or drift? | audit 2026-11-04-alignment D2 | ⬜ Todo (pre-submission) |

| F4 | Reader mode for a single long message (phase2-plan §3 P1) — implement or drop from the plan | audit 2026-11-04-alignment §G | ✅ Done (ReaderSheet + bubble action; chatLogic suite green) |
| F5 | Check-in nudge / scheduled tips (phase2-plan §6) — confirm descoped or implement + track | audit 2026-11-04-alignment §G | ➖ Descoped (confirmed; immediate-only notifications ship instead) |
| F6 | Unify harness vs device grading (`citationCount`, `allowsExample` in `run.mjs:218,222` vs device counts) or keep the documented difference | audit 2026-11-04-alignment §G | ✅ Done (real counts both sides + shared leniency; report 7/7) |
| F7 | Fix tombstone time-bomb test (`sync-share.test.ts:213-310` fixed 2026-09-20 dates) — use relative dates like `:313-335` | audit 2026-11-04-alignment §G | ✅ Done (relative dates; server suite green) |
| F8 | Website fixes: blog newer/older inversion + index order, sitemap `/blog/` lastModified, `Globe` dead import, post-content typo | audit 2026-11-04-alignment §G | ✅ Done (website 36/36) |
| F9 | Broaden `no-apikeys` guard regex (`api_keys` snake/kebab/spaced variants pass today) | audit 2026-11-04-alignment §G | ✅ Done (broadened regex + KNOWN_SAFE carve-out; 28/28) |
| F10 | Remove vestigial `users.deleted_at` column + filters, or document why it stays | audit 2026-11-04-alignment §G | ✅ Done (documented in contract + code; no migration) |
| F11 | Fix `decodeUtf8` 4-byte branch (`String.fromCharCode` → `fromCodePoint`, `readability.ts:150-157`, no-TextDecoder fallback path) | audit 2026-11-04-alignment §G | ✅ Done (readability 8/8) |

## Attach/search/stop/chat batch (2026-11-11)

| # | Item | Traces to | Status |
|---|------|-----------|--------|
| F12 | Prefill overflow: dense prompt (3757-char OCR) fails LFM 2048-token .pte tensor resize (`Error::NotSupported`, device log 2026-11-11) -> truncate-and-retry guard + estimation headroom | device run 2026-11-11 | Unit tested, pending device verification |
| F13 | Attachment reseed fidelity: extracted block persisted on node but reseed rebuilds from content only -> follow-ups lose file context after reseed/restart | code trace 2026-11-11 | Unit tested, pending device verification |
| F14 | Staged-file GC: thread delete leaves persisted attachment copies orphaned (composer remove/replace cleans up) | code trace 2026-11-11 | Unit tested, pending device verification |
| F15 | iOS PDF gap: PdfRenderer module is Android-only (honest alert on iOS); PDFKit path unimplemented; iOS unverifiable on Windows | feature scope 2026-11-11 | Todo |
| F16 | Determinate prepare progress: reseed % researched only; oscillating indeterminate bar still ships in DownloadBanner | feature scope 2026-11-11 | Todo |
| F17 | Device validation open: image OCR end-to-end, freshness search + citations, stop-during-search timing, single-dot confirm (PDF OCR + no-search sends verified) | device run 2026-11-11 | Partial |
| F18 | ML Kit model weight: text-recognition bundles all 5 script models unconditionally; measure APK delta, slim to needed scripts | dep review 2026-11-11 | Todo |

Note: the 2026-10-20 logical-flow review (36 P0 · ~100 P1 · 14 P2) was
largely fixed in code without per-item backlog rows; the fix pass is logged
in `gap-ledger.md` §8 and `audits/2026-11-04-alignment.md` §A instead of
150 new rows. Next fix pass should re-run that checklist line by line.

## Intentionally deferred (not gaps)

App-store submission items (privacy policy URL, Data Safety / App Privacy
labels, TestFlight, closed-testing track) — see
[app-store-checklist.md](app-store-checklist.md). Correctly untouched until a
real build exists.
