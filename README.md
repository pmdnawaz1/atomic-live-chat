<p align="center">
  <img src="website/src/app/icon.svg" width="84" height="84" alt="">
</p>

<h1 align="center">Atomic Live Chat</h1>

<p align="center">
  <strong>Offline AI chat for Android, with live web search when you need it.</strong><br>
  Run a model on your phone, ask questions about files, and check answers against linked sources.
</p>

<p align="center">
  <a href="https://github.com/pmdnawaz1/atomic-live-chat/releases/tag/v1.0.1"><img alt="Release 1.0.1" src="https://img.shields.io/badge/release-v1.0.1-0369a1"></a>
  <a href="#install-on-android"><img alt="Android 7.0 and later, ARM64" src="https://img.shields.io/badge/Android-7.0%2B%20%C2%B7%20ARM64-166534?logo=android&amp;logoColor=white"></a>
  <a href="#choose-a-model"><img alt="Models from the catalog or GGUF files" src="https://img.shields.io/badge/models-catalog%20%2B%20GGUF-334155"></a>
  <a href="https://github.com/pmdnawaz1/atomic-live-chat/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/pmdnawaz1/atomic-live-chat/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="https://github.com/pmdnawaz1/atomic-live-chat/releases/download/v1.0.1/atomic-live-chat-1.0.1-arm64-v8a.apk"><strong>Download APK · 113.9 MB</strong></a>
  &nbsp; · &nbsp; <a href="#choose-a-model">Models</a>
  &nbsp; · &nbsp; <a href="#privacy">Privacy</a>
  &nbsp; · &nbsp; <a href="#build-from-source">Build</a>
  &nbsp; · &nbsp; <a href="docs/README.md">Docs</a>
</p>

## Install on Android

1. Download the [signed APK](https://github.com/pmdnawaz1/atomic-live-chat/releases/download/v1.0.1/atomic-live-chat-1.0.1-arm64-v8a.apk) on a phone running **64-bit ARM Android 7.0 or later**. You can verify the file against [SHA256SUMS](https://github.com/pmdnawaz1/atomic-live-chat/releases/download/v1.0.1/SHA256SUMS).
2. Open the APK. If Android prompts you, allow installation from your browser for this install, then turn the permission back off.
3. Choose a model over Wi-Fi and keep the app open until the download finishes, or import a compatible GGUF file. Model weights are separate from the APK.

You can now chat in airplane mode without an account. GitHub downloads require repository access while the project is private.

[Release notes](https://github.com/pmdnawaz1/atomic-live-chat/releases/tag/v1.0.1) · [All releases](https://github.com/pmdnawaz1/atomic-live-chat/releases)

## Try it

| What you want to do | How to try it |
| --- | --- |
| Work offline | Attach a photo of a printed agenda and ask, “Which decisions do we need to make today?” Text extraction runs on the phone. |
| Check a current fact | Turn on **Search**, ask about a recent event, then open a numbered citation in the built-in browser. |
| Compare answers | Edit an earlier prompt or regenerate a reply. Switch between versions without losing the original branch. |
| Remember a preference | Pin “I prefer vegetarian meals” and ask for a dinner plan in a new conversation. |
| Take a chat elsewhere | Export a conversation as Markdown or PDF, or save a local backup for later restoration. |

**Platform status** · Android is the primary target. PDF text extraction is Android-only. Physical-device validation is still in progress, including iOS testing.

## Choose a model

Start with **LFM2.5 1.2B** if you're unsure. A larger model needs more memory, and the amount Android has available changes as other apps run.

| Model | Suggested use | Recommended device RAM |
| --- | --- | ---: |
| LFM2.5 1.2B · Liquid AI | Everyday questions and translation | 3 GB |
| Gemma 4 E2B · Google | Writing, editing, and study | 4 GB |
| Phi-4-mini · Microsoft | Code explanations and reasoning | 6 GB |

The [model catalog](app/src/models/catalog.ts) uses **ExecuTorch**. For your own **GGUF** files, the app uses [llama.rn](app/src/llm/llamaEngine.ts). Memory requirements depend on the model, quantization, and context length. Check each model's license before redistributing its weights.

## Privacy

Replies are generated on the phone. The optional [Fastify and PostgreSQL server](server/README.md) handles accounts, sync, and sharing. It does not run the model or proxy searches.

| When you… | What leaves the phone |
| --- | --- |
| Chat offline | No network request is needed to generate a reply. |
| Download a model | The phone requests model files from the host. Importing a local file skips this step. |
| Search the web | A query that may include earlier context goes to the search provider. Your phone requests pages directly from websites. |
| Enable sync | The server receives chats, settings, and memory. Synced data is **not end-to-end encrypted**. The server operator can read it. |
| Share a conversation | The server stores a snapshot. Anyone with the link can read it until you revoke it. |

Provider API keys stay in device secure storage and are excluded from sync and backups. **Backup files are unencrypted.** Store them somewhere private.

[Privacy policy source](website/src/app/privacy/page.tsx) · [Data flows](docs/architecture.md) · [Sync API](server/API_CONTRACT.md)

## Build from source

Use Node.js 22 or newer, npm, JDK 17, and the [Android toolchain](docs/android-build.md). Connect a phone with USB debugging enabled. The app requires a native development build because Expo Go lacks the inference modules.

```sh
git clone https://github.com/pmdnawaz1/atomic-live-chat.git
cd atomic-live-chat/app
npm install
npx expo prebuild --platform android
npm run android
```

The mobile app runs independently of the website and sync server. See the [mobile guide](app/README.md) for Metro troubleshooting and the [Android build guide](docs/android-build.md) for signing APKs and Play bundles.

## Website

The [Next.js site](website/README.md) includes the download page, APK verification, FAQ, and privacy policy. Its build can serve a verified copy of the APK to visitors without GitHub access.

For the app's Settings links, copy [app/.env.example](app/.env.example) to `app/.env.local` and set the public values below. Expo embeds them in the bundle. Keep credentials out of these variables.

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_WEBSITE_URL` | HTTPS address of the deployed site |
| `EXPO_PUBLIC_PRIVACY_POLICY_URL` | Optional override for `<website>/privacy/` |
| `EXPO_PUBLIC_CONTACT_EMAIL` | Support inbox for feedback |

Unconfigured links stay hidden. Rebuild the app after changing release values.

## Evaluate answers

The [evaluation harness](app/scripts/eval/README.md) uses the app's prompt assembly, search fixtures, and grading checks. Start the local llama.cpp server as described in the guide, then run the benchmark from `app/`.

```sh
node scripts/eval/run.mjs --runs 3
```

Compare reports in `app/scripts/eval/reports/` with the same model, sampling settings, and fixtures. Check whether each cited passage supports the claim beside it. A valid source number alone cannot establish that.

The [Quality Lab](app/src/dev/quality/README.md) runs the checks on a phone in debug builds. Model benchmarks run separately from [pull request CI](.github/workflows/ci.yml).

## Contributing

Browse the [backlog](docs/backlog.md) or [report a bug](https://github.com/pmdnawaz1/atomic-live-chat/issues/new). Include the phone, Android version, model, and a minimal example. Remove private messages, keys, and backups. For inference or retrieval changes, include before-and-after answers to the same prompt.

Run the checks in the directory you changed after installing its dependencies.

| Directory | Checks |
| --- | --- |
| [app/](app/README.md) | `npm run typecheck && npm run lint && npm test -- --ci && npx prettier --check .` |
| [server/](server/README.md) | `npm run typecheck && npm test` |
| [website/](website/README.md) | `npm run lint && npm run build && npm test` (requires public website settings) |
