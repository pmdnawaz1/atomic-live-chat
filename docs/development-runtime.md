# Development & runtime architecture

This document is the single place for **how to develop, run, and ship** the three
parts of this repo (mobile app, accounts/sync server, marketing site), and the
runtime topology they form. It complements:

- [`architecture.md`](architecture.md) — product intent and system map.
- [`project-plan.md`](project-plan.md) — feature architecture and model catalog.
- [`android-build.md`](android-build.md) — deep Android toolchain/build notes.
- [`server/README.md`](../server/README.md), [`app/README.md`](../app/README.md),
  [`website/README.md`](../website/README.md) — per-package run instructions.

## 1. Runtime topology

```text
┌──────────────────────┐        ┌────────────────────────┐        ┌─────────────────────┐
│  Phone (Expo RN app) │        │  Optional sync server  │        │  Third parties      │
│  ─ chat UI           │  sync  │  Fastify v5 + Postgres  │        │  ─ DuckDuckGo/Bing  │
│  ─ browser (WebView) │ ─────► │  accounts + threads/   │        │  ─ Brave/Tavily     │
│  ─ on-device LLM     │  only  │  settings / memory     │        │  ─ Hugging Face     │
│  ─ SQLite memory     │  when  │  share links           │        │  ─ any website      │
│  ─ MMKV + SecureStore│ signed │  account deletion      │        │                     │
└──────────────────────┘        └────────────────────────┘        └─────────────────────┘
          │ no server needed for chat / search / inference / browsing
          ▼
┌──────────────────────┐
│  Website (Next.js)   │  static export — marketing + privacy policy + blog/changelog
│  shares no code/data │
└──────────────────────┘
```

Runtime rules (locked):

- Inference is on-device only (ExecuTorch primary, llama.rn for user GGUFs). No
  server inference, ever.
- Search traffic goes phone → provider directly. It never touches our server.
- The app is fully usable signed out; sync is opt-in.
- Provider API keys live in SecureStore on the device and are excluded from
  sync/share/backup payloads; the server rejects any casing of them.
- Sync is LWW per row with cursors + 30-day tombstones; pulls are idempotent;
  sign-out resets cursor/meta.

## 2. Development prerequisites

| Component | Required for | Version (per docs) | Notes |
|---|---|---|---|
| Node.js | app / server / website | 22+ for app, 22 in CI | `node -v`. JS checks pass on Node 26 in this environment; CI pins 22. |
| npm | all | bundled with Node | lockfiles are committed (`package-lock.json`). |
| JDK | Android builds | Temurin 17 | `JAVA_HOME`. Not needed for JS-only work. |
| Android SDK | Android builds | platforms 35/36, build-tools 35/36, NDK 27, CMake 3.22.1 | `ANDROID_HOME`/`ANDROID_SDK_ROOT`. |
| Gradle | Android builds | 9.3.1 | wrapper or direct; proxy settings live in `gradle.properties`. |
| adb / platform-tools | device install & Metro | latest | `adb devices`. |
| PostgreSQL | server runtime | 16 | only for running the server; tests are DB-free (`app.inject`). |
| Docker | server container build/run | any | `server/Dockerfile` (node:20-slim). |

Everything Android-related lives under `.toolchain/` (gitignored). See
[`android-build.md`](android-build.md) for the exact download/extract commands
and proxy handling. JS-only development needs only Node + npm.

## 3. Repository layout (dev view)

```text
app/        Expo dev-client RN app (TS). `npm run typecheck|lint|test`.
server/     Fastify + Postgres accounts/sync. `npm run typecheck|test|migrate|dev`.
website/    Next.js static export. `npm test|lint|build`.
docs/       This folder — start at docs/README.md.
```

Generated, gitignored: `app/android/`, `app/ios/`, `node_modules/`, `.toolchain/`.

## 4. Development workflows

### 4.1 First-time setup

```sh
# App
cd app
RNET_SKIP_DOWNLOAD=1 npm install --no-audit --no-fund   # JS deps only
npx expo install --fix                                    # align Expo modules (before native builds)
node node_modules/react-native-executorch/scripts/download-libs.js  # native .so (skip if RNET_SKIP_DOWNLOAD)

# Server
cd ../server
cp .env.example .env   # set DATABASE_URL + JWT_SECRET (>=32 chars)
npm install --no-audit --no-fund

# Website
cd ../website
cp .env.example .env.production.local   # set NEXT_PUBLIC_SITE_URL + CONTACT_EMAIL
npm install --no-audit --no-fund
```

### 4.2 Daily checks (run in CI)

