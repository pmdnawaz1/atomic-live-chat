# Gaps — what was asked vs. what's actually built

A running honest ledger against every ask in this conversation, not just the
happy-path summary. Status key: ✅ Done · 🟡 Partial · ⬜ Not started ·
❓ Open question (never resolved either way).

> **Note on Academic & Production SOTA Comparison:** For a detailed architectural gap analysis comparing our codebase against ChatGPT, Claude, Apple Intelligence, and peer-reviewed arXiv research (MemGPT, MobileLLM, LLM in a Flash, Prompt Cache, LightRAG/HippoRAG), see [docs/sota-gap-analysis.md](sota-gap-analysis.md).

---

## 1. The original ask: RN app like Atomic Chat + in-app browser + small on-device LLMs

| Ask | Status | Gap |
|---|---|---|
| React Native, latest, Android + iOS | ✅ | Expo SDK 57 / RN 0.86 / TS. Never actually built/run on either OS — no simulator in this environment. |
| In-app browser, live search instead of stale pretrained data | 🟡 | Browser tab exists (WebView + address bar) but is a **single tab**, not the "tab-based mini-browser" the plan itself specified. Grounding happens silently/automatically inside a chat turn — there's no user-facing "here are the search results, pick one" screen; project-plan.md §3 explicitly promised that and it isn't there. |
| Curated small on-device LLM list, fetch → approve → wire up | ✅ | Trio approved and wired: LFM2.5 1.2B, Gemma 4 e2b, Phi-4-mini. The other candidates from the original brainstorm (SmolLM2, Gemma 3 1B, Qwen3, Llama 3.2) were deliberately cut for scope, not a gap — but worth knowing they're not selectable if you want more range later. |
| No server burden except user data | ✅ | Search calls go device→provider directly; no backend of ours exists at all yet (accounts/sync is still an open question, §8 below). |
| `llama.rn` fallback for GGUF models outside the catalog | ⬜ | Documented in project-plan.md's architecture diagram and tech stack table. **Never implemented.** Only the ExecuTorch path exists — if a user wants an arbitrary GGUF model, there's currently no way to load one. |
| Commit plan to `main`, branch to work | ✅ | Done exactly as asked. |

---

## 2. "aisdkagents.com" / "use those templates"

| Ask | Status | Gap |
|---|---|---|
| Use the components from that site directly | ⬜ | **Structurally impossible as asked** — that registry is React web + Tailwind + shadcn CLI (Vercel AI Elements), not portable into React Native. Flagged clearly at the time rather than silently ignored. |
| Match the *pattern* (Conversation/Message/PromptInput/Response) natively | ✅ | Rebuilt natively with Reanimated: animated message entry, streaming cursor, animated send button, markdown rendering. |
| Canvas/Artifact-style side panel (the other thing that ecosystem is known for) | ✅ | CanvasSheet.tsx built with Code vs Preview tabs and interactive WebView snippet rendering for HTML/SVG. |

---

## 3. "Full interactive UI/UX, feel like Claude/ChatGPT"

