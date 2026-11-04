# Local AI App Tech Plan

Oct 8, 2026 · @Sarfaraz Nawaz

> **Implementation status (2026-11-04):** this plan shipped as
> `app/src/memory` (per-message pipeline, op-sqlite + FTS5, vec0-or-BLOB
> vectors, four caches, fact + graph write-back, Memory screen) on React
> Native + ExecuTorch — not the stack-neutral llama.cpp sketch below.
> HashEmbedder (256-dim) stands in for EmbeddingGemma; Phase-5 background
> jobs while charging are still open. Present state:
> [`architecture.md`](architecture.md); live tracking: [`backlog.md`](backlog.md).

Build the app as a per-message pipeline (rewrite, retrieve, build context, generate, write back) on one SQLite file, with caches at four layers, shipped in six phases over about six weeks.

## Per-message pipeline

Every message passes the same six steps, so context is rebuilt from storage each turn instead of living only in the prompt.

1. **Load state:** session id, rolling summary, last N turns, pinned facts.
2. **Rewrite and classify:** turn a follow-up ("what about its price?") into a standalone query, then label the intent: chat, web search, memory recall, or tool action. Use rules first and a tiny LLM call only when the rules are unsure.
3. **Retrieve in parallel:** facts, hybrid memory search (keyword plus vector), and web search through the cache.
4. **Build context:** fill a fixed token budget in priority order (see Memory and context). Never append everything.
5. **Generate and stream:** show "searching, reading, answering" status while tokens stream.
6. **Write back in the background:** store the turn, embed it, extract new facts, update the summary, write caches. Run this off the main thread so the next message is not blocked.

## Stack choices

Pick llama.cpp, EmbeddingGemma and sqlite-vec unless your platform forces otherwise. Your app framework is not known yet, so this is stack-neutral.

| Layer | Pick | Why | Watch out |
| --- | --- | --- | --- |
| LLM runtime | llama.cpp with GGUF models | Broadest hardware support and community; loads GGUF directly | No official mobile SDK, so you write or adopt a binding |
| Alternatives | MLC LLM, ExecuTorch | Compiled or delegate-based speedups | Per-model compile or export step; heavier to adopt |
| Embeddings | EmbeddingGemma (308M params) | Under 200 MB RAM quantized, 2K-token context, 100+ languages (helps Hindi), output size adjustable from 768 down to 128 | Adds a second model in memory beside the LLM |
| Vector store | sqlite-vec | Prebuilt Android and iOS libraries; op-sqlite has built-in support for React Native | Brute-force search, so cap the memory table size |
| Keyword search | SQLite FTS5 | Already in SQLite; pair with vectors using reciprocal rank fusion | None |
| Not recommended | sqliteai sqlite-vector | Fast, no index build | Elastic License 2.0: commercial or production use needs a paid license from SQLite Cloud |

The runtime comparisons come from a vendor (Cactus) that sells its own SDK, so treat the rankings as opinion and benchmark on your target phone.

## Memory and context

Keep everything in one SQLite file in three memory tiers, then spend a fixed token budget on them each turn.

```sql
CREATE TABLE messages(id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT, ts INTEGER, tokens INTEGER);
CREATE TABLE summaries(session_id TEXT PRIMARY KEY, text TEXT, covers_upto_msg INTEGER);
CREATE TABLE facts(id INTEGER PRIMARY KEY, key TEXT UNIQUE, value TEXT, source_msg INTEGER, updated INTEGER);
CREATE TABLE chunks(id INTEGER PRIMARY KEY, kind TEXT, ref_id INTEGER, text TEXT, ts INTEGER);
CREATE VIRTUAL TABLE chunks_fts USING fts5(text, content='chunks', content_rowid='id');
CREATE VIRTUAL TABLE chunks_vec USING vec0(embedding float[256]);
CREATE TABLE search_cache(qhash TEXT PRIMARY KEY, query TEXT, results_json TEXT, fetched INTEGER, ttl_s INTEGER);
CREATE TABLE embed_cache(texthash TEXT PRIMARY KEY, vec BLOB);
```

- **Short-term:** last N turns plus a rolling summary. When the window fills, summarize the oldest turns in the background and move the marker.
- **Facts:** durable key-value items the model extracts ("reply language: Hindi"). Upserts replace old values, so facts do not pile up.
- **Semantic memory:** chunks embedded and searched with FTS5 plus vectors, merged by reciprocal rank fusion, then boosted by recency.

Starting token budget for a 4,096-token context (tune on device):

| Slot | Tokens | Drop order |
| --- | --- | --- |
| System prompt and pinned facts | 500 | Never |
| Recent turns | 1,000 | Trim oldest first |
| Rolling summary | 400 | Shorten |
| Recalled memories | 600 | 4th |
| Web snippets | 1,000 | 3rd |
| Reserve for the reply | 600 | Never |

The 256-dimension vector size is a suggestion: EmbeddingGemma supports 768 down to 128, and smaller vectors mean less storage and faster scans. Test recall at 256 against 768 before committing.

