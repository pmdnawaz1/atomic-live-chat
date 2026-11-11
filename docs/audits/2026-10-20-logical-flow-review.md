# Logical flow review 2026-10-20 — every flow, UI, backend, enhancements

Method: 7 read-only reviewers (chat, memory, search, browser/models/LLM,
backend+sync, settings/personas/app-shell, website) each opened the
implementation bodies in its area and traced every flow end to end, then a
synthesis pass merged and ranked. 36 P0 · ~100 P1 · 14 P2 · 1 unresolved.

Spot-verification by the author (this pass): Canvas `originWhitelist`
([CanvasSheet.tsx](../app/src/chat/CanvasSheet.tsx:159)), sync-meta reset
gap ([syncEngine.ts](../app/src/sync/syncEngine.ts:308)), and MMKV-backed
API keys ([settingsStore.ts](../app/src/store/settingsStore.ts:29))
confirmed in source. One correction applied: API keys are NOT plaintext —
MMKV is AES-256 encrypted at rest; the real issue is keys living in the
general settings blob instead of SecureStore. Treat the rest as
review-grade findings: each cites file:line, but confirm in code before
scheduling.

## P0 — logic bugs (fix before they bite)

Privacy / data leaving the device:

- [BUG] `app/src/chat/CanvasSheet.tsx:159` — preview WebView sets
  `originWhitelist ['*']` with JavaScript enabled, letting model-generated
  HTML navigate anywhere.
- [BUG] `app/src/chat/AssistantSession.tsx:326` — `web_search` intent
  grounds even with the toggle off, so freshness-word queries leave the
  device despite grounding disabled.
- [BUG] `app/src/memory/rewrite.ts:131` — searchable concatenates prior
  topicContext, so earlier-turn text leaks into the current provider query.
- [BUG] `app/src/search/grounding.ts:260` — attachment/page blocks skip
  the untrusted-data instruction applied to web results, widening
  prompt-injection from arbitrary pages.
- [BUG] `app/src/search/readability.ts:70` — `fetchPageText` has no
  content-type/size guard; PDFs/images/huge pages load fully into memory
  as prompt garbage.

Secrets / launch safety:

- [BUG] `app/src/store/settingsStore.ts:29` — Brave/Tavily API keys persist
  in MMKV-backed settings instead of SecureStore. (Severity note: MMKV is
  encrypted at rest, so this is hardening, not a plaintext leak.)
- [BUG] `app/src/store/storage.ts:27` — `getOrCreateEncryptionKey` has no
  try/catch, so a SecureStore failure throws at import time and bricks
  launch; no rotation/migration either.

Sync correctness (data loss / missed rows):

- [BUG] `app/src/sync/syncEngine.ts:308` — sign-out/delete never resets
  sync meta, so signing into another account reuses its cursor/tombstones
  and misses older rows.
- [BUG] `app/src/sync/payload.ts:243` — `noteIdFor` is 32-bit FNV, so
  colliding note contents share one id and a tombstone can delete a
  distinct note.
- [BUG] `app/src/sync/payload.ts:267` — `buildMemoryRows` stamps every
  note with now on each push, so local notes always beat concurrent
  remote edits in LWW.
- [BUG] `app/src/sync/api.ts:235` — `apiPushThreads`/`apiPushMemory`
  discard per-row applied flags, so LWW-tie losers keep stale rows
  forever since pull merge is strict-newer.
- [BUG] `server/src/routes/sync.ts:265` — pull cursor is pre-query nowMs,
  so rows committed after the SELECT with older updatedAt are skipped on
  later pulls.
- [BUG] `server/src/routes/share.ts:233` — share create snapshots
  tombstoned threads without a deletedAt check, publishing stale
  snapshots of deleted chats.
- [BUG] `server/src/routes/auth.ts:423` — password change revokes refresh
  tokens but outstanding access tokens stay valid until TTL expiry.
