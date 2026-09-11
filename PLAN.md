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
│  - Query planner: "does this need live web data?"         │
│  - Search provider abstraction (SearXNG / Brave / Tavily) │
│  - Page fetch + readability extraction + chunking          │
│  - Prompt assembly (persona + retrieved context + history) │
├─────────────────────────────────────────────────────────┤
│                 On-Device Inference Layer                 │
│  Primary:  react-native-executorch (Meta ExecuTorch)      │
│            → Core ML (iOS) / QNN / XNNPACK (Android)      │
│  Fallback: llama.rn (llama.cpp bindings) for GGUF models  │
│            not yet supported by ExecuTorch                │
└─────────────────────────────────────────────────────────┘
```

**Why this split:** ExecuTorch (via `react-native-executorch`) gives the best
developer experience and hardware acceleration (Core ML on iOS, XNNPACK/QNN
on Android) for the models we're targeting. `llama.rn` is kept as a fallback
so any GGUF model from Hugging Face can still be loaded if a user wants a
model outside the curated catalog.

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
| Content extraction | Mozilla Readability (ported, runs in a hidden WebView/JS context) | Turn raw HTML into clean text for the model's context window |
| Local storage | MMKV (chat history/settings) + filesystem (model weights) | Fast KV store + raw file storage for large binaries |
| Search providers | SearXNG (default, free/self-hostable), Brave Search API & Tavily (optional, user-supplied key) | No official free DuckDuckGo API exists; SearXNG needs no key and has no query cap when self-hosted |

---

## 3. Feature Set (v1)

1. **Chat** — threads, streaming token-by-token generation, markdown rendering, persona/system-prompt presets (General, Health, Psychological Support, Philosophy, Grammar/Writing Coach).
2. **In-app browser**
   - Tab-based mini-browser (WebView) reachable from chat.
   - "Search the web" action from any chat turn — runs a live search, shows results, lets the user open a page or hand it back to the model as grounding context.
   - Reader-mode extraction pipeline so fetched pages become clean, chunked text instead of raw HTML dumped into the prompt.
3. **Grounded answers (RAG-lite)** — orchestrator decides when a question likely needs fresh data (news, prices, current events, "latest version of X", etc.), fetches + extracts + summarizes with the local model, and cites sources.
4. **Model manager** — browse catalog, see size/RAM requirement/use-case tags, download with progress + checksum verification, switch active model per chat or per persona, delete to free space.
5. **Personas / use-case modes** — rather than one dedicated fine-tune per domain (health vs psychology vs grammar), use a strong general instruct model + curated system prompts and RAG behavior per mode. Simpler, and avoids juggling 6+ separate models on a phone.
6. **Offline mode** — chat works fully offline with whatever model is downloaded; the browser/search features simply gray out without connectivity.
7. **Privacy** — no account required for local-only chat; web search calls only go out when the user explicitly triggers a search or grounded answer.

---

## 4. Candidate Small LLMs — for your approval

All are open-weight, run at Q4_K_M/int4 quantization, and fit the
"install-on-phone" bar. Proposed as two tiers:

### Tier A — Default / broad compatibility (any modern phone, 3–4GB+ RAM)

| Model | Params | Maker | License | Strength | Notes |
|---|---|---|---|---|---|
| **LFM2.5** | 1.2B | Liquid AI | Open | Fast general assistant | Current default model in the ExecuTorch RN Hugging Face collection; interactive speed on any 2024+ flagship |
| **SmolLM2** | 1.7B | Hugging Face | Apache 2.0 | Fastest, lowest resource | Great for quick grammar fixes, short daily-use answers |
| **Gemma 3** | 1B | Google | Gemma license | Runs on old/low-RAM (4GB) phones | Safety net for budget devices |

### Tier B — Higher quality (flagship phones, 6–8GB+ RAM)

| Model | Params | Maker | License | Strength | Notes |
|---|---|---|---|---|---|
| **Gemma 3** | 4B | Google | Gemma license | Balanced default, good writing/grammar | Recommended "main" model if RAM allows |
| **Phi-4-mini** | 3.8B | Microsoft | MIT | Best reasoning depth | Good fit for philosophical/psychological discussion |
| **Qwen3** | 1.7B (or 4B) | Alibaba | Apache 2.0 | Best multilingual | Good if non-English users matter |
| **Llama 3.2** | 3B | Meta | Llama license | Best tool-calling / broadest app compatibility | Workhorse general model |

**Question for you:** approve/trim this list (e.g. drop Qwen3 if multilingual
isn't a priority, drop Phi-4-mini if MIT/Microsoft licensing is a concern,
etc.) — I'll wire up exactly the ones you approve as the initial
`models.json` catalog. Users can still add any other GGUF model manually via
the llama.rn fallback path.

---

## 5. Repo Structure (proposed)

```
/app                     # RN app (Expo dev-client project)
  /src
    /chat                # chat UI, message list, streaming renderer
    /browser              # in-app WebView browser + search UI
    /search               # search provider abstraction (SearXNG/Brave/Tavily)
    /llm                  # ExecuTorch + llama.rn wrappers, prompt assembly
    /models               # model manager: catalog, download, storage
    /personas              # system-prompt presets per use case
    /store                # zustand stores
  /ios /android           # native projects (generated by expo prebuild)
/docs
  models.json             # curated model catalog (metadata only, no weights)
  PLAN.md                 # this file
```

---

## 6. Milestones

1. **Scaffold** — Expo TS app, dev-client build config for iOS/Android, base navigation.
2. **Chat core** — message store, streaming UI, one model wired via `react-native-executorch` (start with LFM2.5 1.2B).
3. **Model manager** — catalog UI, download/verify/switch/delete flow.
4. **In-app browser** — WebView tabs + basic navigation UI.
5. **Search + RAG** — SearXNG provider, page fetch + Readability extraction, grounded-answer prompt assembly with citations.
6. **Personas** — health / psychological / philosophy / grammar system prompts + mode switcher.
7. **Polish** — offline handling, error states, settings (API keys for optional search providers), theming.

---

## 7. Open Questions

1. Approve/trim the model list in §4.
2. Default search provider: self-hosted SearXNG instance (needs us to stand one up) vs. requiring users to paste their own Brave/Tavily API key on first run? (Recommendation: ship SearXNG as default with an option to add a personal API key for better result quality.)
3. Any target minimum device spec (e.g. "iPhone 12+ / 4GB RAM Android+") to design the Tier A/B split around?
