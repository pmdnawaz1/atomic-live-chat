# Personal Smart AI — Project Plan

A mobile chat app (Android + iOS) in the spirit of [Atomic Chat](https://atomic.chat) —
local, private, offline-capable inference — plus two things Atomic Chat doesn't
focus on:

1. **A built-in browser / live web search** so answers are grounded in what's
   on the internet *right now*, not just what the model memorized during
   training.
2. **A curated catalog of small, phone-installable open LLMs**, tuned for
   everyday assistant use — health, personal/psychological support,
   philosophical discussion, English grammar/writing help, general Q&A.

The core idea: pretrained knowledge goes stale the day training ends. This
app treats the on-device LLM as a **reasoning/writing engine**, and the
in-app browser as the **fact source** — so answers stay current without
needing a bigger model or a server.

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                      React Native App                    │
│  (TypeScript, RN 0.81+, New Architecture, Expo dev-client)│
├───────────────┬───────────────────────┬──────────────────┤
│   Chat UI      │   In-App Browser       │  Model Manager   │
│  (threads,     │  (WebView tab stack,   │ (download, verify│
│  streaming,    │  search overlay,       │  switch, delete  │
│  personas)     │  reader-mode extract)  │  local models)   │
├───────────────┴───────────────────────┴──────────────────┤
│                  Orchestration Layer (JS/TS)              │
│  - Freshness heuristic: "does this need live web data?"    │
│  - Search provider abstraction (DuckDuckGo / Brave/Tavily) │
│  - Page fetch + readability extraction + chunking          │
│  - Prompt assembly (persona + retrieved context + history) │
├─────────────────────────────────────────────────────────┤
│                 On-Device Inference Layer                 │
│  Primary:  react-native-executorch (Meta ExecuTorch)      │
│            → Core ML/MLX (iOS), XNNPACK/Vulkan (Android)  │
│  Fallback: llama.rn (llama.cpp bindings) for GGUF models  │
│            not yet supported by ExecuTorch                │
└─────────────────────────────────────────────────────────┘
```

**Why this split:** ExecuTorch (via `react-native-executorch`) gives the best
developer experience and hardware acceleration (Core ML on iOS, XNNPACK/QNN
on Android) for the models we're targeting. `llama.rn` is kept as a fallback
so any GGUF model from Hugging Face can still be loaded if a user wants a
model outside the curated catalog.

**No search backend of ours in the loop.** Web search calls go straight from
the phone to the search provider — never through our own server. Default is
a keyless, on-device DuckDuckGo HTML lookup (no API key, no account, no
infra for us to run). Users can optionally add their own Brave Search or
Tavily API key in Settings for higher-quality/more-reliable results — that
call still goes device → provider directly, never through us. The only data
that ever touches our own backend is account/user data (registration, sync
settings) — never search traffic. When signed in, threads/settings/memory sync to the accounts server (see the backend plan).

**Models are never committed to git.** GGUF/.pte weights are hundreds of MB
to a few GB — wrong for a repo. Instead the app ships a `models.json`
**catalog** (name, size, license, HF repo, quant, checksum) and downloads the
actual weights on-demand into app storage, resumable, with delete/free-space
controls.

---

## 2. Tech Stack

| Concern | Choice | Why |
|---|---|---|
| Framework | React Native 0.81+ (New Architecture) | Latest, best perf, required by ExecuTorch RN bindings |
| Workflow | Expo (dev client / prebuild, **not** Expo Go) | Need custom native modules (ExecuTorch, llama.rn); Expo still gives us EAS builds, OTA JS updates, easy iOS/Android tooling |
| Language | TypeScript | Type safety across a fairly complex orchestration layer |
| Navigation | React Navigation | De facto standard, native-stack perf |
| State | Zustand | Small, no boilerplate, fine for chat/session/model state |
| Local inference | `react-native-executorch` | Primary engine; declarative `useLLM` hook, Core ML/XNNPACK/QNN backends |
| Local inference (fallback) | `llama.rn` (llama.cpp) | Broadest GGUF model compatibility |
| In-app browser | `react-native-webview` | Full custom tab UI instead of shelling out to Safari/Chrome |
| Content extraction | Pragmatic strip-tags extraction over direct device fetch (not a Readability port; no WebView) | Turn raw HTML into clean text for the model's context window |
| Local storage | MMKV (chat history/settings) + SQLite via op-sqlite (memory pipeline) + filesystem (model weights) | Fast KV store + queryable memory log + raw file storage for large binaries |
| Search providers | Client-side search, called directly from the phone — no backend of ours in the loop. Default: keyless DuckDuckGo HTML lookup done on-device (automatic Bing fallback when DuckDuckGo fails). Optional: user pastes their own Brave Search / Tavily API key in Settings for better quality/reliability | Zero server to run or pay for; we never proxy or see search traffic. When signed in, threads/settings/memory sync to our accounts server (see the backend plan); search traffic never touches it |

---

## 3. Feature Set (v1)

1. **Chat** — threads, streaming token-by-token generation, markdown rendering, persona/system-prompt presets (General, Health, Psychological Support, Philosophy, Grammar/Writing Coach, Study Buddy, Code Helper, Translator).
2. **In-app browser**
   - Tab-based mini-browser (WebView) reachable from chat.
   - "Search the web" action from any chat turn — runs a live search, shows results, lets the user open a page or hand it back to the model as grounding context.
   - Reader-mode extraction pipeline so fetched pages become clean, chunked text instead of raw HTML dumped into the prompt.
3. **Grounded answers (RAG-lite)** — orchestrator decides when a question likely needs fresh data (news, prices, current events, "latest version of X", etc.), fetches + extracts + summarizes with the local model, and cites sources.
4. **Model manager** — browse catalog, see size/RAM requirement/use-case tags, download with progress + checksum verification, switch active model per chat or per persona, delete to free space.
5. **Personas / use-case modes** — rather than one dedicated fine-tune per domain (health vs psychology vs grammar), use a strong general instruct model + curated system prompts and RAG behavior per mode. Simpler, and avoids juggling 6+ separate models on a phone.
6. **Offline mode** — chat works fully offline with whatever model is downloaded; the browser stays usable with an offline banner while search serves labeled stale cache or pauses.
7. **Privacy** — no account required for local-only chat; web search calls only go out when the user explicitly triggers a search or grounded answer.

---

## 4. Initial Model Catalog (approved)

All are open-weight, run at Q4_K_M/int4 quantization, and fit the
"install-on-phone" bar. One model per need, so the picker isn't overwhelming
on day one — more can be added to `models.json` later without any app update
(it's just a manifest, no code change needed to add a model).

| Model | Params | Maker | License | Role | Notes |
|---|---|---|---|---|---|
| **LFM2.5 1.2B** | 1.2B | Liquid AI | Open | Fast default | Runs at interactive speed on any 2024+ phone; used unless the user picks otherwise |
| **Gemma 4 (e2b)** | ~2B effective | Google | Gemma license | Balanced / writing & grammar | Recommended for the Grammar/Writing persona and general daily use. (Google's RN-ExecuTorch-ready export is "e2b", not a 4B text-only build — see implementation note below) |
| **Phi-4-mini** | 3.8B | Microsoft | MIT | Reasoning depth | Recommended for Philosophy / Psychological-support personas where depth matters more than speed |

All three are pulled straight from `react-native-executorch`'s own verified
model registry (`software-mansion/react-native-executorch-*` on Hugging
Face) via `models.llm.<NAME>.DEFAULT` — the library resolves the right
backend variant (XNNPACK/CoreML/MLX/Vulkan) per platform automatically, and
handles download/caching/checksum itself. No separate `models.json` manifest
was needed once we standardized on ExecuTorch as the primary engine.

Users can still load any other GGUF model manually via the `llama.rn`
fallback path if they want something outside this list.

---

## 5. Repo Structure

```
/app                      # RN app (Expo dev-client project)
  /src
    /account              # sign-in / registration UI (app fully usable signed out)
    /attachments          # text-file picker → context chips
    /backup               # full backup to a user-chosen folder, restore/merge
    /browser              # multi-tab in-app WebView browser, send-tab-to-chat
    /chat                 # chat UI, branching message tree, streaming, canvas, results sheet
    /export               # thread/message export to .md/.pdf
    /llm                  # ExecuTorch builtin + llama.rn GGUF fallback, sampling, sanitize
    /logging              # per-turn trace log
    /memory               # per-message pipeline: SQLite store, recall, graph, Memory screen
    /models               # curated model catalog + picker, storage meter, GGUF registration
    /navigation           # native-stack + sidebar shell, onboarding gate
    /network              # offline detection hook
    /notifications        # local notifications (download complete, response ready)
    /onboarding           # first-run explainer
    /personas             # system-prompt presets + composer slash commands
    /search               # DuckDuckGo (+Bing fallback)/Brave/Tavily, grounding, passages
    /settings             # persona/model/provider screen, memory notes, backup, account
    /store                # zustand stores (chat tree, settings, memory), MMKV-backed
    /sync                 # accounts/sync client (dirty queue, tokens, share/import)
    /theme /ui /types     # theming, shared primitives, shared TypeScript types
  /scripts/eval           # response eval harness (cases, fixtures, reports)
  /ios /android           # native projects (generated by `expo prebuild`, gitignored)
/server                   # accounts/sync backend (Fastify + Postgres; see server/README.md)
/website                  # marketing site + privacy policy (see website/README.md)
/docs                     # all project docs — start at docs/README.md (index)
```

---

## 6. Milestones

1. ~~**Scaffold**~~ — Expo TS app, TypeScript, navigation, base screens. **Done.**
2. ~~**Chat core**~~ — message store, streaming UI, `useBuiltinAssistant` hook wired to `react-native-executorch` with the 3-model catalog. **Done** (untested on a real device/simulator yet — see Status below).
3. **Model manager** — catalog/picker UI, download progress banner with pause/resume/cancel, storage/free-space UI, on-device badges, delete-to-free-space, custom GGUF registration. **Done** except true background-download resilience (ExecuTorch's foreground downloader only — see backlog #14).
4. ~~**In-app browser**~~ — multi-tab WebView + address bar + back/forward/reload + send-tab-to-chat. **Done.**
5. **Search + RAG** — DuckDuckGo (keyless) + Brave/Tavily (user key) providers, page-fetch + readability extraction, grounded-answer prompt assembly with citations. **Done**, needs real-device validation (DuckDuckGo HTML scraping is inherently fragile — see README).
6. ~~**Personas**~~ — general / health / psychological / philosophy / grammar / study / code / translator system prompts + settings switcher. **Done.**
7. ~~**Polish pass** (ChatGPT/Claude-grade UX)~~ — chat history drawer (search,
   long-press delete), suggested-prompt chips on empty chat, message actions
   (copy / edit & resend / regenerate / delete-from-here), stop-generating,
   markdown rendering with copyable code blocks, haptics throughout, full
   dark-mode theming across every screen. **Done**, see Status below for the
   one part that needed real engineering care (edit/regenerate).
9. **Native builds** — Android APKs (debug + signed release) build locally via `expo prebuild` + Gradle (see `docs/android-build.md`). Still pending: first install-and-run on a real device to exercise ExecuTorch inference end-to-end, and any iOS build.

10. **Memory pipeline (memory-pipeline.md phases 0–5)** — per-message pipeline
    (rewrite, classify, retrieve, budgeted context, stream, background
    write-back) on one SQLite file (op-sqlite + FTS5, vec0-or-fallback
    vectors), four caches, fact extraction, Memory screen, searching /
    reading / answering status, offline stale fallback. **Done** in
    `app/src/memory` (51 jest suites / ~485 tests app-wide, verified 2026-11-04); needs the
    same first-device run as everything above, plus low-end latency timing
    and the EmbeddingGemma upgrade (hashing embedder today). Phase-5
    "background jobs while charging" is still open (no background-task
    module — see backlog #25).

### Status (this pass)

The full source scaffold above is implemented and committed. What has **not**
been done yet: running the app on a real device/simulator, since this
environment can install dependencies but has no iOS/Android runtime. Treat
the RAG/grounding pipeline and the ExecuTorch wiring as code-reviewed but not
yet execution-verified — first real task after this is `npx expo prebuild`
+ `npx expo run:ios` / `run:android` on a machine that can run them, then
fixing whatever the first real run turns up.

**On "Edit & resend" / "Regenerate":** `react-native-executorch`'s chat
session is stateful (it keeps its own KV-cache-backed history internally) and
its `sendMessage()` API only appends new turns — there's no "rewrite history"
or "redo last turn" primitive. Editing or regenerating a message therefore
remounts the whole conversation component (via a changing React `key`) with
a freshly-seeded session built from the truncated history up to that point,
then (for regenerate) auto-resends the original user turn once the new
session is ready. This is logically sound but has real-world unknowns
(remount timing, re-prefill latency on-device) that only a real-device test
will surface — worth extra attention on first run.

---

## 7. Decisions Locked

- **Model catalog:** LFM2.5 1.2B (default), Gemma 4 e2b (writing/grammar), Phi-4-mini 3.8B (reasoning/philosophy/psychology). See §4.
- **Search:** no backend of ours in the loop at all. Default is a keyless, on-device DuckDuckGo HTML lookup; users may optionally add their own Brave/Tavily key in Settings. Our accounts server holds synced threads/settings/memory when signed in — never search traffic.

## 8. Open Questions

1. Any target minimum device spec (e.g. "iPhone 12+ / 4GB RAM Android+") to design around?
2. ~~Do we need user accounts/sync at all for v1?~~ **Resolved:** yes — own Node/TS REST server (email + password, sync + share, no API keys server-side). Implemented in `server/` + app auth/sync UI; see `docs/plans/2026-09-23-backend-accounts-sync-share.md` and `server/API_CONTRACT.md`. Needs a two-device sync run.