- [BUG] `app/src/sync/syncEngine.ts:187` — reappearing thread ids never
  clear their tombstone (memory does at :234), so backup-restored chats
  push row+tombstone together.
- [BUG] `app/src/sync/syncEngine.ts:335` — settings push is timestamped
  with flush-time now instead of the edit time, so stale offline edits
  beat newer remote settings.
- [BUG] `app/src/sync/syncEngine.ts:461` — after a lost settings push
  adopts the remote timestamp, the pull tie keeps local so winning
  remote settings never apply.

Destructive / unguarded actions:

- [BUG] `app/src/chat/ChatHistoryPanel.tsx:337` — thread Delete executes
  immediately on tap with no confirmation alert.
- [BUG] `app/src/models/ModelsScreen.tsx:64` — delete has no
  active/loaded-model guard, so weights can be deleted from under a live
  ExecuTorch runner.
- [BUG] `app/src/models/ModelsScreen.tsx:150` — GGUF import uses
  copyToCacheDirectory, which the OS can evict, silently orphaning
  registered custom-model URIs.
- [BUG] `app/src/chat/AssistantSession.tsx:172` — cancel-download deletes
  model files on a fixed 500ms timeout without confirming the transfer
  aborted, racing a quick resume.
- [BUG] `app/src/memory/store.ts:295` — deleteSession deletes
  messages+summaries only; chunks, facts, entities and triplets from the
  session stay recallable.
- [BUG] `app/src/settings/SettingsScreen.tsx:91` — one keyDraft is shared
  across providers and not reset on switch, so a key typed for Brave can
  be saved onto Tavily.

LLM engines:

- [BUG] `app/src/llm/useAssistant.ts:60` — unknown/custom modelId silently
  falls back to the DEFAULT catalog model, running the wrong weights
  under the custom label.
- [BUG] `app/src/llm/useAssistant.ts:89` — acquire/switchConversation
  chain still reseeds after cancel, letting an unmounted session clobber
  the shared KV cache.
- [BUG] `app/src/llm/sharedEngine.ts:259` — sendTurn reseed failure leaves
  conversation set with empty KV, so later turns skip reseed and generate
  in wrong context.
- [BUG] `app/src/llm/sharedEngine.ts:134` — `onWorker(runner.prefill)`
  passes an unbound method into the worklet, risking a lost-this crash
  on device.
- [BUG] `app/src/llm/llamaEngine.ts:63` — initContext hardcodes n_ctx
  4096/n_gpu_layers 99, ignoring model budget and device RAM with OOM
  risk on low-end phones.
- [BUG] `app/src/llm/llamaEngine.ts:184` — sendMessage has no busy guard,
  so concurrent sends on one ctx corrupt the shared historyRef.

Chat concurrency (overlapping generations):

- [BUG] `app/src/chat/AssistantSession.tsx:664` — handlePickSuggestion
  fire-and-forgets runNewTurn with no sending guard, so rapid taps start
  concurrent overlapping generations.
- [BUG] `app/src/chat/AssistantSession.tsx:676` — handleRegenerate has no
  sending guard, so action-sheet Regenerate mid-stream launches a
  concurrent generation on a rebuilt session.
- [BUG] `app/src/chat/AssistantSession.tsx:688` — version-nav flip is
  allowed mid-stream and rebuilds the live session while streamInto keeps
  writing into the detached node.
- [BUG] `app/src/chat/AssistantSession.tsx:659` — suggestion tap bypasses
  isReady/sending guards, so tapping before the model loads leaves an
  orphan user message with no reply and no retry.

Memory store crash paths:

- [BUG] `app/src/memory/store.ts:222` — dim-change path drops/recreates
  chunks_vec outside try/catch; if vec0 is missing, init() throws and
  all memory disables.
- [BUG] `app/src/memory/driver.ts:41` — toBytes throws on any
  non-Uint8Array/ArrayBuffer BLOB shape, crashing reads on drivers
  returning arrays.
