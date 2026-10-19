# Documentation maintenance

How the docs in this repo stay correct. The index lives in
[`README.md`](README.md); this file owns the process.

## Naming scheme

- `docs/` files are **lowercase-hyphenated**: `backlog.md`, `gap-ledger.md`,
  `app-store-checklist.md`.
- Dated reports go in folders: `docs/audits/YYYY-MM-DD-slug.md` for audits,
  `docs/plans/YYYY-MM-DD-slug.md` for approved design docs.
- `docs/README.md` is the index (entry point). `docs/maintenance.md` (this
  file) is the process.
- Per-package docs live with their code and keep their tooling names:
  `app/README.md`, `app/scripts/eval/README.md`, `server/README.md`,
  `server/API_CONTRACT.md`, `website/README.md`. Never move these into `docs/`.

## Where each change gets documented

| Change type | Update this, in the same PR |
|---|---|
| New gap or missing behavior found | `backlog.md` — add/update a row |
| Backlog row finished | Same row's status, same PR |
| Asked-vs-built history worth keeping | `gap-ledger.md` — append a dated section, never rewrite old ones |
| Full docs-vs-code verification pass | New `docs/audits/YYYY-MM-DD-slug.md`, linked from the index |
| New source area with no doc home | Index coverage map (add a row, even if index-only) |
| New off-device data flow | Privacy policy **first** (`website/src/app/privacy/page.tsx`), then code |
| New package, script, or env var | That package's README |
| Renaming or moving a doc | `git mv`, then update every reference (see below) |

## Backlog workflow

`backlog.md` is the only backlog. Don't open a second list.

- Each row traces to its source (`gap-ledger §N`, `phase2-plan §N`, or an
  audit ID like `A2`).
- Status key lives at the top of the file — use it, don't invent new marks.
- A row's status changes in the same PR that does the work. If the work
  turns out partial, say what's missing in the row instead of marking it done.

## Ledger rules

`gap-ledger.md` is append-only history.

- New findings go in a new dated section at the end.
- Never edit an old section to match the present — that's what the audit
  files and the backlog are for. If an old section went stale, the new
  section says so.

## Audits

- Audit means: read the docs, verify each material claim against the code,
  write the report. Counts and statuses in the report come from the code,
  not from older docs.
- One report per pass, named `docs/audits/YYYY-MM-DD-slug.md`, linked from
  the index's "Start here" table (latest first). Old reports stay.
- The report's gap IDs (A/B/C/D + number) are stable within that report;
  the backlog references them.

## Links

- Relative links only (`backlog.md`, `../app/README.md`, `audits/...`).
  No absolute paths, no `file://` URLs.
- After any rename, search the whole repo (including code comments) for the
  old name and update every hit. No stub/redirect files unless an external
  link or another branch depends on the old path.

## Check before finishing doc work

1. Index (`README.md`) still lists every doc and every source area.
2. No references to old filenames anywhere (pre-rename leftovers).
3. `app/` files pass `npx prettier --check .` from `app/` (CI gate).
4. Backlog statuses match what the code actually does.
