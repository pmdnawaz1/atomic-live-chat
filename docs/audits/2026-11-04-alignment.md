# Audit 2026-11-04 — docs vs code alignment

Method: read all project docs (root 2, `docs/` 8 + `plans/` 1 + `audits/` 2,
`app/` 2 + eval/analyze/quality 3, `server/` 2, `website/` 1), then verified
each material claim against `app/src` (160 files), `server/src` (15 files),
and `website/src` (32 files) by reading the implementation bodies. Server
read fully; app memory/search/store/sync/theme/navigation/chatLogic read
fully; remaining app modules verified by targeted reads of every doc-cited
behavior (~60 findings spot-checked). Test counts are `it(`/`test(` matches.

Branch: `fix/logical-flow-review`.

## A. Docs understate the code (fixed, not logged)

The 2026-10-20 logical-flow review (36 P0 · ~100 P1 · 14 P2) is largely
fixed in code, but neither `backlog.md` nor `gap-ledger.md` tracks the fix
pass. Spot-verified fixed (file:line at time of review):

- Canvas `originWhitelist` locked to `about:blank`
  (`chat/chatLogic.ts:87`, used by `CanvasSheet.tsx:169`).
- Grounding only when armed (`shouldGroundTurn`, `AssistantSession.tsx:360`);
  adaptive budget (`groundingBudgetChars`), citations-in-budget,
  attachment fit, measured web latency, ranked page blocks
  (`chatLogic.ts:173-245`).
- API keys in SecureStore, excluded from MMKV persistence
  (`store/apiKeys.ts`, `settingsStore.ts:174-178`); settings persist v1 with
  legacy migration (`settingsStore.ts:68-113`).
- Storage never bricks launch: try/catch, ephemeral fallback, rotation
  (`store/storage.ts:61-149`).
- Sync correctness: sign-out meta reset (`syncEngine.ts:334-343`), 64-bit
  note ids (`payload.ts:252-265`), edit-time memory stamps
  (`payload.ts:283-309`, `syncEngine.ts:250-257`), applied-flag reconcile
  (`syncEngine.ts:404,443`), thread tombstone clear on restore
  (`syncEngine.ts:191-198`), settings edit-time push + LWW adopt
  (`syncEngine.ts:369-385`), offline listener (`syncEngine.ts:626`),
  cross-server share base (`payload.ts:364-370`), case-insensitive apiKeys
  guard (`payload.ts:27-43`).
- Search: word-boundary freshness + extended list (specs/CEO/population/
  breaking/this year) (`grounding.ts:56-91`), keyless downgrade
  (`grounding.ts:178-190`), whole-word stemmed matching
  (`passages.ts:248-265,323-329`), truncation fallback
  (`grounding.ts:399-403`), content-type/size guards
  (`readability.ts:76-77,203-210`), invisible-char ranges incl.
  00AD/061C/FE00-FE0F (`readability.ts:24-39`), DDG anchor preference
  (`duckduckgo.ts:60-70`), fetch timeout cleared on success
  (`fetchWithTimeout.ts:14`).
- Engines: unknown model errors visibly (`useAssistant.ts:122`), llama
  n_ctx from metadata + platform GPU layers + busy guard + multi-name stop
  (`llamaEngine.ts:57-86,209-216,263-338`), sending guards
  (`AssistantSession.tsx:894-917`), dim-mismatch throws (`vectors.ts:22-24`).
- UI/shell: theme honors appearance (`theme/index.ts:100-104`),
  hydration-gated onboarding (`RootNavigator.tsx:45-70`), deep linking
  (`linking.ts`, `app.json` scheme), share list/revoke + ungated import
  (`SettingsScreen.tsx:157-179,310-338,533-549`), note editing
  (`SettingsScreen.tsx:378`), trace subscription (`useTurnTraces`),
  history content search (`chatLogic.ts:44-49`), delete confirm
  (`chatLogic.ts:52-57`), looping indeterminate bar
  (`chatLogic.ts:71-81`).
- Graph/memory: multi-hop uses plan.hops/relationPhrase
  (`graph.ts:261-262`), graph chunks merged not discarded
  (`recall.ts:46-61`), assistant side chunked (`pipeline.ts:258-268`),
  prune messages/graph (`pipeline.ts:292-296`), session delete clears
  chunks/facts/triplets (`store.ts:323-343`), pinned order preserved
  (`context.ts:88-90`), copy-on-write truncate (`context.ts:142-154`).