- [BUG] `app/src/memory/caches.ts:80` — corrupt cached JSON throws a raw
  parse Error on the fresh-hit path instead of ignoring the row and
  refetching.

## P1 — bugs, missing UI/backend, corrections

Chat UI/logic:

- [BUG] `MessageBubble.tsx:335` — memo comparator omits
  onRegenerate/onShare/onLongPress, so Regenerate stays visible and
  tappable while streaming.
- [BUG] `AssistantSession.tsx:143`, `ChatConversation.tsx:110`,
  `ChatScreen.tsx:34` — pendingContext seeds once from route params so a
  second send-to-chat and staged attachments on rebuild are dropped,
  while consumed params are never cleared so dismissed attachments
  resurrect on remount.
- [BUG] `AssistantSession.tsx:950` — onContentSizeChange plus per-flush
  scrollToEnd yanks the list to bottom every ~65ms mid-stream, defeating
  jump-to-latest.
- [MISSING-UI] `AssistantSession.tsx:855` — resuming only changes the
  banner label; the regenerate target renders as a blank gap with no
  skeleton or typing indicator until ready.
- [BUG] `AssistantSession.tsx:505` — failed turns persist a 'Something
  went wrong' assistant node that gets reseeded into future context, with
  no retry affordance.
- [BUG] `AssistantSession.tsx:559` — regenerate path never calls
  addTurnTrace, so the viewer fabricates a zero-latency placeholder
  presented as real execution data.
- [BUG] `AssistantSession.tsx:605` — compact-conversation silently no-ops
  when busy/unready, on short threads, and on summarizer failure, with no
  toast or alert.
- [BUG] `PromptInputBar.tsx:128` — paste chip shows total input length
  instead of the pasted delta.
- [BUG] `SearchResultsSheet.tsx:12` — hostOf regex `/^www./` has an
  unescaped dot, stripping 'www' plus any character.
- [BUG] `AssistantSession.tsx:721` — handleSearchWeb swallows failures
  into results:[], so errors render as 'No results found' with no error
  state.
- [BUG] `AssistantSession.tsx:745` — use-as-context page-fetch failure
  silently falls back to the snippet while still firing success haptics.
- [BUG] `ChatHistoryPanel.tsx:117` — history search matches titles only,
  never message contents.
- [BUG] `ChatScreen.tsx:205` — onExportThread fire-and-forgets
  exportThread with no catch, so export failures are completely silent.
- [MISSING-UI] `MessageBubble.tsx:70` — code-block 'Edit' opens canvas
  where edits can never be saved back; closing discards them.
- [BUG] `AssistantSession.tsx:740` — attach/canvas/search-context setters
  unconditionally overwrite pendingContext, silently discarding a staged
  attachment.
- [BUG] `DownloadBanner.tsx:26` — indeterminate mode animates to 100%
  once over 1200ms instead of looping, ending as a misleading full bar.
- [BUG] `AssistantSession.tsx:443` — stop cannot cancel a turn during
  search/preparePrompt; generation starts after stop and completes as
  success.
- [BUG] `AssistantSession.tsx:579` — regenerate path re-persists the same
  user turn, duplicating log rows, chunks and semantic rows.
- [BUG] `AssistantSession.tsx:333` — Math.max(800, webChars) forces >=800
  grounding chars when room is tightest, the opposite of adaptive
  shedding.
- [BUG] `AssistantSession.tsx:348` — citations attach all 5 sources even
  when buildContext drops the web slot, so chips cite text the model
  never saw.
- [BUG] `AssistantSession.tsx:377` — pendingContext attachment is composed
  after buildContext, bypassing the token budget and risking overflow.
- [BUG] `AssistantSession.tsx:739` — Use-in-chat injects raw first-2000
  head chars (nav/banners) unranked, contradicting the passages ranker.
- [BUG] `AssistantSession.tsx:387` — web trace latencyMs is hardcoded 0,
  so grounding timing telemetry is never measured.
