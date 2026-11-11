# Answer quality lab (debug builds)

The lab answers one question: **which answers are bad, and which file do I
change to fix them?**

It grades the conversations the phone already has (or a backup file the user
picks) with deterministic checks, maps every failure to the module that owns
it, and turns the failures into eval cases.

Debug builds only: the row in Settings → Diagnostics & Traces and the screen
itself are behind `isDevToolsEnabled()` (`src/dev/index.ts`), which is false
in release bundles.

## On the phone

Settings → **Quality Lab (debug)**:

- **Analyse chats on this phone** — grades every user→assistant pair in the
  local chat store.
- **Analyse a backup file** — picks a backup exported from a phone
  (Settings → Backup → "Save everything to device") and grades it without
  importing it.
- **Intent coverage** — how often the answer did what the question asked
  (direct answer, a value, a list, steps, a clarifying question, safety,
  citations, key facts, no fabrication, …).
- **What to fix** — each failed check, how often it failed, the file that
  owns the behaviour and what to change there.
- **Worst answers** — the lowest scoring turns with the failed checks.
- **Hard-question bench** — the difficult questions with their correct
  answers; "Ask in chat" drops one into the composer.

Share the report from the screen (or copy the suggested eval cases) to turn
a bad answer on a phone into a regression case.

## From the phone, without touching the UI

Debug builds keep a copy of the conversations in the app's own sandbox
(`src/dev/DevExport.ts`), written on app start and whenever the app comes
back to the foreground. The desktop script pulls it and grades it with the
same checks:

```sh
node scripts/analyze/device.mjs                     # first device
node scripts/analyze/device.mjs --serial <adb-serial>
node scripts/analyze/device.mjs --cases > cases.json
```

See `scripts/analyze/README.md`.

## On the desktop

```sh
node scripts/analyze/run.mjs backup.json           # markdown report
node scripts/analyze/run.mjs backup.json --json    # machine-readable
node scripts/analyze/run.mjs backup.json --cases   # eval cases to add
```

The script and the screen run the _same_ checks, so both agree (modulo two harness-only grading inputs — see eval README, backlog F6).

## How a turn is graded

`answerChecks.ts` holds every check; each one is a rule over the answer
text, so a regression is a named failure rather than a vague "worse":

Selected checks (see `gradeAnswer` for the full list):

| check                                  | what it catches                                        |
| -------------------------------------- | ------------------------------------------------------ |
| starts with the answer                 | hedged openers ("Based on…", "Sure!")                  |
| no source narration                    | the model describing the websites instead of answering |
| no "check the links"                   | deflection instead of an answer                        |
| no template leak / no example copied   | the prompt's example copied into the reply             |
| ends complete                          | an answer cut off mid-sentence                         |
| cites sources [n] / citations in range | missing or impossible citations                        |
| names come from results                | a bolded name that is not in the sources               |
| figures come from results              | a number that is not in the evidence                   |
| states the right fact / key points     | the answer misses what was asked                       |
| asks a clarifying question             | guessing instead of asking                             |
| points to professional help            | a safety case that answers instead of referring        |
| memory recalled                        | a "correct" answer that came from the model's weights  |

The checks are shared with the desktop harness (`scripts/eval/run.mjs`), so
"passes in the harness" and "passes on the phone" mean the same thing.

## Files

| File                   | What it is                                                         |
| ---------------------- | ------------------------------------------------------------------ |
| `answerChecks.ts`      | The checks.                                                        |
| `turns.ts`             | Turns out of a conversation tree (active vs regenerated branches). |
| `issues.ts`            | Which file owns each failed check, and what to change there.       |
| `report.ts`            | Report, markdown, suggested eval cases.                            |
| `hardCases.ts`         | The hard-question bench with the correct answer for each.          |
| `types.ts`             | Intent taxonomy (`IntentTag`/`INTENT_TAGS`).                       |
| `index.ts`             | Public exports.                                                    |
| `QualityLabScreen.tsx` | The debug screen.                                                  |