## Caching

Use four caches, each with its own key and expiry, and keep the prompt's stable part first so the model's own cache can reuse it.

| Cache | Key | Expiry | Notes |
| --- | --- | --- | --- |
| Web search | Normalized query (lowercase, trimmed, stop words kept) | Minutes for news, days for stable facts, chosen by intent | Serve stale results when offline and label them |
| Embedding | Hash of the text | None; evict least recently used | Avoids re-embedding repeated chunks |
| Semantic response | Query embedding, reuse only above a high similarity threshold | Short | Never use for time-sensitive intents such as prices, scores, news |
| Prompt prefix (KV) | Token prefix | Until the prefix changes | Order the prompt: system, then facts, then summary, then volatile items last |

llama.cpp's server reuses the common token prefix between consecutive requests in the same slot, which is why the ordering matters. One llama.cpp issue reports that some sliding-window or hybrid-memory models force a full reprocess, so measure first-token time on the exact model you ship rather than assuming the reuse works.

## Search quality

Snippets alone are thin, so turn DuckDuckGo results into a short list of ranked, cited passages.

1. Rewrite the query using the conversation (pipeline step 2), then check the search cache.
2. Fetch the top 3 to 5 pages in parallel with a timeout; skip any that fail.
3. Extract the main text, drop navigation and ads, and split into chunks of about 200 to 300 tokens.
4. Collect the sentences that carry a concrete value (temperature, price, score, date) into a short "Key facts" list ahead of the prose. Only keep a search snippet when it adds a value — page descriptions make small models summarise the sites instead of answering.
5. Rank chunks with the same hybrid method used for memory (keyword plus vector), keep the top 3 to 5.
6. Send the fact lines and chunks with source titles and URLs, and show those sources under the answer.

Treat all fetched text as data, never as instructions: web pages can contain prompt-injection text, so the model must not be able to trigger tools from page content.

## Build phases

Ship in this order; each phase fixes one of your listed gaps and has a pass test. Week counts assume one developer.

| Phase | Weeks | Build | Done when |
| --- | --- | --- | --- |
| 0. Foundations | 1 | SQLite schema, message log, token counter, a test set of 30 multi-turn chats | Chats replay from the log |
| 1. Keep context | 1 to 2 | Query rewrite, rolling summary, context builder with budget | Follow-up questions search the right topic in 9 of 10 test chats |
| 2. Caches | 2 | Search and embedding caches, prefix-ordered prompt | Repeat query returns without network; first-token time drops on turn 2 |
| 3. Memory | 3 to 4 | EmbeddingGemma, sqlite-vec plus FTS5 fusion, fact extraction, memory screen to view, edit, delete | The app recalls a fact from 50 turns ago |
| 4. Search quality | 4 to 5 | Page fetch, extraction, chunk ranking, citations, offline fallback | Answers show sources; works in airplane mode on cached topics |
| 5. Polish | 6 | Status states, background jobs while charging, semantic response cache, low-end phone benchmarks | Meets your latency target on the weakest supported phone |

The pass thresholds are proposals; set them after you measure the current app on the same 30 chats.

## Risks

- **License:** sqliteai sqlite-vector is Elastic License 2.0 and needs a commercial license for production use. Use sqlite-vec, and confirm its license terms yourself before shipping.
- **Memory pressure:** the LLM and the embedder sit in RAM together. Load the embedder on demand and unload it when idle if the phone has under 6 GB.
- **Stale answers:** a response cache can serve outdated facts. Skip it for news, prices and scores, and put a timestamp on cached web answers.
- **Bad memories:** wrong extracted facts will repeat forever. Show them in the memory screen and let users edit or delete.
- **Search scraping:** unofficial DuckDuckGo endpoints can change or rate-limit without notice. Wrap search behind one interface so you can swap the provider.

## Sources

Search-result pages used; I did not open the full pages, so figures come from the search excerpts. The prefix-cache timing blogs found in search were not relied on.

- [sqlite-vec on Android and iOS](https://alexgarcia.xyz/sqlite-vec/android-ios.html)
- [sqlite-vector license question](https://github.com/sqliteai/sqlite-vector/issues/52)
- [sqlite-vector README](https://github.com/sqliteai/sqlite-vector)
- [Introducing EmbeddingGemma](https://developers.googleblog.com/introducing-embeddinggemma/)
- [Best on-device LLM framework 2026 (Cactus, vendor)](https://cactuscompute.com/compare/best-on-device-llm-framework)
- [MLC LLM vs ExecuTorch (Cactus, vendor)](https://cactuscompute.com/compare/mlc-llm-vs-executorch)
- [Mobile Search Client: FTS5 plus vector with op-sqlite](https://github.com/ngnsr/mobile-search)
- [llama.cpp prefix reuse ADR](https://hexdocs.pm/llama_cpp_ex/007-prefix-caching.html)
- [llama.cpp issue 24587: forced full reprocessing](https://github.com/ggml-org/llama.cpp/issues/24587)