```sh
# App
cd app && npm run typecheck && npm run lint && npm test -- --ci && npx prettier --check .

# Server
cd server && npm run typecheck && npm test

# Website
cd website && npm test && npm run lint && npm run build
```

### 4.3 Running locally

```sh
# Metro (app) — serves http://localhost:8081; use a dev-client build on device
cd app && npx expo start

# Server (needs DATABASE_URL + JWT_SECRET)
cd server && npm run dev            # or: npm run build && npm start
cd server && npm run migrate       # apply migrations/*.sql

# Website
cd website && npm run dev
```

### 4.4 Android build (summary)

```sh
. .toolchain/gradle-env.sh
cd app
npx expo prebuild --platform android
cd android
gradle assembleDebug --max-workers=4 -x lint     # → app/build/outputs/apk/debug/app-debug.apk
gradle assembleRelease --max-workers=4 -x lint    # signed release (see android-build.md)
gradle bundleRelease                              # → .aab for Play Console
```

Notes: `--max-workers=1` (docs README) or `4` (android-build.md) depending on RAM;
`ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a` for arm64-only builds;
Expo reapplies the signing plugin during prebuild. Load the private upload credentials before release builds.

### 4.5 Eval / quality

```sh
# Response eval against local llama.cpp
cd app && node scripts/eval/run.mjs
# On-device Quality Lab (debug builds) uses app/src/dev/quality
```

## 5. Runtime services & ports

| Service | Port | Start | Health |
|---|---|---|---|
| Metro bundler | 8081 | `npx expo start` | serves bundle |
| Accounts/sync server | 3000 (default) | `npm run dev` / Docker | `GET /healthz` |
| PostgreSQL | 5432 | system service | `psql` |
| Website dev | 3000 (Next.js default) | `npm run dev` | — |

When a device uses Metro, run `adb reverse tcp:8081 tcp:8081` so the phone
reaches the host's bundler.

## 6. Environment variables

### Server (`server/.env`)

- `PORT`, `HOST` — bind address.
- `DATABASE_URL` — Postgres connection string.
- `JWT_SECRET` — required, >= 32 chars.
- `ACCESS_TOKEN_TTL_SECONDS` (default 900), `REFRESH_TOKEN_TTL_DAYS` (default 30).

### Website (`website/.env.production.local`)

- `NEXT_PUBLIC_SITE_URL` — canonical origin, no trailing slash.
- `NEXT_PUBLIC_CONTACT_EMAIL` — shown on privacy policy.
- `NEXT_PUBLIC_PLAY_URL` — optional Play Store listing link.

### App

- `RNET_SKIP_DOWNLOAD=1` — skip ExecuTorch native-binary postinstall (JS checks).
- `ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a` — arm64-only builds.

## 7. Data & state stores (runtime)

- App: MMKV (AES-256, key in OS keychain/keystore) for chat/settings, op-sqlite
  file (`personal-smart-ai.sqlite`) for memory pipeline, filesystem for model
  weights, SecureStore for provider keys.
- Server: Postgres (`users`, `refresh_tokens`, `sync_settings`, `memory_notes`,
  `threads`, `share_links`), migrations in `server/migrations/`.
- Website: none (static export).

## 8. Deployment / shipping

- Server: `docker build -t app-server .` then run with `DATABASE_URL` +
  `JWT_SECRET`; container runs migrations on start. Or `npm run build && npm start`.
- Website: `npm run build` produces a static export; deploy the output dir.
- App: debug APK for device testing (needs Metro), signed release APK or AAB
  (`.aab` for Play Console). See [`android-build.md`](android-build.md) and
  [`app-store-checklist.md`](app-store-checklist.md).

## 9. Verification matrix (what "done" means)

| Target | Commands | Expected |
|---|---|---|
| App JS | `npm run typecheck && npm run lint && npm test -- --ci` | 54 suites / 526 tests pass |
| Server | `npm run typecheck && npm test` | 4 suites / 28 tests pass |
| Website | `npm test && npm run lint && npm run build` | 36 tests pass, static export builds |
| Android | `gradle assembleDebug` | debug APK produced |
| Release | `gradle assembleRelease` / `bundleRelease` | signed APK / AAB |

## 10. Known gaps (see backlog.md)

- First device run of edit/regenerate/version-flip, KV-cache calibration
  (`practicalContextTokens` placeholder 2048/4096), background execution,
  two-device sync.
- Background model downloads (foreground only), EmbeddingGemma upgrade (hashing
  embedder today), Phase-5 background jobs while charging.
- `targetSdkVersion`, Play listing assets, Data Safety form, domain + contact
  email, license decision.
- PostgreSQL role/password and Docker daemon are not provisioned in this dev
  environment; server tests remain DB-free.