| Ask | Status | Gap |
|---|---|---|
| Chat history / sidebar | ✅ | Drawer with search, swipe-to-delete, new chat. |
| Suggested prompts | ✅ | Per-persona, tap-to-send. |
| Message actions (copy/edit/regenerate) | ✅ | Long-press action sheet; edit and regenerate now properly **branch** (see §4). |
| Stop-generating | ✅ | Wired to the session's `stop()`. |
| Markdown + code blocks | ✅ | Rendered with copyable, language-labeled code blocks. |
| Haptics | ✅ | On sends, selections, message actions. |
| Dark mode | ✅ | Full theming across every screen, not just chat. |
| Multi-tab browser | ✅ | Tab manager + instant "Send Tab to Chat Context" action across top bar and tab list sheets. |
| Attachments (image/file upload) | ⬜ | No attach button anywhere — and honestly, none of the 3 catalog models are vision-capable, so this would need a model-catalog change first, not just UI. |
| Voice input | ⬜ | Never attempted — would pull in another native module; flagged in phase2-plan.md as add-later, not started. |
| Onboarding / first-run flow | ⬜ | None. First launch drops straight into an empty chat with no explanation of what's happening (e.g. the first model download) beyond the in-chat progress banner. |
| Dynamic Type / font-scaling support | ⬜ | Accessibility *labels* were added (P0 batch), but Dynamic Type (respecting the user's OS text-size setting) was not — listed as a to-do in phase2-plan.md §9, still open. |

---

## 4. "Actual features" — background tasks, notifications, editor, exporter, branching, context management, mttp/REST, performance, state, UI/UX

This was the big one. Going category by category, matching phase2-plan.md's
own structure:

### Branching / edit-creates-threads ("split context if edited")
**✅ Done** — this is the one full feature from this ask that's actually
built: `ChatThread` is a tree (`nodes`/`rootIds`/`activeLeafId`), editing or
regenerating creates a sibling instead of overwriting, `‹1/2›` version-nav
lets you flip between them. Existing (pre-tree) threads migrate
automatically. **Caveat:** zero real-device verification — this is the
newest, most structurally involved code in the app and the first thing
worth stress-testing on an actual phone.

### Context management
**🟡 Partial.** Built: real token counting via the model's own tokenizer,
shown as an advisory meter in the header. **Not built:**
- No "Compact conversation" action (the rolling-summarization approach
  phase2-plan.md §2 specified as the preferred strategy).
- No automatic trimming when a conversation actually exceeds the budget —
  the meter is purely informational right now; nothing stops a long chat
  from silently overflowing the model's real context window mid-generation.
- No pinned/persistent "memory" notes independent of a single thread.
- RAG injection budget is a fixed 1500-character-per-page cap
  (`search/grounding.ts`), not adaptive to how much context room is
  actually left in the conversation, as §2 called for.
- `practicalContextTokens` (4096 for all three models) is a **placeholder
  guess**, not a verified number — real mobile KV-cache limits per
  model/platform are still unknown until this runs on a device.

### Markdown viewer
**✅ Done** — inline rendering, code blocks, copy. Tables are supported by
the underlying library but not specifically styled/tested. No dedicated
full-screen "reader mode" for a single long message (mentioned in
phase2-plan.md §3 as a nice-to-have).

### Editor
**⬜ Not started.** The composer is still a bare `TextInput`. None of:
slash commands, paste-long-text-as-attachment-chip, per-thread draft
persistence across app restarts or thread switches.

### Exporter
**⬜ Not started.** No export action anywhere — not on a message, not on a
thread. No `expo-print`/`expo-sharing` integration exists yet. Verified: no
export-related package is even installed.

### Background tasks
**⬜ Not started.** `@kesha-antonov/react-native-background-downloader` is
present only as a transitive peer dependency of `react-native-executorch` —
it is **not wired up** for an explicit resumable-background-download flow.
No `expo-task-manager`/`expo-background-task` usage anywhere. The realistic
scope limits discussed in phase2-plan.md §5 (iOS's ~30s grace window,
Android foreground-service requirement) were documented but nothing was
built against them.

### Notifications
**⬜ Not started.** `expo-notifications` isn't installed. No "response
ready," "download complete," or opt-in check-in nudges exist.

### "mttp within app for fast responses, REST for server calls"
**❓ Answered as an architecture question, not a code deliverable.**
Clarified in phase2-plan.md §0: on-device inference/storage is already
direct in-process calls (nothing to build — there's no HTTP layer to add
for speed, that would only make it slower), and the only two things that
leave the device (search providers, model downloads) are already plain
HTTPS. The one open item this implies — a future accounts/sync server
using REST/tRPC — doesn't exist yet because **no server exists at all**,
which is itself still an unresolved open question from project-plan.md §8, not a
gap in execution.

### Performance
**🟡 Partial.** Done: streaming batched to ~15 updates/sec instead of
per-token, `MessageBubble` memoized against a content comparator. **Not
done:**
- The message list is still Reanimated's `Animated.FlatList`, not
  `@shopify/flash-list` as phase2-plan.md §7 recommended — not installed.
- The Browser tab's `WebView` is not lazy-mounted; it likely initializes
  the moment the app loads the tab navigator, not on first visit.
- No `InteractionManager`-based deferral anywhere.

### State management
**🟡 Partial.** Done: messages normalized into a tree (`nodes` map), which
was both the branching prerequisite and the performance fix — a content
update now touches one node, not a whole array. Also now done: **MMKV
encryption at rest** — `store/storage.ts` generates an AES-256 key via
`expo-crypto`, held in the OS keychain/keystore via `expo-secure-store`
(not alongside the encrypted data itself), with the plugin registered in
`app.json` so Android excludes it from auto-backup. Closes the privacy gap
phase2-plan.md §8 flagged for the Health/Psychological Support personas.
**Still not done:**
- No separate "memory" store for pinned facts (depends on the context-
  management work above anyway).
- Ephemeral UI state (`sending`, `streamingMessageId`, etc.) is correctly
  kept out of the persisted store already — this part was fine from the
  start, not a gap.

### UI/UX additions from this ask
**⬜ Not started**, beyond what the P0 batch covered incidentally:
- No quick persona/model switcher from the chat header — still requires
  leaving to the Settings/Models tabs mid-conversation.
- No skeleton/shimmer state for the brief reprocessing pause after an
  edit/regenerate remount — currently just shows the ordinary
  downloading/loading banner, which may look like a fresh model load
  rather than "resuming your conversation."
- No "jump to latest" floating button for when a user scrolls up during an
  active stream (auto-scroll-to-bottom exists, but there's no manual
  override control).

---

## 5. Cross-cutting gaps that don't map to one specific ask

- **Nothing has run on a real device or simulator.** This is the single
  largest gap over everything above. Every feature in this app —
  including the branching data model, the LLM wiring, and every UI
  interaction — is type-checked and logically reasoned through, never
  executed. This environment can install dependencies but has no iOS/
  Android runtime.
- **No tests** — no unit tests, no integration tests, no E2E setup of any
  kind exist in the repo.
- **No lint/format tooling** — no ESLint config, no Prettier config. The
  `create-expo-app` template didn't include one and none was added since.
- **No CI** — no GitHub Actions workflow runs typecheck/lint/tests on push.
- **Model manager is picker-only.** You can select a model; there's no
  storage/free-space UI and no explicit "delete this model to free space"
  action, both called out as still-missing in project-plan.md §6 from the very
  first pass and never revisited.
- **DuckDuckGo search is HTML-scraping**, acknowledged from the start as
  fragile (no official API) — this has never been validated against real
  rate-limiting or a markup change, because it's never actually been run.
- **App Store checklist items are almost entirely pre-submission,
  intentionally deferred** (privacy policy URL, Data Safety/App Privacy
  declarations, TestFlight, Google's closed-testing track, demo
  credentials) — not "gaps" in the sense of forgotten work, just correctly
  not-yet-relevant until there's a real build to submit. Listed here only
  so they don't get mistaken for done.

---

## 6. New findings — code re-audit (2026-09-22, verified by reading source)

These were not in the ledger above. All paths are under `app/src/`.

- **Freshness heuristic over-fires on substrings** (`search/grounding.ts`).
  `needsLiveGrounding()` uses plain `q.includes('now')`, which also matches
  "know", "snow", "nowhere" — and `'202'` matches any text containing those
  digits. Result: unrelated queries silently pay for a web search (latency +
  context-window cost). Fix: match on word boundaries, not substrings.
- **Settings changes don't affect the current thread** (`chat/ChatScreen.tsx`,
  `store/chatStore.ts`). Persona/model are snapshotted at `createThread()`
  time; switching them in Settings only applies to threads created afterwards,
  with no UI hint. There is still no per-thread switcher.
