# Personal Smart AI (mobile)

React Native app: an on-device chat assistant with a built-in browser for
live web search, so answers stay grounded in current internet data instead
of a model's frozen training snapshot. See [`/docs/project-plan.md`](../docs/project-plan.md) for
the full architecture and rationale.

## Stack

- Expo (dev-client / prebuild workflow — **not** Expo Go, custom native
  modules are required) + React Native 0.86 (New Architecture) + TypeScript
- `react-native-executorch` for on-device LLM inference (Core ML / XNNPACK /
  Vulkan / MLX backends, picked automatically per platform)
- `react-native-webview` for the in-app browser
- Keyless on-device DuckDuckGo search by default, with automatic Bing
  fallback when DuckDuckGo fails; optional user-supplied Brave/Tavily API
  key in Settings — every search call goes straight from the phone to the
  provider, never through a backend of ours
- Zustand + MMKV for local state/persistence (chats, settings all
  stay on-device), encrypted at rest with a key held in the OS keychain/
  keystore (`expo-secure-store`). Provider API keys live in SecureStore
  directly (`src/store/apiKeys`), never in the MMKV blob
- `src/memory`: per-message pipeline (rewrite → classify → retrieve →
  budgeted context → stream → background write-back) on one SQLite file
  via `@op-engineering/op-sqlite`, with FTS5 + vector hybrid recall and
  web-search / embedding / semantic caches

## Project layout

```
src/
  account/      sign-in / registration UI (works against ../server; app is fully usable signed out)
  attachments/  PDF / image / text picker → files persisted in app
                storage, text extracted on-device (render + ML Kit OCR);
                bubbles preview the file (tap to view), Sources opens the
                extracted text
  backup/       full backup (threads + memory + settings) to a user-chosen folder, restore/merge
  chat/         chat UI (message list, input, streaming, canvas editor, reader, search-results sheet,
                per-thread settings sheet, export actions, per-turn trace viewer, history sidebar)
  browser/      in-app WebView browser (multi-tab; opened from citations/search results)
  export/       thread/message export to .md/.pdf via the native share sheet
  search/       search providers (DuckDuckGo + Bing fallback, Brave/Tavily), grounding/RAG glue,
                fetch → extract → rank cited passages
  llm/          engine sessions: ExecuTorch builtin (useBuiltinAssistant) + llama.rn
                fallback for user-registered GGUF files (llamaEngine),
                history-free one-shot intent classify (classify)
  models/       model catalog + picker screen, storage meter, custom GGUF registration
  memory/       per-message pipeline: SQLite store, rewrite/classify, rolling
                summary, budgeted context, caches, fact extraction, hybrid +
                graph recall, background write-back, Memory screen
  network/      offline detection hook (grounding/search pause when offline)
  notifications/ local notifications (download complete, response ready)
  onboarding/   first-run explainer, shown once
  personas/     system-prompt presets per use case (+ composer slash commands)
  settings/     persona/model/search-provider settings screen (+ pinned memory notes)
  store/        zustand stores (chat threads, settings, memory) backed by MMKV
                (+ SecureStore API-key module with v0→v1 migration)
  sync/         accounts/sync client (dirty-queue engine, token storage, share/import)
  navigation/   native-stack shell (plus onboarding gate; sidebar UI is chat/ChatHistoryPanel)
  logging/      per-turn trace log (search, token budget, generation, write-back)
  theme/        light/dark theme
  types/        shared TypeScript types
  ui/           shared primitives (Icon, Sheet, ListGroup, ListRow, ScreenHeader, keyboard hook)
```

`scripts/eval/` holds the response eval harness (cases, fixtures, runner,
reports) — see `scripts/eval/README.md`. It grades reply quality with the
real pipeline against a local llama.cpp server.

## Features beyond chat

- **Per-thread persona/model switcher** — tap the chat header; the session remounts reseeded.
- **Canvas** — open any code block in a full-screen editor (copy/share/use-as-context).
- **Search results sheet** — the 🔍 action on a user message shows pickable results.
- **Context tools** — "Compact conversation" summarization, pinned memory notes,
  saved page/file context chips, slash commands (`/grammar /summarize /tldr /explain`).
- **Model manager** — storage meter, on-device badges, delete-to-free-space,
  pause/resume/cancel where the fetcher supports it, custom `.gguf` registration.