- [MISSING-UI] `AssistantSession.tsx:352` — snippet-only grounding (all
  page fetches failed) shows no indicator; stale=false hides that no
  page was read.
- [CORRECTION] `AssistantSession.tsx:494` — turn-trace writeback fields
  are hardcoded stubs never updated by the async write-back.
- [CORRECTION] `AssistantSession.tsx:481` — trace tokenBudget reports
  count*constant placeholders, not measured tokens.

Memory pipeline:

- [BUG] `pipeline.ts:90` — planTurn catch resets facts to [], discarding
  already-loaded durable facts when graph retrieval throws.
- [BUG] `pipeline.ts:236` — writeBackTurn chunks/embeds only userText;
  assistantText never becomes a chunk so recall misses
  assistant-supplied info.
- [BUG] `store.ts:372` — deleteChunk leaves entity_paragraphs links
  orphaned; pruneChunks inherits the leak.
- [BUG] `vectors.ts:19` — cosineSim silently truncates to min length on
  dim mismatch, yielding bogus scores instead of an error.
- [BUG] `context.ts:143` — last-resort truncation assigns last.content on
  a shallow copy, mutating the caller's turn object.
- [BUG] `facts.ts:18` — DIET_RE only matches contracted I'm; uncontracted
  'I am vegetarian' learns no fact.
- [BUG] `graph.ts:241` — retrieveGraphEvidence ignores
  plan.hops/relationPhrase, so multi-hop retrieval is
  single-neighborhood only.
- [BUG] `recall.ts:76` — recallGraphAugmentedMemories fetches
  graph-linked chunks then discards them, returning baseChunks only.
- [BUG] `store.ts:808` — putSemanticReply never dedups, so repeats of one
  question fill the 200-row cap with identical rows.
- [BUG] `context.ts:88` — pinnedFacts are sorted alphabetically,
  destroying caller priority before cap-dropping.
- [BUG] `background.ts:57` — flushWriteBackQueue counts task errors but
  never logs them and callers ignore the result, hiding lost write-backs.
- [BUG] `pipeline.ts:264` — write-back prunes only chunks and search
  cache; messages, entities, triplets and links grow unbounded.
- [BUG] `store.ts:477` — kinds filter applies after RRF fusion, so
  filtered recall can under-fill limit despite further matches existing.
- [MISSING-UI] `MemoryScreen.tsx:222` — Storage shows 4 stats only;
  embed/semantic/graph counts hidden and no clear-all control exists.
- [MISSING-UI] `MemoryScreen.tsx:80` — facts list has no search though
  searchFacts exists.
- [MISSING-BACKEND] `rewrite.ts:151` — classifyWithFallback LLM second
  opinion is never called; planTurn uses rules-only classifyIntent.
- [MISSING-BACKEND] `AssistantSession.tsx:426` — persistTurn never passes
  llmSummarize, so rolling summaries are always extractive in prod.
- [MISSING-BACKEND] `context.ts:168` — orderContextBlocks is dead;
  composePrompt duplicates assembly so the orderings can diverge.
- [MISSING-BACKEND] `recall.ts:18` — recallMemories/recallMemoryTexts are
  dead in prod; planTurn bypasses them with inline db.recall.

Search / grounding:

- [BUG] `grounding.ts:274` — prompt header claims results were 'fetched
  just now' even when serving stale offline cache, misleading the model.
- [BUG] `grounding.ts:149` — budget subtracts snippets+headers then clamps
  to 300, so contextBlock always exceeds totalChars and the adaptive
  budget is fiction.
- [BUG] `grounding.ts:173` — dedup checks snippet.includes(chunk prefix),
  backwards: near-duplicate passages are kept and budget is spent twice.
- [BUG] `grounding.ts:182` — passages longer than remaining budget are
  skipped with no truncation, so a tight budget can yield zero passages.
- [BUG] `grounding.ts:14` — cleanSearchQuery leaves dangling filler,
  hurting provider relevance.
