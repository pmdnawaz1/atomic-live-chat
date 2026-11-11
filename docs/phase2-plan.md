# Phase 2 Plan — full feature set, architecture reconsidered

> **Status (2026-11-04):** P0 batch done (§10), encryption done (§8),
> and most P1/P2 items shipped per [`backlog.md`](backlog.md) (#8–#29,
> except #14 partial, #25 device-only, voice blocked). This doc reads
> future-tense as the original plan; present state is in
> [`architecture.md`](architecture.md).

This supersedes the "polish pass" milestone in `project-plan.md` §6 with a complete
list of what a real ChatGPT/Claude-grade app needs, organized so we can
sequence it deliberately instead of bolting features on ad hoc. Everything
here stays **on-device** per the locked decision in `project-plan.md` §7 — no
backend of ours in the loop for chat content, ever.

---

## 0. Architecture question first: "fast in-app" vs "REST for server calls"

Answering this directly because it decides how everything below is wired:

**There is no HTTP inside the app for on-device operations.** Model
inference (ExecuTorch, via JSI/native bindings), local search-result
parsing, and local storage (MMKV) are all direct in-process function calls —
that's already the fastest possible path, and there's no protocol choice to
make there (no gRPC/mTLS/etc. needed; it's not networked at all).

Two things *do* leave the device today, both plain HTTPS, both already
built this way:
1. **Search providers** (DuckDuckGo/Brave/Tavily) — device → provider
   directly, REST-ish JSON/HTML over HTTPS.
2. **Model weight downloads** — device → Hugging Face, plain HTTPS.

The only *future* server-side thing on the roadmap is the accounts/sync
service from `project-plan.md` §8 (still an open question — do we even need it for
v1). If/when it exists: recommend plain **REST** (or **tRPC** if the server
ends up TypeScript too, for end-to-end type safety) — not gRPC. gRPC buys
you binary-protocol speed and streaming, but the only payloads this server
would ever carry are account/settings-sync objects (tiny, infrequent);
REST's simplicity and universal tooling win outright at that scale. Chat
content and search traffic never touch this server regardless.

If "mttp" meant something more specific (gRPC? mTLS client certs for the
future sync server? something else?), say so and I'll fold it in — this is
my best-fit read of "fast path in-app, REST for the server."

---

## 1. Message/thread model — branching, not overwriting

**Problem with what's built today:** editing a message or regenerating a
reply *truncates* the thread — the original branch is gone. ChatGPT/Claude
keep both and let you flip between them with a `‹ 2/3 ›` control. That's
"split context if edited," and it requires changing the data model, not
just the UI:

- Replace the flat `messages: ChatMessage[]` array with a **tree**:
  `nodes: Record<messageId, MessageNode>` where each node has `parentId`
  and `childIds`. A "thread" becomes a `nodes` map + an `activeLeafId`
  pointer (the path from root to that leaf is what's currently displayed).
- **Edit** a user message → create a new sibling node under the same
  parent (not a mutation), rebuild context from root→new-node, switch
  `activeLeafId` to it. The old branch still exists and is reachable.
- **Regenerate** an assistant message → same thing, new sibling under the
  same parent user message.
- **Version nav UI**: a small `‹ 1/2 ›` under any node that has siblings,
  tapping cycles `activeLeafId` through them.
- This subsumes the "remount session with truncated seed" mechanism
  already built for edit/regenerate — same idea, just seeded from
  root→active-leaf instead of a truncated array.
- Migration: existing flat-array threads become single-branch trees
  (each node has exactly one child) — no data loss on upgrade.

**Priority: P0.** Everything else about editing/regenerating builds on this;
worth doing before more UI piles onto the current (lossy) model.

---

## 2. Context window management

Small on-device models have small context windows (often 4k–8k tokens) —
this needs to be a visible, managed resource, not an invisible cliff.

- **Real token counting**: `react-native-executorch` exposes a
  `useTokenizer` hook — use the model's *actual* tokenizer instead of a
  char-count estimate, so the budget is accurate per model.
- **Context meter** in the thread settings sheet (e.g. "1.2k / 4k") with a warning
  color as it fills.
- **Trimming strategy when full**, in order of preference:
  1. Manual "Compact conversation" action — ask the model to summarize
     everything before a point into one system-style note, replacing those
     turns (classic rolling-summary approach).
  2. Automatic sliding window (drop oldest turns) as a dumb fallback if the
     user never compacts and hits the wall mid-generation.
- **Pinned notes**: small user-authored facts/preferences that survive
  trimming and always ride in the system prompt (a lightweight on-device
  "memory," separate from any one thread).
- **RAG budget**: cap how many characters of search-result context get
  injected (already lightly done via `fetchPageText(url, 1500)` — make the
  cap adapt to the active model's remaining context instead of a fixed
  number).

**Priority: P0** — without this, longer conversations or heavy grounding
will silently overflow small models' context and degrade output quality
with no visible explanation to the user.

---

## 3. Markdown: viewer, editor, and a real "document" surface

- **Viewer** (have this) — inline rendering, code blocks with copy. Add:
  table support (library already supports it, just needs enabling/styling),
  a full-screen "Reader" mode for a single long message (done — `chat/ReaderSheet.tsx`, see backlog F4).
- **Editor** — the composer today is a bare `TextInput`. Add:
  - Slash commands (`/grammar`, `/summarize`, `/tldr`, `/explain`) that swap in a
    per-persona prompt template.
  - Paste-long-text auto-collapses into an attachment-style chip instead of
    flooding the bubble.
  - Per-thread draft persistence (so switching threads/tabs doesn't lose an
    unsent message).
- **Canvas/Artifact-style side panel** (stretch, P2) — for a generated
  document or code file that the user is iterating on, show it in a
  dedicated editable pane instead of inline in the chat, the way
  ChatGPT Canvas / Claude Artifacts work. Meaningful scope on its own;
  don't bundle into the P0/P1 pass.

**Priority: P1** for viewer/editor polish, **P2** for the canvas panel.

---

## 4. Export

- **Export a thread**: Markdown (`.md`) or plain text via
  `expo-file-system` + the native share sheet (`expo-sharing`); PDF via
  `expo-print` (renders HTML → PDF) for a shareable/printable version.
- **Export a single message or code block** to a file, same share-sheet
  path.
- Wire into the existing message action sheet (`Export` action) and thread
  history rows (`Export chat`).

**Priority: P1.**

---

## 5. Background tasks — realistic scope

Being direct about what's actually possible on-device, since both OSes
restrict this hard:

- **Background model downloads**: `@kesha-antonov/react-native-background-downloader`
  is already a dependency (pulled in by `react-native-executorch`) but not
  used explicitly for resumable, app-backgrounded downloads with progress —
  wire it up properly so a large model finishes downloading even if the
  user leaves the app, and fire a local notification on completion.
- **Finish an in-flight generation after backgrounding**: iOS gives roughly
  30 seconds of background execution grace (`UIBackgroundTask` via
  `expo-task-manager`) — enough to let a short generation finish, not a
  guarantee for a long one. Android is more lenient with a foreground
  service (a persistent "Generating…" notification while it runs), which is
  the honest way to support this reliably on Android.
- **True indefinite background inference is not realistic on either OS**
  without a foreground service (Android) or is flatly not possible on iOS
  beyond that grace window — set expectations accordingly rather than
  promising something the OS won't allow.
- **Scheduled background checks** (`expo-background-task`) for optional
  things like "a newer/better model is available for your device."

**Priority: P1** for the download piece (clear win, low risk), **P2** for
finish-generation-in-background (real OS constraints, more fragile).

---

## 6. Notifications — local only, no server needed

Everything here is a **local** notification (`expo-notifications` scheduled
or fired on-device) — none of this requires push infrastructure, APNs/FCM
registration, or a server, because nothing is server-initiated:

- "Your response is ready" — fires if generation finishes while the app is
  backgrounded.
- "Model download complete."
- Optional, opt-in: a daily/weekly check-in nudge for the Psychological
  Support persona, or a "grammar tip of the day" for the Grammar persona —
  user-configurable in Settings, off by default (descoped — see backlog F5).

**True remote push** (server tells the app something) would require the
accounts/sync server from `project-plan.md` §8 and is out of scope until that
question is resolved — flagging the dependency, not building toward it yet.

**Priority: P1.**

---

## 7. Performance

- **Switch the message list to `@shopify/flash-list`** — drop-in `FlatList`
  replacement with dramatically better cell recycling; chat lists are
  exactly its target use case.
- **Memoize `MessageBubble`** (`React.memo` + stable `onLongPress` via
  `useCallback`) so a token update to the streaming message doesn't
  re-render every bubble in the list.
- **Throttle streaming updates**: batch tokens into state every ~50–80ms
  instead of on every single token — cuts re-render count substantially on
  longer responses with no perceptible loss of "liveness."
- **Normalize the chat store** (see §8) so a content update touches one
  entry, not the whole array.
- **Lazy-mount the Browser tab's `WebView`** — don't pay its init cost until
  the user actually opens that tab.

**Priority: P0** for memoization + throttling (cheap, high-impact, and
directly caused by how streaming updates the store today); **P1** for
FlashList and the rest.

---

## 8. State management reconsidered

- **Normalize messages**: `nodes: Record<id, MessageNode>` (see §1) instead
  of an array — this is the same change branching requires, and it also
  fixes the performance issue in §7 (updating one node ≠ rebuilding the
  whole array/thread object).
- **Separate ephemeral from persisted state**: `sending`,
  `streamingMessageId`, `waitingForFirstToken` etc. shouldn't round-trip
  through MMKV on every change — keep them in plain component state (as
  today) and make sure the persisted slice is only the actual thread/
  settings data.
- ~~**Encrypt sensitive local data at rest**~~ — **Done.** MMKV's
  `encryptionKey`/`encryptionType: 'AES-256'`, key generated with
  `expo-crypto` and held in the OS keychain/keystore via
  `expo-secure-store` (not alongside the encrypted data), plugin registered
  in `app.json` with Android auto-backup exclusion. See `store/storage.ts`.
- **Separate "memory" store** for pinned user facts (see §2), independent
  of any one thread's lifecycle. **Done** (`store/memoryStore.ts` + sync).

**Priority: P0** for normalization (blocks §1 and §7 anyway) — **done**.
Encryption was P1 and is now also done, ahead of the rest of that batch.

---

## 9. UI/UX additions

- Version nav control (`‹1/2›`) — from §1.
- Context meter — from §2.
- "Jump to latest" floating button when the user scrolls up mid-stream
  (auto-scroll already exists; this is the manual override for when they
  scroll away from it on purpose).
- Quick persona/model switcher directly from the chat header (a sheet, so
  you're not forced into the Settings tab mid-conversation).
- Skeleton/shimmer state for the brief reprocessing pause after an edit/
  regenerate remount, instead of a blank flash.
- Accessibility pass: `accessibilityLabel` on every icon-only button (☰, ✎,
  🌐, send/stop — currently emoji with no label), Dynamic Type support.

**Priority: P1**, except the accessibility labels, which are a P0-cheap fix
(minutes of work, currently a real gap for VoiceOver/TalkBack users).

---

## 10. Sequencing

Recommended order, each step buildable/testable independently:

1. ~~**P0 batch**~~ — **Done.**
   - Branching data model (`ChatThread.nodes`/`rootIds`/`activeLeafId` tree,
     `src/store/messageTree.ts`, a v1→v2 migration for existing flat-array
     threads).
   - Edit/regenerate rebuilt on the tree: `ChatConversation` (owns the
     remount/"does the session need reseeding" decision) +
     `AssistantSession` (the actual chat UI, remounted per "epoch" only on a
     real branch jump — normal back-and-forth reuses one live session).
   - Version nav (`‹1/2›`) on any message with siblings, in `MessageBubble`.
   - `ContextMeter` — real token counts via `useTokenizer`, shown in the
     thread settings sheet (advisory budget, not an enforced cutoff — see the note on
     `practicalContextTokens` in `models/catalog.ts`).
   - Streaming throttle (batch token flushes to ~15/sec instead of per-token)
     + `MessageBubble` memoized with a content-based comparator, so a
     streaming reply no longer re-renders/re-parses every bubble in the list.
   - Accessibility labels on every icon-only control (☰, ✎, 🌐, send/stop,
     version-nav arrows, code-block copy).
2. **P1 batch** (next): export, local notifications, background downloads,
   markdown editor niceties, FlashList swap, MMKV encryption for sensitive
   personas, quick persona/model switcher.
3. **P2 / stretch**: canvas/artifact panel, background-finish-generation,
   scheduled model-update checks.

**Known gap from the P0 pass:** `practicalContextTokens` (4096 for all three
catalog models) is a placeholder conservative estimate, not a verified
number — it needs correcting against real on-device KV-cache limits once
this runs on an actual phone. The edit/regenerate/version-nav remount
mechanics are logically sound but, like the rest of the LLM wiring, still
execution-unverified (no simulator in this environment) — first real device
run should specifically exercise: editing a message, regenerating a reply,
and flipping between versions, since those are the newest and most
structurally involved code paths.