- **Accounts & sync (optional)** — sign in to sync threads/settings/memory across
  devices and create shareable read-only links. Everything else stays local; API
  keys never leave the device. Server code lives in `../server` (see its README
  and `../docs/plans/2026-09-23-backend-accounts-sync-share.md`).

## Memory pipeline

Every message runs the same six steps (`src/memory/pipeline.ts`, planned in
[`/docs/memory-pipeline.md`](../docs/memory-pipeline.md)): rewrite the follow-up into a standalone
query and classify the intent (chat / web search / memory recall / tool
action), retrieve facts + hybrid memory + cached web results, build a fixed
token-budget context (system → facts → summary → memories → web, shed in
drop order), stream the reply, then write back in the background (log the
turn, embed it, extract facts + graph triplets, roll the summary, enforce caps).

- One SQLite file (`personal-smart-ai.sqlite`, op-sqlite): message log,
  rolling summaries, durable facts, semantic chunks (FTS5), graph tables, search /
  embedding / semantic caches. The same SQL runs in jest via
  `better-sqlite3` (devDependency, never bundled), including real FTS5.
- Vector search uses `vec0` when the module is present and a capped BLOB
  table with brute-force cosine otherwise — stock op-sqlite builds take the
  fallback automatically. To enable `vec0` on device, bundle the sqlite-vec
  extension and call `loadExtension` before the store initializes.
- Embeddings are a deterministic hashing model today (`HashEmbedder`, 256
  dims). The recall path is embedder-agnostic: the planned upgrade is an
  EmbeddingGemma GGUF run through llama.rn's embedding API (see the note in
  `src/memory/embed.ts`).
- Degraded modes are normal, not errors: no op-sqlite (Expo Go) → chat
  works with MMKV-only state; offline → stale cached answers labeled
  "Cached results"; dim mismatch → keyword-only recall.
- Performance budgets live in `src/memory/budgets.test.ts` (recall over
  1000 chunks, 50-turn context build, 100-text batch embed). They guard
  against regressions on CI.

## Running

This app needs custom native modules (ExecuTorch, WebView), so it **cannot**
run in Expo Go. Use a dev client build:

```sh
npm install

# first time only, generates ios/ and android/ native projects
npx expo prebuild

# iOS (macOS + Xcode required)
npx expo run:ios

# Android
npx expo run:android
```

### Run on a connected Android device (Metro)

For day-to-day development you don't need to rebuild the native app every
time — start Metro and (re)launch the already-installed dev client against it.
`adb` ships with the Android SDK; on Windows it's usually at
`%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`.

```sh
# 1. Confirm the device is visible (accept the USB-debugging prompt on it)
adb devices

# 2. Start the Metro bundler (leave it running) — serves http://localhost:8081
cd app
npx expo start

# 3. In another terminal, let the device reach Metro over USB
adb -s <serial> reverse tcp:8081 tcp:8081

# 4. Launch the installed build (package id com.personalsmartai.app)
adb -s <serial> shell am start -n com.personalsmartai.app/.MainActivity
```

Notes:

- `<serial>` is the id from `adb devices` (e.g. `10BD9F2QZR000BM`); omit `-s`
  when only one device is attached.
- The app must already be a **dev-client** build installed on the device
  (`npx expo run:android` once, or install a debug APK) — Expo Go won't work,
  custom native modules are required.
- `adb reverse tcp:8081 tcp:8081` is what makes the phone find Metro on your
  machine; re-run it after reconnecting the device.
- Reload JS: press `r` in the Metro terminal, or shake the device / run
  `adb -s <serial> shell input keyevent 82` for the dev menu.
- Verify what's focused: `adb -s <serial> shell dumpsys activity activities | findstr ResumedActivity`.
- Metro logs stream to the terminal running `npx expo start`; watch them for
  bundle errors. Device-side crashes: `adb -s <serial> logcat`.

The first time a chat screen loads, the active model's weights (tens/hundreds
of MB) download from Hugging Face directly to the device and are cached —
there's a progress banner while that happens. No model weights are ever
committed to this repo.

## Building APKs

Debug APK — for device testing. Signed automatically with the debug key
and installable directly, but it loads its JS from Metro, so Metro must
be running and reachable (`adb reverse`, see above):