- Website: four-case privacy copy, connection needs, RAM, offline
  qualifier, GGUF mention (`page.tsx`, `faq.ts`, `privacy/page.tsx`),
  PNG manifest icons (`manifest.ts`), timeless phone mock
  (`phone-mock.tsx`), blog (8 posts) + changelog, validated waitlist form.
- CI runs website job (`.github/workflows/ci.yml:62-89`).

Ledger has no §8 for this pass; backlog has no rows for it (only W1-W3 for
website). Per `maintenance.md`, this audit plus a ledger §8 close the loop;
no 150-row backlog expansion is needed.

## B. Code gaps vs docs (still open, mostly tracked)

| # | Gap | Docs | Code reality |
|---|---|---|---|
| B1 | No real-device run | project-plan §6, backlog #1 | No executed-run evidence; edit/regenerate/flip, KV-cache, background all unverified |
| B2 | Background downloads foreground-only | backlog #14 (Partial) | Dep installed, never imported; UI drives ExecuTorch downloader |
| B3 | `practicalContextTokens` placeholder | backlog #3, project-plan §6 | 2048 (LFM) / 4096 (others) in `catalog.ts:47-71`, unmeasured |
| B4 | `targetSdkVersion` unset | app-store-checklist mapping | `app.json` has no `targetSdkVersion` |
| B5 | Domain + contact placeholders | consolidation D2, marketing §3.4 | `app/src/config.ts`, `website/.env.example` still `your-domain.com` |
| B6 | License undecided | consolidation D1, marketing §3.1 | `app/LICENSE` is Expo's template MIT |
| B7 | EmbeddingGemma pending | memory-pipeline, project-plan §6.10 | `HashEmbedder` 256-dim (`embed.ts:45-50`) |
| B8 | Phase-5 background jobs | memory-pipeline phases | No task-manager/background-task usage |
| B9 | Voice input absent | backlog #24 (Blocked) | No STT code; correctly blocked |
| B10 | AAB packaging | app-store-checklist (AAB for production) | `android-build.md` covers APK only; no AAB/EAS steps |
| B11 | GGUF import cache dir | logical-flow P0 (copyToCache) | `ModelsScreen.tsx:248` still `copyToCacheDirectory: true`; `updateCustomModelUri` migration exists (`settingsStore.ts:56-57`) — verify the move runs before relying on it |

B1-B9 are correctly tracked as device-only/partial/blocked/decisions.
B10 is a docs gap (checklist wants AAB, build doc gives APK). B11 needs one
confirmation read on the migration path.

## C. Stale counts and inventory

| Doc | Says | Code (2026-11-04) |
|---|---|---|
| project-plan §6.10, gap-ledger §7, backlog #21, consolidation C9 | 22 suites / ~200 tests; ~84 memory / ~200 app | 51 suites / ~485 `it/test` matches |
| consolidation intro | `app/src` (109 files) | 160 files |
| docs/README coverage | `website/src` (home, privacy, SEO routes) | + blog (8 posts), changelog, waitlist form |
| eval README log | 92.2% overall · 89.6% hard | `reports/latest.md` (2026-10-27): 92.8% / 89.0% hard; 30 + 13 replies |
| project-plan §5 | Repo structure without `dev/` | `app/src/dev/quality` shipped (Quality Lab + checks) |
| memory-pipeline.md | Pre-implementation plan ("framework not known", llama.cpp pick, base schema) |RN + ExecuTorch shipped; schema extended (semantic cache, entities/triplets/clusters); phases 0-4 + most of 5 done |
| phase2-plan.md | Future-tense plan | P0/P1 largely done per backlog; doc has no completion headers (except §10 P0, §8 encryption) |
| backend plan | "Work happens on `audit/p0-gap-fixes`" | Current branch `fix/logical-flow-review` (historical ref) |
| gap-ledger §4/phase2-plan §10 | "4096 for all three" | 2048/4096/4096 (`catalog.ts`) — consolidation D5 already notes this |

## D. Doc-vs-doc notes

- D1 `maintenance.md` "Backlog statuses match what the code actually does"
  is violated by §A (fixes unlogged) and §C (counts stale). Fixed by this
  audit + ledger §8 + count updates.
