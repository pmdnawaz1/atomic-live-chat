# Response eval

Measures reply quality with the app's real pipeline: persona system prompt,
live web grounding, prompt composition and the post-processing in
`src/llm/sanitize.ts`. It runs against the same model family the phone uses
(LFM2.5-1.2B), served locally by llama.cpp. Iterate on prompts in seconds here
instead of tapping through the phone.

## Setup (once)

The binaries and weights live in `../.toolchain/llm` (outside git):

- `llama/llama-server.exe`: llama.cpp Vulkan build (GPU)
- `LFM2.5-1.2B-Instruct-Q8_0.gguf`: from `LiquidAI/LFM2.5-1.2B-Instruct-GGUF`

Start the server with the phone's context size:

```powershell
cd ..\.toolchain\llm
.\llama\llama-server.exe -m LFM2.5-1.2B-Instruct-Q8_0.gguf -c 2048 --jinja --port 8090 -ngl 99
```

## Run

```sh
node scripts/eval/run.mjs              # all cases, cached web fixtures
node scripts/eval/run.mjs --runs 3     # repeat each case to average sampling noise
node scripts/eval/run.mjs --refresh    # re-search the web and rewrite fixtures
node scripts/eval/run.mjs --only gold  # cases whose id contains "gold"
node scripts/eval/run.mjs --only mem-  # memory probe cases only
node scripts/eval/run.mjs --temp 0.8   # compare a different temperature
```

The run prints a score per reply. The full report, with every reply and its
prompt, goes to `reports/latest.md`.

## What it checks

Each reply gets deterministic checks (see `grade()` in `run.mjs`):

- **Answer first:** starts with the answer, not "Sure!" or "Based on…".
- **No meta talk:** never narrates the sources ("[3] mentions…"), never says
  "check the links", has no footers like "Sources: …" or "[note]".
- **Grounding** (web cases): cites `[n]`. Bold list-item names and figures must
  appear in the scraped results, so invented titles are caught.
- **Per-case expectations** (`expect` in `cases.json`):
  - `list`: a real bullet or numbered list.
  - `rich`: headings, lists or tables, plus bold.
  - `number`: gives a figure.
  - `mentions`: must state a specific fact.
  - `short` / `maxChars`: stays concise.
- **Memory** (`mem-` cases): seeds a fresh in-memory DB through the real
  `writeBackTurn` path, then plans the probe with `planTurn` → `buildContext`
  exactly like the app. `mentions` proves the fact surfaced in the reply;
  `memory recalled` fails if retrieval returned nothing (guarding vacuous
  passes from model weights). Memory cases run at `temp: 0` unless `--temp`
  overrides. Use fictional names (Bruno, Zara Quirke) — famous facts can't
  prove recall.

Add a case whenever a bad answer shows up on the phone. Put the exact question
in `cases.json`, run with `--refresh --only <id>`, then fix it until it passes.

## Log

| change                                                                  | score                                                    |
| ----------------------------------------------------------------------- | -------------------------------------------------------- |
| baseline (temp 0.8, old prompt)                                         | 79.1%                                                    |
| temperature 0.3                                                         | 82.7%                                                    |
| style guide + reply cleanup + skeleton prompt                           | 82.4% (formatting fixed, web regressed: template copied) |
| Bing fallback + relevance check, worked example instead of placeholders | 93.4%                                                    |
| meta-sentence cleanup, small-talk steer                                 | 96.0%                                                    |
| greeting-opener cleanup, corrected F1 expectation                       | 96.2%                                                    |
