# Personal Smart AI

A mobile chat app (Android + iOS) with local, private, offline-capable
inference plus a built-in browser for live web search — see [docs/project-plan.md](docs/project-plan.md)
for the full architecture and rationale.

## Repo map

| Path | What |
|---|---|
| `app/` | Expo React Native app (see `app/README.md`). Usable fully offline and signed out. Includes the response eval harness (`app/scripts/eval/`). |
| `server/` | Own-server backend: **accounts and sync only** (see `server/README.md` + `server/API_CONTRACT.md`). No inference, no search traffic, no API keys. |
| `docs/` | Start at `docs/README.md` (index): `backlog.md` (live backlog), `gap-ledger.md` (audit ledger), `maintenance.md` (doc process), `audits/` (dated audit reports), `sota-gap-analysis.md` (academic SOTA gap analysis), `phase2-plan.md`, `app-store-checklist.md`, `android-build.md`, `marketing.md`, `plans/` (approved designs). |
| `website/` | Marketing site + privacy policy + blog/changelog (see `website/README.md`). |
| `docs/project-plan.md` | Project plan: architecture, model catalog, milestones. |
| `docs/memory-pipeline.md` | Memory-pipeline tech plan (per-message pipeline, SQLite, caches, phases 0–5). |

## Verification

- App: `npm run typecheck`, `npm run lint`, `npm test -- --ci` (see `app/package.json`).
- Server: `npm run typecheck`, `npm test` (DB-free; route tests use `app.inject`).
- Website: `npm test`, `npm run lint`, `npm run build` (needs the env vars in `website/.env.example`).
- All three run in CI on push (`.github/workflows/ci.yml`).
- Real-device checklist: edit/regenerate/version-flip, KV-cache calibration,
  background-execution behavior, two-device sync run.

## Android APKs

```sh
cd app
npx expo prebuild --platform android   # generates android/ (gitignored)
cd android
./gradlew assembleDebug --max-workers=1 -x lint    # → app/build/outputs/apk/debug/app-debug.apk; needs Metro over `adb reverse`
./gradlew assembleRelease --max-workers=1 -x lint  # → app/build/outputs/apk/release/app-release.apk; standalone, but needs release signing first
```

Release signing (keystore + `signingConfigs` in the generated
`android/app/build.gradle`), toolchain setup, AAB, and troubleshooting:
[docs/android-build.md](docs/android-build.md). Fuller version with
Windows notes: `app/README.md`.