- [BUG] `grounding.ts:45` — freshness regex over-fires on 'update my
  profile'/'score my essay', forcing needless searches.
- [MISSING-BACKEND] `grounding.ts:56` — freshness list under-fires (no
  specs/CEO/population/breaking/this year), leaving default-off factual
  queries ungrounded.
- [MISSING-BACKEND] `grounding.ts:121` — Brave/Tavily missing/invalid key
  or 429 has no downgrade to keyless DDG; grounding fails though a free
  fallback exists.
- [BUG] `duckduckgo.ts:47` — block regex stops at the first nested closing
  tag, truncating blocks before their snippet (title-only results).
- [BUG] `duckduckgo.ts:54` — generic first-href match wins over the
  result__a fallback, so icon/favicon anchors yield wrong title/URL pairs.
- [BUG] `duckduckgo.ts:90` — flat-HTML fallback pairs titles[i] with
  snippets[i] positionally, so one missing snippet shifts every later one.
- [BUG] `duckduckgo.ts:135` — Bing set returned when relevance >= ddgScore
  even if both are near zero, feeding wrong-query results to the model.
- [BUG] `duckduckgo.ts:139` — when Bing fails after low-relevance DDG
  results, the wrong-query DDG set is returned rather than empty/error.
- [BUG] `bing.ts:23` — splitter requires an exact li class match so
  quotes/attr order/whitespace changes silently yield zero results.
- [BUG] `bing.ts:27` — first https href in the header is taken as the
  result URL, so avatar/tracking links beat the real link.
- [BUG] `bing.ts:32` — date-strip regex deletes up to 30 chars before any
  middle-dot, mangling snippets like 'Fish & Chips · guide'.
- [BUG] `fetchWithTimeout.ts:15` — timer cleared only in catch, so success
  leaves it firing abort mid-body-read and can break large
  response.text() reads.
- [BUG] `passages.ts:141` — plural stem turns news→new and glass→glas, so
  freshness queries match nearly every passage and ranking collapses.
- [BUG] `passages.ts:142` — scoreChunk uses substring indexOf, so stock
  matches livestock and cats→cat matches certificate.
- [BUG] `passages.ts:233` — resultRelevance shares the substring+stem
  flaw, so wrong-query DDG sets score high and defeat the Bing trigger.
- [BUG] `passages.ts:84` — chunkText drops all lines under 40 chars and
  pipe-heavy lines, deleting tables that stock/score queries need.

Browser:

- [BUG] `BrowserScreen.tsx:91` — sendTabToChat re-fetches raw head text
  instead of ranking passages or reusing the WebView, losing JS-rendered
  content.
- [MISSING-UI] `BrowserScreen.tsx:95` — offline send-tab falls back to a
  URL-only block with no notice, so the next reply silently lacks page
  content.
- [BUG] `BrowserScreen.tsx:74` — setHandledUrl/setTabs/setActiveId run
  during render for deep-links instead of useEffect (render-phase side
  effects).
- [BUG] `BrowserScreen.tsx:79` — new/deep-link tab id derives from
  tabs.length plus URL, so opening the same URL twice collides, breaking
  tab keys and activation.
- [BUG] `BrowserScreen.tsx:124` — setActiveId is called inside the setTabs
  updater, which breaks under double-invoke and desyncs the active tab.
- [BUG] `BrowserScreen.tsx:186` — loading stop button calls reload(), so
  Stop never stops; WebViewInstance exposes no stopLoading.
- [BUG] `BrowserScreen.tsx:191` — offline branch unmounts the WebView,
  destroying history and scroll; mid-flow offline flip loses page state.
- [BUG] `BrowserScreen.tsx:143` — onNavigationStateChange writes nav.url
  via stale render-closure activeTab.id, misattributing URLs after fast
  tab switches.
- [BUG] `BrowserScreen.tsx:122` — closing the last tab replaces state
  without resetting activeId/addressInput/nav flags, leaving a stale
  address bar.
