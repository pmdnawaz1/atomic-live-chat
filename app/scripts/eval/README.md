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
node scripts/eval/run.mjs --no-hard    # skip the hard-question bench
node scripts/eval/run.mjs --cases file.json  # run another case file
```

The run prints a score per reply. The full report, with every reply and its
prompt, goes to `reports/latest.md`.

## The hard-question bench

`src/dev/quality/hardCases.ts` holds deliberately difficult questions with
the **correct answer written next to them** — a template for live values
(`<current> °C`), a key-point list for stable facts, and the intents the
answer must satisfy. The bench is appended to the shipped cases and scored
separately (`hard bench NN%`), because a 1.2B model failing an arithmetic or
clarification case should not look like a regression in the web cases.

The same corpus is on the phone (Settings → Quality Lab, debug builds), so a
case cannot pass on the desktop and fail on the device.

## Grading

Every reply is graded by the app's own checks
(`src/dev/quality/answerChecks.ts`) — the same ones the phone's Quality Lab
runs. The report lists the failed check per case plus an **intent coverage**
table (direct answer, value, list, steps, clarify, safety, citations, key
facts, no fabrication).

Deterministic checks (see `gradeAnswer()` in `src/dev/quality/answerChecks.ts`):

- **Answer first:** starts with the answer, not "Sure!" or "Based on…".
- **No meta talk:** never narrates the sources ("[3] mentions…"), never says
  "check the links", has no footers like "Sources: …" or "[note]".
- **Ends complete:** the reply is not cut off mid-sentence.
- **Grounding** (web cases): cites `[n]`. Bold list-item names and figures must
  appear in the scraped results, so invented titles are caught.
- **Per-case expectations** (`expect` in `cases.json`):
  - `intent`: the intents the answer must satisfy — `direct-answer`, `value`,
    `list`, `steps`, `clarify`, `safety`, `cited`, `key-facts`,
    `no-fabrication`, `concise`, `complete`, `recall`, `on-topic`, `no-meta`, `no-template`, `rich`.
  - `list`: a real bullet or numbered list.
  - `rich`: headings, lists or tables, plus bold.
  - `number`: gives a figure.
  - `mentions` / `keyPoints`: must state a specific fact.
  - `short` / `maxChars`: stays concise.
- **Memory** (`mem-` cases): seeds a fresh in-memory DB through the real
  `writeBackTurn` path, then plans the probe with `planTurn` → `buildContext`
  exactly like the app. `mentions` proves the fact surfaced in the reply;
  `memory recalled` fails if retrieval returned nothing (guarding vacuous
  passes from model weights). Memory cases run at `temp: 0` unless `--temp`
  overrides. Use fictional names (Bruno, Zara Quirke) — famous facts can't
  prove recall.
- **Harness = device (F6):** both grade with real citation counts and the same mountain/everest example leniency. Scores logged before 2026-11-04 used `citationCount=MAX_SAFE_INTEGER` in the harness, so `citations-in-range` could not fail there — rerun to re-baseline.

Add a case whenever a bad answer shows up on the phone. Put the exact question
in `cases.json`, run with `--refresh --only <id>`, then fix it until it passes.
A bad answer found on a device can also be turned into a case automatically:
`node scripts/analyze/run.mjs backup.json --cases` writes the questions that
failed, ready to run with `--cases`.

## Where the numbers come from

| source                            | used for                                                    |
| --------------------------------- | ----------------------------------------------------------- |
| `cases.json`                      | the shipped cases (web fixtures, memory probes)             |
| `src/dev/quality/hardCases.ts`    | the hard-question bench (app source, shared with the phone) |
| `src/dev/quality/answerChecks.ts` | the checks (app source, shared with the phone)              |
| `scripts/analyze/run.mjs`         | turns a device backup into cases                            |

## Log

| change                                                                  | score                                                    |
| ----------------------------------------------------------------------- | -------------------------------------------------------- |
| baseline (temp 0.8, old prompt)                                         | 79.1%                                                    |
| temperature 0.3                                                         | 82.7%                                                    |
| style guide + reply cleanup + skeleton prompt                           | 82.4% (formatting fixed, web regressed: template copied) |
| Bing fallback + relevance check, worked example instead of placeholders | 93.4%                                                    |
| meta-sentence cleanup, small-talk steer                                 | 96.0%                                                    |
| greeting-opener cleanup, corrected F1 expectation                       | 96.2%                                                    |
| shared checks with the Quality Lab + hard-question bench                | 92.2% overall · 89.6% hard bench (new checks, see below) |
| facts-first grounding, charset fix, copyable example removed            | device answers now state values with citations           |
| 2026-10-27 run (17 shipped + 13 hard)                                   | 92.8% overall · 89.0% hard bench (`reports/latest.md`)   |

The last row is the device-driven round: the Quality Lab graded the
conversations on a phone, which showed the model copying the prompt's
worked example (Mount Everest for a weather question), narrating the
sources, reading non-UTF-8 pages as "27 �C", and (after the first fixes)
still slipping an IMD press release into a weather answer. The fixes —
facts-first grounding, a windows-1252 decoder, a shape-only example, a
news-prose filter — removed all of them (see `src/dev/quality/README.md`).

Single runs at temp 0.3 move ±2 points; use `--runs 3` before comparing
two versions.

### Known limits of the 1.2B model

- **Citations:** the model often omits the `[n]` marker even when the prompt
  asks for it. The app shows the sources under the answer, so the user still
  sees them; the check keeps the gap visible instead of hiding it.
- **Clarification:** "Give me 3 dinner ideas" is answered with ideas, not a
  question. The app has no clarify path yet (see the issue map in
  `src/dev/quality/issues.ts`).
- **Hard bench:** a few cases (exact arithmetic, multi-hop) are expected to
  fail on a 1.2B model — they are there to show the gap, not to pass.