- D2 Marketing Play title (`Smart AI: Private Offline Chat`) differs from
  `app.json` name (`Personal Smart AI`). Likely intentional (store listing
  vs app name) but undocumented — confirm before publishing.
- D3 SOTA matrix "Tool Execution: SOTA Aligned (Canvas)" overstates: Canvas
  previews HTML/SVG but there is no code interpreter or tool-use loop.
  Reword to "artifact preview; no tool execution" on next SOTA touch.
- D4 App-store-checklist §"How this project satisfies" says crash reporting
  via Play vitals (correct) — the earlier "add-crash-reporting"
  contradiction flagged in the logical-flow review is already resolved in
  the current text. No action.

## E. Spot-checks that passed

ExecuTorch `package.json` block (xnnpack/llm/opencv+phonemis) matches
`android-build.md`; 8 personas match project-plan §3; catalog trio via
`models.llm.*.DEFAULT` matches §4; grounding word boundaries present;
regenerate grounds like a new turn; citations persist on nodes;
grounding-failure fallback; offline banners + paused grounding; FlashList;
slash commands; header switcher; smart titles; dead types removed;
onboarding gate; export .md/.pdf + clipboard; local notifications; semantic
+ search + embedding caches with stale-serve; fixture replay tests;
InteractionManager write-back; server rate limits, lockout (consecutive +
window), refresh reuse (`REFRESH_REUSED`), bcrypt cost 12, no-apiKeys
guards + negative tests both sides, token-version revocation; share
snapshot + revoke + import + list; in-app + web deletion; privacy policy
matches app behavior (DDG + Bing, keys, HF, sync caveat, backups
unencrypted, permissions).

## F. Recommendations

1. Land this audit + `docs/architecture.md` + ledger §8 + count fixes.
2. Confirm B11 (GGUF cache→persistent migration runs) and D2 (listing title).
3. Add AAB steps to `android-build.md` or downgrade the checklist to APK-only
   for the first submission (B10).
4. Keep `memory-pipeline.md` as the plan; do not rewrite history — the
   "Implementation status" note + `architecture.md` carry the present.
5. Next fix pass: re-run the logical-flow-review checklist against code and
   close or re-file each remaining line item individually.

## G. Every-line pass (2026-11-04, same day)

Method: 10 scoped verifiers each listed every file in its scope and opened
every implementation + test body fully (read_file to end-of-file); a
synthesis child merged and ranked. Union of `filesRead` covers all 160
`app/src` files, all 15 `server/src` files, 4 server test suites, 2
migrations, all 32 `website/src` files, 2 website suites, the eval/analyze
runners + `cases.json` + `reports/latest.md` (17 fixtures read; older dated
reports and `.build/` skipped by design). Two files were cited with line
numbers but omitted from one `filesRead` list (`store/memoryStore.ts`,
`sync/tokenStore.ts`); the parent read both fully afterward — coverage is
160/160 with nothing unread.

Child-observed test runs: website 33/33 green; server 26/27 (sole failure is
the G-P1 time-bomb below; store behavior is contract-correct).

### G0. Closed by this pass

- **B11 closed:** the GGUF cache→persistent migration DOES run —
  `ModelsScreen.tsx:220-242` calls `migrateCachedCustomModels` (`gguf.ts:67-88`)
  on every mount until nothing remains, writes back via `updateCustomModelUri`,
  alerts on evicted files; covered by `gguf.test.ts:80-108`.
  `copyToCacheDirectory: true` is transient picker staging only. F1 done.
- **D3 closed:** SOTA "Tool Execution: SOTA Aligned (Canvas)" reworded to Partial
  (artifact preview only; no code interpreter or tool-use loop).
- **§C eval-log staleness superseded:** README carries the 2026-10-27 row
  (92.8%/89.0%), corrected here to "(17 shipped + 13 hard)".

### P0 (3)