- [MISSING-UI] `BrowserScreen.tsx:199` — WebView has no
  onError/renderError/empty state, so failed loads show a blank view
  with no retry.
- [BUG] `BrowserScreen.tsx:87` — sendTabToChat fires the success haptic
  before fetchPageText resolves, signaling success even when offline or
  fetch fails.

Models / LLM engines:

- [MISSING-UI] `ModelsScreen.tsx:193` — catalog rows offer select/delete
  only with no download progress/pause/resume/cancel; that UI exists
  only in the chat banner.
- [BUG] `models/storage.ts:17` — executorchCacheDir uses
  SDCardDir/DocumentDir while the comment promises the cacheDir layout,
  so delete can miss real weights.
- [BUG] `ModelsScreen.tsx:21` — StorageMeter refreshes only on
  downloadedCount, so custom-model add/remove never updates the meter.
- [MISSING-BACKEND] `useAssistant.ts:48` — download contract exposes
  pause/resume only, so cancel is a chat-side pause plus delayed delete
  with no engine primitive.
- [BUG] `sharedEngine.ts:64` — eos is filtered only on exact token
  equality, so chunked or embedded eos leaks into visible replies on
  device.
- [BUG] `llamaEngine.ts:104` — generate fallback retries after a partial
  stream, concatenating partial tokens with the retry into a duplicated
  reply.
- [BUG] `llamaEngine.ts:195` — stop probes only stopCompletion and
  silently no-ops on llama.rn versions exposing a different stop name.
- [BUG] `llamaEngine.ts:66` — readToken reads only the token field, so
  versions emitting text/content/delta yield empty replies with no error.
- [BUG] `seed.ts:11` — seed budget uses 4 chars/token and 1536 reserve
  while sharedEngine uses 3.5 and 700, so seeds can still overflow KV.

Notifications / network:

- [BUG] `notifications/index.ts:11` — configured is set true before
  permission resolves, so a denied first prompt permanently disables
  future prompts.
- [MISSING-UI] `notifications/index.ts:24` — notifyNow swallows
  permission errors with no rationale or settings link, so users never
  learn alerts are blocked.
- [BUG] `notifications/index.ts:16` — handler returns only
  shouldShowBanner, missing alert/sound/badge keys needed on some SDK
  versions.
- [BUG] `useOffline.ts:10` — initial offline=false until the async probe
  resolves, so cold offline boot briefly renders online UI and can start
  web work.
- [BUG] `useOffline.ts:19` — listener checks isConnected only and ignores
  isInternetReachable, so captive-portal WiFi reads as online and
  grounding fails.
- [MISSING-BACKEND] `useOffline.ts:18` — no mid-flow transition/abort
  signal exists, so in-flight search/fetch and downloads continue after
  an offline flip.

Backend / sync / accounts / share / export:

- [BUG] `server/src/routes/auth.ts:230` — login lockout counts cumulative
  failures rather than consecutive ones, so five lifetime typos trigger
  a 15-minute lock.
- [BUG] `ChatScreen.tsx:78` — share runs without pushing first, so
  threads never synced fail with NOT_FOUND Unknown thread.
- [BUG] `syncEngine.ts:625` — importFromLink resolves pasted links
  against the current baseUrl, ignoring the URL host, so cross-server
  links always fail.
- [BUG] `AuthScreen.tsx:387` — server URL commits only on blur/submit of
  that field, so tapping Sign in after editing uses the stale URL.
- [BUG] `AuthScreen.tsx:240` — reachability indicator pings the committed
  baseUrl instead of the draft being typed, misleading while editing.
- [BUG] `attachments/index.ts:64` — empty-file branch alerts but never
  returns null, so an empty attachment chip is still attached.
- [BUG] `exportThread.ts:166` — unavailable outcome is unreachable since
  shareThreadFile only returns shared/copied, leaving a dead alert
  branch.
- [BUG] `payload.ts:33` — client apiKeys scan is case-sensitive while the
  server rejects case-insensitively, so odd-cased keys fail push with 400.
