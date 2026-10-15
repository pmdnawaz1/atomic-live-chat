# Personal Smart AI

A mobile chat app (Android + iOS) with local, private, offline-capable
inference plus a built-in browser for live web search — see [PLAN.md](PLAN.md)
for the full architecture and rationale.

## Repo map

| Path | What |
|---|---|
| `app/` | Expo React Native app (see `app/README.md`). Usable fully offline and signed out. |
| `server/` | Own-server backend: **accounts and sync only** (see `server/README.md` + `server/API_CONTRACT.md`). No inference, no search traffic, no API keys. |
| `docs/` | `TRACKING.md` (live backlog), `GAPS.md` (audit ledger), `GAP_ANALYSIS_ARXIV.md` (academic SOTA vs ChatGPT/Claude gap analysis), `PHASE2_PLAN.md`, `APP_STORE_CHECKLIST.md`, `plans/` (approved designs). |
| `PLAN.md` | Project plan: architecture, model catalog, milestones. |

## Verification

- App: `npm run typecheck`, `npm run lint`, `npm test -- --ci` (see `app/package.json`).
- Server: `npm run typecheck`, `npm test` (DB-free; route tests use `app.inject`).
- Both run in CI on push (`.github/workflows/ci.yml`).
- Real-device checklist: edit/regenerate/version-flip, KV-cache calibration,
  background-execution behavior, two-device sync run.

## Android APKs

Debug and release APKs build locally — full instructions (toolchain, signing,
troubleshooting) are in [docs/ANDROID_BUILD.md](docs/ANDROID_BUILD.md).
Outputs land in `app/android/app/build/outputs/apk/{debug,release}/`
(`android/` is generated and gitignored).
