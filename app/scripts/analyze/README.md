# Backup analysis

Grades the answers in a conversation backup exported from the phone
(Settings → Backup → "Save everything to device") and reports which file has
to change to fix them.

```sh
node scripts/analyze/run.mjs backup.json           # markdown report
node scripts/analyze/run.mjs backup.json --json    # machine-readable report
node scripts/analyze/run.mjs backup.json --out r.md # write the report
node scripts/analyze/run.mjs backup.json --cases   # eval cases to add
```

## Straight from the phone

Debug builds write a backup of the conversations into the app's own sandbox
(`src/dev/DevExport.ts`), so the pipeline can pull it without touching the
phone's UI:

```sh
node scripts/analyze/device.mjs                        # first device
node scripts/analyze/device.mjs --serial 10BD9F2QZR000BM
node scripts/analyze/device.mjs --cases > device-cases.json
```

Requirements: the device has the debug build installed and has been opened
since the last reload (the export runs on app start and whenever the app
comes back to the foreground).

The backup is read locally and never uploaded. The report contains the
user's own messages, so keep it out of version control.

The grading is the app's own (`src/dev/quality/answerChecks.ts`) — the same
checks the on-device Quality Lab runs, so a report from the phone and a
report from this script agree. See `src/dev/quality/README.md` for the
checks and for what the report contains.

Use `--cases` output with the eval harness:

```sh
node scripts/analyze/device.mjs --cases > device-cases.json
node scripts/eval/run.mjs --cases device-cases.json
```