- [MISSING-UI] `SettingsScreen.tsx:340` — no share-link list/revoke UI;
  revoke is reachable only from the transient copy alert.
- [MISSING-UI] `SettingsScreen.tsx:339` — share import field is gated on
  sign-in although resolve is public, so signed-out users cannot import
  links.
- [CORRECTION] `server/API_CONTRACT.md:126` — memory note id documented
  as `<uuid>` but implementation uses content-hash mem-`<hex>` ids.
- [CORRECTION] `server/API_CONTRACT.md:23` — error-code table omits
  EMAIL_TAKEN (409) even though register returns it.

Settings / personas / app shell:

- [BUG] `app/src/config.ts:6` — PRIVACY_POLICY_URL is still the
  placeholder your-domain.com URL, so Settings → Privacy policy opens a
  dead URL.
- [BUG] `app/src/theme/index.ts:87` — useTheme() reads only
  useColorScheme() and ignores settingsStore.appearance, so the Settings
  Appearance picker never changes the theme.
- [BUG] `RootNavigator.tsx:29` — onboarding gate reads hasOnboarded with
  no persist-rehydration gate, so returning users flash OnboardingScreen
  on cold start.
- [MISSING-UI] `SettingsScreen.tsx:283` — API-key Field allows replace but
  clearApiKey has zero UI callers, so a saved key can never be removed.
- [MISSING-UI] `SettingsScreen.tsx:284` — secure API-key Field has no
  show/hide toggle (unlike AuthScreen's eye button), so a pasted key
  cannot be verified.
- [MISSING-UI] `SettingsScreen.tsx:308` — pinned-note rows offer delete
  only with no edit affordance, unlike Memory facts which are editable
  in place.
- [BUG] `SettingsScreen.tsx:357` — trace count/clear rows call
  getTurnTraces() during render with no subscription, so clearing never
  refreshes the list.
- [BUG] `SettingsScreen.tsx:141` — export alert only handles result
  'saved'; the non-Android 'shared' path succeeds silently with no
  confirmation.
- [BUG] `settingsStore.ts:91` — persist has no version/migrate (chatStore
  has v3), so schema changes cannot migrate and upgraders replay
  first-run onboarding.
- [BUG] `syncEngine.ts:470` — remote settings validate persona/provider
  but accept any non-empty model string, activating unknown model ids
  with no fallback.
- [MISSING-UI] `SettingsScreen.tsx:53` — Field TextInputs expose only
  placeholder plus a generic Save label, with no accessibilityLabel for
  screen readers.

Website / docs corrections:

- [CORRECTION] `website/src/app/page.tsx:197` — only-three-situations
  claim contradicts privacy policy's exactly-four-cases (model
  downloads, browser omitted).
- [CORRECTION] `website/src/lib/faq.ts:5` — only-things-needing-connection
  claim omits model downloads and in-app browser traffic.
- [CORRECTION] `website/src/app/page.tsx:93`, `docs/marketing.md:190` —
  about-800-MB size is unverified (no size in app/catalog) and one-time
  misleads since each model downloads separately; confirm real .pte
  sizes before publishing.
- [CORRECTION] `website/src/app/page.tsx:221`,
  `website/src/app/privacy/page.tsx:164` — Only-the-question overstates:
  follow-ups merge prior-turn topic words via rewriteFollowUp before
  searching.
- [CORRECTION] `website/src/lib/faq.ts:21` — at-least-4GB-RAM excludes 3GB
  phones the default LFM2.5 model targets (recommendedRamGb 3).
- [CORRECTION] `website/src/app/page.tsx:106` — 100%-offline-chatting
  needs an after-download qualifier; first chat requires the model
  download.
- [CORRECTION] `docs/marketing.md:61` — model-choice weakness is outdated;
  app now imports custom GGUF weights via ModelsScreen picker.
