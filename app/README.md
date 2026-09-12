# Personal Smart AI (mobile)

React Native app: an on-device chat assistant with a built-in browser for
live web search, so answers stay grounded in current internet data instead
of a model's frozen training snapshot. See [`/docs/PLAN.md`](../PLAN.md) for
the full architecture and rationale.

## Stack

- Expo (dev-client / prebuild workflow — **not** Expo Go, custom native
  modules are required) + React Native 0.86 (New Architecture) + TypeScript
- `react-native-executorch` for on-device LLM inference (Core ML / XNNPACK /
  Vulkan / MLX backends, picked automatically per platform)
- `react-native-webview` for the in-app browser
- Keyless on-device DuckDuckGo search by default; optional user-supplied
  Brave/Tavily API key in Settings — every search call goes straight from the
  phone to the provider, never through a backend of ours
- Zustand + MMKV for local state/persistence (chats, settings, API keys all
  stay on-device), encrypted at rest with a key held in the OS keychain/
  keystore (`expo-secure-store`) — not just an on-device promise, an
  encrypted-on-device one

## Project layout

```
src/
  chat/         chat UI (message list, input, streaming)
  browser/      in-app WebView browser
  search/       search providers (DuckDuckGo/Brave/Tavily), grounding/RAG glue
  llm/          react-native-executorch wrapper (useAssistant hook)
  models/       model catalog + model picker screen
  personas/     system-prompt presets per use case
  settings/     persona/model/search-provider settings screen
  store/        zustand stores (chat threads, settings) backed by MMKV
  navigation/   bottom-tab navigator
  types/        shared TypeScript types
```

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

The first time a chat screen loads, the active model's weights (tens/hundreds
of MB) download from Hugging Face directly to the device and are cached —
there's a progress banner while that happens. No model weights are ever
committed to this repo.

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
- Reanimated 4.6+ wants `react-native-worklets@0.12.x`, but Expo SDK 57's
  `expo-modules-core` pins worklets to `^0.10.0`. We're on
  `react-native-reanimated@4.5.5` + `react-native-worklets@0.10.4`, which
  satisfies both that and `react-native-executorch`'s
  `>=0.10.0 <0.13.0` peer range. Don't bump reanimated past the 4.5.x line
  without also checking expo-modules-core's worklets peer range.
- `package.json` has a `"react-native-executorch": { "backends": ["xnnpack"], "features": ["llm"] }`
  block. Without it, `react-native-executorch`'s postinstall step downloads
  native binaries for *every* backend (CoreML, MLX, Vulkan) and *every*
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
