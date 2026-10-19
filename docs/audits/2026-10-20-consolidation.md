# Audit 2026-10-20 — docs vs code, code vs docs

Method: read all 17 project markdown files (root 3, `docs/` 7 + `plans/` 1,
`app/` 2 + eval 1, `server/` 2, `website/` 1), then verified each material
claim against `app/src` (109 files), `server/src`, and `website/src` by
reading the relevant source. Test counts below are `it(`/`test(` matches,
so `it.each` rows may shift them by a few.

## A. App gaps against docs (docs promise, app lacks)

| # | Gap | Docs promise | App reality | Severity |
|---|---|---|---|---|
| A1 | No real-device run yet | project-plan.md §6, backlog #1, root README checklist | No evidence of an executed run; edit/regenerate/version-flip, KV-cache calibration, background behavior all unverified. APKs build locally (android-build.md) but building ≠ running. | High |
| A2 | Background model downloads not wired | phase2-plan.md §5, backlog #14 ("Done in code") | `@kesha-antonov/react-native-background-downloader` is a direct dep (`app/package.json`) but is never imported in `app/src/`. Pause/resume/cancel UI exists, but it drives ExecuTorch's own foreground downloader (`AssistantSession.tsx`), and the "Download complete" notification fires from a mounted screen — nothing survives backgrounding. backlog #14 is overstated; treat as Partial. | Medium |
| A3 | Voice input absent | gap-ledger.md §3, backlog #24 | No speech/microphone code anywhere in `app/src` (only prose "voice" in the grammar persona). Blocked on choosing an on-device STT engine, as the backlog says. | Low (decided) |
| A4 | Background finish-generation + scheduled update checks | phase2-plan.md §5, backlog #25 | No `expo-task-manager`/`expo-background-task` usage; no catalog endpoint for update checks. Correctly tracked as device-only/deferred. | Low (decided) |
| A5 | In-app "Send feedback" link missing | marketing.md §8 | No `mailto`/feedback entry in `app/src`; contact email exists only on the website. | Low |
| A6 | `targetSdkVersion` not set | app-store-checklist.md mapping ("once we reach the build-config milestone") | `app/app.json` has no `targetSdkVersion`. Still correctly tracked as pre-submission work, not a surprise. | Low (timed) |
| A7 | EmbeddingGemma upgrade pending | memory-pipeline.md, project-plan.md §6.10 | `app/src/memory/embed.ts` uses a deterministic `HashEmbedder` (256 dims); recall is embedder-agnostic and the swap point is documented in code. | Low (planned) |
| A8 | Phase-5 "background jobs while charging" | memory-pipeline.md phases | No scheduled-background-job code (same root cause as A4). Status states, semantic cache, and CI perf budgets from phase 5 are done. | Low |

## B. Code missed by docs (app does, docs don't say)

| # | Code | Status | Doc fix applied |
|---|---|---|---|
| B1 | `app/src/backup/` — full backup (threads + memory + settings) to a user-chosen folder via SAF/share sheet, restore with merge (`format.ts`, `index.ts`, `format.test.ts`) | Shipped, tested, wired into Settings | Added to docs index coverage map; marketing.md §6 already advertises it |
| B2 | `app/src/logging/traceLogger.ts` + `app/src/chat/TraceSheet.tsx` — per-turn trace viewer (search, budget, generation, write-back) | Shipped, reachable from Settings + chat | Added to docs index coverage map |
| B3 | `app/src/ui/` + `app/src/theme/` — Icon, Sheet, ScreenHeader, keyboard hook, light/dark theme | Shipped, used everywhere | Added to docs index coverage map |
| B4 | `app/scripts/eval/` — response eval harness (cases, fixtures, `run.mjs`, reports, latest 96.2%) with its own README | Shipped, actively used (prompt comments cite it) | Indexed in docs/README + app/README; was previously linked nowhere |
| B5 | Bing fallback search (`app/src/search/bing.ts`) — automatic backup when DuckDuckGo fails, with relevance check | Shipped, covered by privacy policy | Added to app/README search line (was "DuckDuckGo/Brave/Tavily" only) |
| B6 | `app/src/search/passages.ts` — fetch → extract → chunk → rank cited passages | Shipped, tested (`passages.test.ts`); this is memory-pipeline.md "Search quality" steps 2–4 | Added to docs index coverage map |
| B7 | Password change (`POST /v1/auth/password`, server + `ChangePasswordForm` in app) | Shipped both sides, in API_CONTRACT.md | Backend plan doc predates it — noted here; contract is source of truth |
| B8 | `app/src/memory/MemoryScreen.tsx` — view/edit/delete facts, row counts | Shipped, in navigator | Was implied by memory-pipeline.md phase 3; now explicit in index |
| B9 | Multi-tab browser + send-tab-to-chat (`BrowserScreen.tsx`) | Shipped | gap-ledger.md §1 still describes a single tab — see C4 |
| B10 | Native-stack + sidebar shell, no tab bar (`RootNavigator.tsx`) | Shipped | project-plan.md §5, app/README, gap-ledger §6, backlog #6/#17 still say tabs — see C5 |