- [CORRECTION] `docs/app-store-checklist.md:73` — add-crash-reporting
  contradicts privacy never-use-crash-reporters; rely on Android vitals
  instead.
- [BUG] `website/src/components/site-header.tsx:40` — mobile header crowds
  full product name + long beta CTA + hamburger and can overflow 360px
  widths.
- [MISSING-UI] `docs/marketing.md:141` — 8 planned SEO posts have no blog
  routes; site ships home + privacy + 404 only, with no changelog page.
- [MISSING-UI] `docs/marketing.md:225` — promised in-app Send-feedback
  email link has no mailto/feedback entry anywhere in app/src.

## P2 — enhancements

- `AssistantSession.tsx:648` — a bare or unknown slash command
  ('/summarize' alone) is sent literally to the model with no hint that
  args are required.
- `AssistantSession.tsx:306` — semantic-cache hits skip grounding even
  when armed, serving citation-less replies.
- `bing.ts:55` — only !response.ok throws, so a 200 consent/captcha page
  parses as zero results with no fallback signal.
- `readability.ts:24` — stripInvisible misses 00AD/061C/FE00-FE0F
  selectors, leaving alternate injection carriers in page text.
- `syncEngine.ts:510` — offline flush relies on foreground events and
  edits only; no connectivity-change listener, so reconnect while
  foregrounded never syncs.
- `ui/Sheet.tsx:160` — fixed-height rows with numberOfLines={1} and no
  allowFontScaling handling anywhere breaks large Dynamic Type sizes.
- `app/app.json:1` — no scheme/linking config, so share links cannot open
  via deep link and must be pasted manually into Settings import.
- `website/src/app/page.tsx:173` — personas card lists 5 of 8 personas,
  omits Study Buddy, Code Helper, Translator.
- `website/src/app/page.tsx:286` — Pick-the-model-yourself undersells:
  site never mentions custom GGUF import the app supports.
- `website/src/lib/site.ts:27` — beta waitlist is a bare mailto with no
  form, confirmation, or signup tracking.
- `website/src/app/manifest.ts:16` — manifest icons list SVG only;
  Android installability needs PNG 192px and 512px icons.
- `.github/workflows/ci.yml:8` — CI runs app + server only; website
  lint/build never runs automatically.
- `website/src/components/phone-mock.tsx:30` — mock shows specific iPhone
  17 prices that will go stale; use a timeless example.
- `website/src/app/privacy/page.tsx:185` — Tavily link uses non-canonical
  host (redirects to www); link www directly.

## Unresolved

- Bing privacy-policy link assumed live (not fetched); all other external
  policy links verified 200.

## Follow-up (same day, branch fix/logical-flow-review)

- Bing link resolved: redirects to the canonical
  `https://www.microsoft.com/privacy/privacystatement` (verified 200);
  privacy page now links the canonical host, with a regression test.
- Both partials closed: `notifyNowThenRationale` (once-per-session
  rationale, both prod call sites) and prod `llmClassify` wiring
  (`runEphemeralTurn` on ExecuTorch + bounded llama completion, both
  hooked through `planTurn`), each with regression tests.
- App prettier debt cleared: `prettier --check .` passes tree-wide.
- W1 done (8-post blog + changelog, static, no new deps); W2 done
  (in-app Send feedback was already shipped, backlog corrected); W3
  partial (validated form + confirmation via mailto-compose, zero
  tracking; server-side signup tracking still needs a form provider).
- Still open: the privacy-policy domain itself (product decision —
  `PRIVACY_POLICY_URL`/`CONTACT_EMAIL` placeholders; UI hides those rows
  until set) and W3's server-side tracking half.
- Memory-probe eval added (`mem-` cases: fact, pinned, summary, graph
  recall against the real model). First run caught a real bug:
  `rollSummary` evicted oldest-first with a mid-word cut, so the summary
  forgot conversation starts — fixed to oldest-kept with word-boundary
  truncation, covered by unit tests. Suite now 17 cases, 96.0%.