- **Regenerate skips grounding** (`chat/AssistantSession.tsx`,
  `handleRegenerate` → `streamInto` directly). A grounded answer that is
  regenerated is answered from memory only, with no indication grounding was
  dropped.
- **Grounding failures become the whole reply** (`chat/AssistantSession.tsx`
  `runNewTurn`). If search throws — e.g. Brave/Tavily selected with no API key
  set — the turn is saved as an `assistant` node reading "Something went
  wrong: …". No fallback to an ungrounded answer or to DuckDuckGo, and the
  error text persists in history like a real reply.
- **Citations don't survive a reseed** (`chat/AssistantSession.tsx`
  `seedFromPath`, `chat/ChatConversation.tsx`). Only `role`/`content` are
  carried into a rebuilt session, so branch switches lose citation metadata.
- **Encryption-key sync calls — resolved against SDK 57 docs.**
  `SecureStore.getItem`/`setItem` and `Crypto.getRandomBytes` (the sync
  variants used in `store/storage.ts`) are documented current API in Expo SDK
  57 (alongside the `*Async` forms), so no launch crash is expected from
  them. First-device run still confirms it in practice (see backlog #1).
- **No offline detection** (`package.json`). No `netinfo`/`expo-network`
  dependency, so the project-plan.md v1 promise ("browser/search gray out without
  connectivity") can't be implemented — currently nothing detects offline at
  all.
- **Tab-bar icons have no accessibility labels**
  (`navigation/RootNavigator.tsx`). The P0 a11y pass covered chat controls,
  but the tab icons are bare emoji `Text` with no label for
  VoiceOver/TalkBack.
- **Dead catalog types** (`types/index.ts`). `ModelCatalogEntry` and
  `DownloadedModel` describe the old `models.json` design and are unused since
  the ExecuTorch switch — remove or delete to avoid confusion.
- **Models screen shows no download/storage state**
  (`models/ModelsScreen.tsx`). No per-model downloaded indicator, no size on
  disk, no delete action; and switching the active model doesn't retarget the
  current thread (§2 above).
- **Thread titles are a raw 40-char slice** (`store/chatStore.ts`
  `addMessage`). Can cut mid-word/mid-emoji and never updates after edits.
- **DuckDuckGo pairing is index-based** (`search/duckduckgo.ts`). Titles and
  snippets are scraped by two independent regexes and zipped by position, and
  the snippet pattern expects an `</a>` closer — one markup tweak misaligns
  every result's snippet. Already flagged as fragile; this is the specific
  mechanism.
- **Correction:** `expo-file-system` IS installed (`package.json`), so the
  export gap is only the missing `expo-print`/`expo-sharing` wiring + UI, not
  missing file-system access entirely.
- **Repo hygiene, partially fixed on `audit/p0-gap-fixes`:** `typecheck`/
  `lint`/`format` scripts, ESLint (expo flat config) + Prettier, and a CI
  workflow (`.github/workflows/ci.yml`) were added — none of it could be
  executed here (`node`/`npx` don't exist in this environment), so the first
  green CI run is still pending. Still fully open: **no tests** of any kind.

## Where the real risk is concentrated

If you only fix one category before the first real device run, make it the
**branching/edit/regenerate mechanics** (§4) — it's the newest, most
interconnected code, touches the data model, the LLM session lifecycle, and
the UI all at once, and nothing about it has been exercised outside a
type-checker yet.

---

## 7. Re-audit 2026-10-20 — consolidation pass

All 17 project markdown files were read and verified against `app/src`
(109 files), `server/src`, and `website/src`. Sections 1–6 above are kept
as history; where they went stale, the current state is:

- §1 single-tab browser / no results picker → both shipped (multi-tab
  `BrowserScreen`, `SearchResultsSheet`). `llama.rn` fallback shipped
  (guarded adapter + GGUF registration).
- §3 attachments (text-only), onboarding, Dynamic Type no-op → shipped.
  Voice input still absent (no STT engine in scope).
- §4 editor, exporter, notifications → shipped. Background downloads:
  UI + foreground downloading shipped, but explicit
  `react-native-background-downloader` wiring never landed (installed,
  never imported) — backlog #14 is Partial, not Done. Performance:
  FlashList + memoization + throttling + InteractionManager write-back
  shipped.
- §5 "no tests / lint / CI" → stale: 22 jest suites (~200 tests),
  ESLint + Prettier, CI jobs for app + server. "Never run on device"
  still true. "Model manager is picker-only" → stale (storage meter,
  delete, GGUF registration shipped).
- §6 fixes → all verified in code except the tab-bar items, which are
  moot: the shell is now a native stack + sidebar with no tab bar.

Full evidence, plus code the docs missed (backup, trace viewer, eval
harness, Bing fallback) and open decisions (license, domain), is in
[audits/2026-10-20-consolidation.md](audits/2026-10-20-consolidation.md). Start at
[README.md](README.md) for the consolidated index.

---

## 8. Re-audit 2026-11-04 — alignment pass

Sections 1–7 kept as history. Verified every material doc claim against
`app/src` (160 files), `server/src` (15 files), `website/src` (32 files)
on branch `fix/logical-flow-review`:

- The 2026-10-20 logical-flow review (36 P0 · ~100 P1 · 14 P2) is largely
  fixed in code — Canvas whitelist, grounding toggle, SecureStore keys,
  storage resilience, sync correctness (meta reset, 64-bit note ids,
  edit-time stamps, applied-flag reconcile, tombstone handling), search
  ranking and guards, engine hardening, theme/onboarding/share UI, graph
  recall, website copy/manifest/blog, CI website job (see
  [audits/2026-11-04-alignment.md](audits/2026-11-04-alignment.md) §A for
  the file-by-file evidence). Neither the backlog nor this ledger tracked
  the fix pass; this section plus that audit close the loop.
- Counts corrected everywhere: 51 jest suites / ~485 tests (was "22 / ~200"),
  160 app files (was 109), eval 92.8% / 89.0% hard at 2026-10-27 (was
  92.2% / 89.6%).
- Still open and correctly tracked: first device run, KV-cache calibration,
  background behavior, two-device sync (#1/#3/#25/B4); background downloads
  partial (#14); EmbeddingGemma, Phase-5 jobs, voice blocked, targetSdk,
  domain/email, license (decisions/pre-submission).
- Newly filed from this pass: AAB packaging gap (checklist wants AAB, build
  doc covers APK only), GGUF cache→persistent migration confirmation,
  Play-listing title vs app-name confirmation — see backlog.
- New entry point: [architecture.md](architecture.md) (intent, architecture,
  codebase inventory, gaps, verification).

---

## 9. Every-line pass 2026-11-04 (same day)

All 160 `app/src` files, 15 `server/src` files + 4 test suites + 2
migrations, and 32 `website/src` files + 2 test suites were read fully (10
scoped verifiers + synthesis; see
[audits/2026-11-04-alignment.md](audits/2026-11-04-alignment.md) §G).
Found 3 P0 (privacy-doc staleness incl. a stale `storage.ts` comment,
vestigial `users.deleted_at` vs the no-soft-delete contract, apiKeys-guard
regex gap), 23 P1 (16 stale doc lines fixed in place; 7 code bugs filed as
backlog F4–F8, F11), and 6 P2 nits (4 fixed, 2 filed with F8). B11 (GGUF
migration) confirmed running and closed; backlog F1 marked done. The
settings/backup/export/attachments/logging scope came back clean.

---

## 10. Attachments + search/stop/chat batch (2026-11-11)

Shipped, all JS-gated green (54 suites / 526 tests, typecheck, lint 0 errors,
prettier) plus a debug APK built and installed on-device:

- PDF/image attachments: picker kinds + AttachSheet, on-device text
  extraction (PdfRenderer page render + ML Kit OCR, images direct OCR),
  files persisted to app storage, bubble thumbnails, tap-to-view file
  viewer (image fullscreen, PDF pager), extracted text in Sources/reader.
  New: `attachments/extract.ts`, `ocr.ts`, `files.ts`,
  `chat/AttachSheet.tsx`, `AttachmentViewerSheet.tsx`,
  `modules/pdf-render/` (local Expo module), `@react-native-ml-kit/text-recognition`
  dep. Verified on device: real PDF OCR (3757 chars) attached and sent.
- Intent-gated grounding: `shouldGroundTurn(armed, intent, forced)` —
  armed toggle + `web_search` intent (or globe-force override) required;
  ungrounded turns regain the semantic-cache fast path. Fixes
  search-on-every-message slowness at the root.
- Instant stop: per-turn AbortController through provider search + page
  fetches (`isAbortError` distinguishes user stops from failures; stops
  exit silently, no error banner, regen husks cleaned).
- Attach spinner, attachment label/kind/block on sent messages + export,
  single streaming dot (bubble dot gated on first token).
- READMEs: real debug/release APK instructions, README build notes from the
  verified device runs.

Gaps found by this batch (filed as backlog F12-F18): prefill tensor
overflow on dense prompts (device log 2026-11-11, fix proposed not
approved), attachment reseed fidelity, thread-delete file GC, iOS PDF gap,
determinate prepare progress (researched only), open device validation
items, ML Kit bundled-model weight.