| # | Finding | Disposition |
|---|---|---|
| G-P0-PRIV | `project-plan.md` §1/§2/§7 claimed the server holds "only account/user data — never chat content", but signed-in sync pushes full thread payloads + memory notes (`sync/payload.ts:78-92`, `syncEngine.ts:389-407`). Same staleness in the `store/storage.ts` header comment. | Doc lines + the comment fixed to signed-in sync wording |
| G-P0-DEL | `migrations/001_init.sql:13` adds `users.deleted_at` vs API_CONTRACT "No soft-delete stage; deletion is immediate and total" (vestigial: UPDATE immediately followed by DELETE in one txn + `IS NULL` filters). Backend plan line 90 ("soft-delete then purge") likewise stale; the plan is historical, noted not edited. | Contract states user-visible truth; filed F10 |
| G-P0-GUARD | `no-apikeys.test.ts:9` `/apikeys?/i` misses `api_keys` (snake/kebab/spaced), so a literally-named column would pass the guard `server/README` cites. | Filed F9 |

### P1 (23: 16 doc lines fixed in place, 7 code bugs filed)

Doc lines fixed: context-meter location (phase2 §2/§10 → thread settings
sheet), swipe-to-delete → long-press (project-plan §6.7), `useAssistant` →
`useBuiltinAssistant` (§6.2), 5 → 8 personas (§6), `/tldr` added (phase2 §3),
gray-out → banner wording (offline mode), Readability-port → strip-tags (§2),
memory store "not started" → done (phase2 §8), sidebar attribution
(app/README + architecture.md), SOTA sorted-facts → priority-ordered
(§2/§3/§5), README graph triplets + graph tables, eval overcount "(17 shipped
+ 13 hard)", taxonomy location (quality README), grading-table scope note,
eval intent +5 tags, checklist Data Safety / Privacy URL / deletion rows →
shipped state.

| # | Code bug | Backlog |
|---|---|---|
| G-P1-READER | phase2 §3 P1 single-message Reader mode missing (only tables + code-block Canvas); was untracked | F4 |
| G-P1-NUDGE | phase2 §6 opt-in nudge/scheduled tips have no code (immediate-only notifications, no Settings toggle); was untracked | F5 |
| G-P1-HARNESS | Harness vs device grading differs despite "same checks": `citationCount=MAX_SAFE_INTEGER` (`run.mjs:218`) vs real count (`report.ts:52`); `allowsExample` (`run.mjs:222`) with no device counterpart. Unified both sides; READMEs updated | F6 |
| G-P1-TIME | `sync-share.test.ts:213-310` fixed 2026-09-20 dates vs 30-day retention — fails today; store correct | F7 |
| G-P1-BLOG | Blog newer/older inverted (`[slug]/page.tsx:43-45`, oldest-first list) + index order | F8 |
| G-P1-SITEMAP | Sitemap `/blog/` lastModified uses oldest post (`sitemap.ts:20`) | F8 |
| G-P1-UTF8 | `decodeUtf8` 4-byte branch uses `fromCharCode` not `fromCodePoint` (`readability.ts:150-157`; no-TextDecoder fallback only) | F11 |

### P2 (6 nits)

Fixed: SOTA `` `clusters` `` → `` `entity_clusters` `` (§2), `planTurn` cite
→ `pipeline.ts` (§4), triplets call-site → `pipeline.writeBackTurn` (§5),
ui/ ListGroup/ListRow added to app/README. Filed with F8: `Globe` dead import
(`phone-mock.tsx:3`), `<Strong> derived` typo (`post-content.tsx:28`).

### Clean scopes + notes

- Zero findings: settings/backup/export/attachments/logging (providers,
  per-provider drafts, strict backup format + allow-list, newer-wins merge,
  SAF/fallback, md/pdf wiring, picker guards, trace logger cap-50 + viewer).
- Unasserted contract paths (test-coverage notes, no backlog): RATE_LIMITED,
  password-"different" rule, share `revokedAt`, share apiKeys path,
  `mem-<hex>` format enforcement.
- Code-internal notes from verifiers (not independently re-checked, no doc
  impact): `MessageBubble` local `hostOf` dup; inline success trace vs
  `buildTurnTrace` dup; assistant facts attributed to `userMsgId`;
  `MemoryStats.graphStats` never populated; `applyingRemote` snapshot
  staleness mildly distorting memory LWW; `saveTokens` sequential-write
  asymmetry; duplicate "ends complete" check; `Finding.intent` hardcoded null;
  dead `HARD_ONLY` / `precedingUserTurn`; stale `useAssistant` header;
  llama `nPredict` 512 vs builtin 700; attachment size-guard skip when picker
  omits size; `useOffline` unmount-before-probe listener leak (negligible at
  app root) + hook body without render test.