```sh
cd app
npx expo prebuild --platform android   # generates android/ (gitignored); rerun after native dependency changes
cd android
./gradlew assembleDebug --max-workers=1 -x lint   # gradlew.bat on Windows
# → app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Release APK — standalone, JS bundled at build time, no Metro needed.
`android/` is generated, so step 2 must be re-applied after every
`prebuild --clean`:

1. Generate a keystore once (keep it OUT of git):
   ```sh
   keytool -genkeypair -keystore <path>/release.keystore -alias personalsmartai \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
2. In `android/app/build.gradle`, add a `release` block under
   `signingConfigs` reading the keystore path + passwords from Gradle
   properties, and point the `release` build type at
   `signingConfigs.release`. (Property names and exact form are in
   [docs/android-build.md](../docs/android-build.md).)
3. Build and verify:
   ```sh
   cd app/android
   ./gradlew assembleRelease --max-workers=1 -x lint   # gradlew.bat on Windows
   # → app/build/outputs/apk/release/app-release.apk
   apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk
   aapt dump badging app/build/outputs/apk/release/app-release.apk | grep native-code
   ```

Build notes:

- `--max-workers=1`: the C++ compile (ExecuTorch, Reanimated, codegen)
  exhausts 16 GB RAM with more workers (`LLVM ERROR: out of memory`).
  Raise it only with headroom to spare.
- On Windows, keep `GRADLE_USER_HOME` short (e.g. `D:\gh`): deep cache
  paths break the native build (`ninja: Filename longer than 260
characters`). If you move it, delete stale `**/.cxx` dirs so CMake
  reconfigures with the new paths.
- `ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a` builds
  arm64-only (faster; matches most test devices). Drop it for universal
  APKs.
- Keep the `react-native-executorch` block in `package.json` as
  committed (`backends: [xnnpack]`, `features: [llm]`, `libs: [opencv,
phonemis]`) — the legacy C++ compiles TTS/vision sources
  unconditionally, so the libs must stay enabled.
- Play Store uploads need an AAB (`bundleRelease`), not an APK — same
  signing config; see [docs/android-build.md](../docs/android-build.md)
  for the toolchain setup, proxy config, bundle, and troubleshooting.

## Notes

- The DuckDuckGo search provider works by parsing DuckDuckGo's HTML results
  page (there's no official free web-search API). It's the zero-setup
  default; if it becomes unreliable, add your own Brave/Tavily key in
  Settings for a more robust source.
- `react-native-reanimated` (used for the chat animations — message entry,
  streaming cursor, animated buttons, the history drawer) and
  `react-native-executorch` both depend on `react-native-worklets`.
  `babel-preset-expo` auto-detects `react-native-worklets` and injects its
  Babel plugin itself — do **not** also add `react-native-worklets/plugin` to
  `babel.config.js` manually, it'll run twice.
- `react-native-reanimated@4.5.1` + `react-native-worklets@0.10.1`:
  the 0.10.x line is the only one satisfying all three peer ranges
  (reanimated wants `0.10.x`, `expo-modules-core` caps at `^0.10.0`,
  `react-native-executorch` wants `>=0.10.0 <0.13.0`). Check all three
  before bumping any of them.
- `package.json` has a `"react-native-executorch": { "backends": ["xnnpack"], "features": ["llm"] }`
  block. Without it, `react-native-executorch`'s postinstall step downloads
  native binaries for _every_ backend (CoreML, MLX, Vulkan) and _every_
  feature (vision, speech, OCR, etc.) — several hundred MB you don't need
  for a text-chat app. XNNPACK alone covers all three catalog models (LFM2.5,
  Gemma 4 e2b, Phi-4-mini) on both Android and iOS. Widen this list if you
  add vision/speech features or want CoreML/MLX acceleration on iOS later.
- If `npm install` needs to run somewhere without access to GitHub Releases
  (e.g. a locked-down CI sandbox), set `RNET_SKIP_DOWNLOAD=1` to skip that
  postinstall download entirely — useful for installing JS deps/type-checking
  without a real native build.
- The MMKV encryption key (`src/store/storage.ts`) lives in the OS keychain/
  keystore via `expo-secure-store`, generated once with
  `expo-crypto`'s `getRandomBytes` — never hardcoded, never stored alongside
  the data it encrypts. `expo-secure-store` is registered in `app.json`'s
  `plugins` (with `faceIDPermission: false`, since we don't gate storage
  behind biometrics) so `expo prebuild` applies its Android auto-backup
  exclusion — without that, the key could otherwise end up in a Google
  Drive backup outside the Keystore's protection.