## C. Doc-vs-doc contradictions and stale passages (fixed in this pass)

| # | Contradiction | Fix |
|---|---|---|
| C1 | backlog.md P0 table lists #1/#2/#3 twice (two concatenated tables). | Removed the first stale copy; kept the annotated rows. |
| C2 | backlog #14 "Done in code" vs gap-ledger §4 "not wired up" (background downloads). | gap-ledger was right: set #14 back to Partial with the evidence (A2). |
| C3 | marketing.md §4 says "12+ testers" for closed testing; app-store-checklist.md says 20 testers / 14 days (Google's rule for new personal accounts). | marketing.md now says 20 to match the checklist. |
| C4 | gap-ledger.md §1 "single tab … no results picker" vs shipped multi-tab browser + `SearchResultsSheet`. | Left as history (gap-ledger.md is append-only); §7 points here. |
| C5 | "Bottom-tab navigator" / "tab bar" in project-plan.md §5, app/README, gap-ledger §6, backlog #6/#17 vs stack+sidebar shell with no tab bar. | app/README fixed; backlog #6/#17 reworded; project-plan.md §5 + gap-ledger §6 noted here (history). Net effect: #6's tab-bar labels are moot (no tab bar); #17's lazy-mount is trivially true (stack screens mount on push). |
| C6 | project-plan.md §6 has two "Model manager" milestones (#3 and #8, same text). | Merged into one. |
| C7 | project-plan.md §8 Q2 "accounts/sync for v1?" vs shipped `server/` + app auth/sync (backlog B1–B4 done). | Marked resolved in project-plan.md; Q1 (min device spec) still open. |
| C8 | project-plan.md §6.9 "Native builds — Not started" vs android-build.md + local APK builds. | Updated: Android APKs build locally; first device run + iOS still pending. |
| C9 | project-plan.md §6.10 "183 jest tests" for memory vs ~84 memory / ~200 app total today. | Corrected to the counted figures. |
| C10 | sota-gap-analysis.md matrix says server uses "SQLite sync" — server uses Postgres (`pg`, `server/README.md`). | Fixed to Postgres. |
| C11 | gap-ledger.md §5 "No tests / No lint / No CI" vs 22 jest suites + ESLint/Prettier + CI (app + server jobs). | Left as history; §7 points here. Remaining true part: website has no CI job (see D3). |
| C12 | Root README repo map omits `website/`, the eval harness, and newer docs. | Map extended. |

## D. Open decisions and timed work (not gaps, don't lose them)

- **D1** License undecided — `app/LICENSE` is still Expo's template (marketing.md §3.1). Blocks the open-source call and F-Droid.
- **D2** Domain + contact email unset — placeholders in `website/src/lib/site.ts` and `app/src/config.ts` (`https://your-domain.com/privacy/`). Blocks deploy, sitemap, Play listing, in-app privacy link.
- **D3** Website has no CI job (`.github/workflows/ci.yml` covers app + server only); `website/eslint.config.mjs` exists but never runs automatically.
- **D4** Play listing "first launch downloads about 800 MB" (marketing.md §6) is unverified against the real ExecuTorch `.pte` sizes — confirm before publishing.
- **D5** `practicalContextTokens` is 2048 (LFM) / 4096 (others) in `catalog.ts`, not "4096 for all three" as older docs say — still a placeholder until backlog #3 measures real KV-cache limits on device.
- **D6** SEO content plan (marketing.md §5, 8 posts) not started — website ships home + privacy only, no blog routes.
- **D7** Sync "latest edit wins" same-millisecond limitation, per the backend plan — accepted v1 behavior, keep it documented in-app when sync ships.

## E. Spot-checks that passed (no action)

execuTorch `package.json` block (`xnnpack`/`llm`/`opencv+phonemis`) matches android-build.md; 8 personas match project-plan.md §3.1; model catalog (LFM2.5 1.2B, Gemma 4 e2b, Phi-4-mini via `models.llm.*.DEFAULT`) matches project-plan.md §4; grounding word-boundary fix present (`grounding.ts`); regenerate grounds like a new turn and citations persist on nodes (`AssistantSession.tsx`); grounding-failure fallback no longer persists errors as replies; offline banners + paused grounding in chat and browser (`useOffline`, expo-network); FlashList message list; slash-command menu; per-thread header switcher; `makeTitle` smart titles; dead catalog types removed; onboarding gate; export `.md`/`.pdf` + clipboard fallback; local notifications for download-complete + response-ready; semantic + search + embedding caches with offline stale-serve; 30-chat fixture replay tests (`fixtures.ts`, `store.test.ts`); InteractionManager-deferred write-back; server rate limits (global 200/min, register 60/min), account lockout, refresh reuse detection (`REFRESH_REUSED`), bcrypt cost ≥ 12, no-`apiKeys` guards + negative tests both sides; share snapshot HTML + revoke + import; in-app + web account deletion; privacy policy accurately describes DuckDuckGo + Bing backup + Brave/Tavily keys and Hugging Face downloads.
