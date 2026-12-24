# Atomic Live Chat

**Chat offline on your phone. Search the web when you need a current answer.**

Atomic Live Chat runs language models directly on your device. Download a model
once or import a compatible GGUF file, then chat without an account or an
internet connection. Turn on web search to bring in recent information and
open cited sources in the built-in browser.

[**Download the signed APK (ARM64, 114.2 MB)**](https://github.com/pmdnawaz1/atomic-live-chat/releases/download/v1.0.0/atomic-live-chat-1.0.0-arm64-v8a.apk) · [Release notes and checksums](https://github.com/pmdnawaz1/atomic-live-chat/releases/tag/v1.0.0)

Requires Android 7.0+ with a 64-bit ARM operating system. GitHub downloads require repository access while the repository is private. Model weights download separately.

**Status** · Android is the primary development target. iOS still needs device
testing. PDF extraction currently works on Android only.

[Run on Android](#run-on-android) · [Privacy](#what-leaves-your-phone) · [Evaluate answers](#evaluate-answers) · [Documentation](docs/README.md)

## What you can do

- **Compare replies.** Edit a prompt, regenerate an answer, and switch between versions.
- **Ask about a file.** Attach text, extract text from images with on-device OCR, or ask about a PDF on Android.
- **Keep context.** Pin notes and retrieve relevant details from earlier conversations.
- **Choose a model.** Run a [catalog model](app/src/models/catalog.ts) with ExecuTorch or import a GGUF model with llama.rn.
- **Take your work with you.** Export a conversation as Markdown or PDF, or create a local backup.

## What leaves your phone

| Action | Data flow |
| --- | --- |
| Chat offline | The model generates replies on your phone. |
| Download a model | Your phone contacts the model host. Imported local files skip this step. |
| Search or open a citation | Your phone sends the query to the search provider and requests pages directly from websites. |
| Enable account sync | The configured server receives synced conversations, settings, and memory. The server operator can read this data. |
| Create a share link | Anyone with the link can read the shared snapshot. |

The [optional server](server/README.md) handles accounts, sync, and sharing.
It does not run models or proxy searches. Provider API keys stay in device
secure storage. **Backup files are unencrypted**, so store them somewhere private.

## Run on Android

Use Node.js 22 or newer, npm, JDK 17, and the [Android toolchain](docs/android-build.md).
Connect an Android phone with USB debugging enabled. The app uses native modules
and requires an Expo development build. Expo Go cannot run it.

From the repository root, run the following commands.

```sh
cd app
npm install
npx expo prebuild --platform android
npm run android
```

On first launch, choose a model and let the download finish. To verify offline
chat, enable airplane mode and send a message. Reconnect and enable search to
try a question that needs current sources.

See the [mobile guide](app/README.md) for Metro and device troubleshooting.
The [Android build guide](docs/android-build.md) covers signing, standalone APKs,
and Play Store bundles.

## Website

The [Next.js website](website/README.md) lives in `website/`. It includes the Android download page, feature comparison, FAQ, and privacy policy.

To enable links in the mobile app, copy
[app/.env.example](app/.env.example) to `app/.env.local` or set these variables
in the build environment.

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_WEBSITE_URL` | HTTPS address for the website |
| `EXPO_PUBLIC_PRIVACY_POLICY_URL` | Optional override for the default `<website>/privacy/` address |
| `EXPO_PUBLIC_CONTACT_EMAIL` | Support inbox for feedback |

Expo embeds these values in the app. Use public values only. Unconfigured
links stay hidden. Rebuild after changing production values.

## Evaluate answers

The [evaluation harness](app/scripts/eval/README.md) runs prompts against a
local llama.cpp server using the app's prompt assembly, grounding, and answer
checks. After starting the model server, run the benchmark from `app/`.

```sh
node scripts/eval/run.mjs --runs 3
```

Compare the reports in `app/scripts/eval/reports/` using the same model,
settings, and search fixtures. Review cited claims against the actual passages.
A valid citation number alone cannot establish that a source supports a claim.

The [Quality Lab](app/src/dev/quality/README.md) runs the same checks on device
in debug builds. The model benchmark runs separately from pull request CI.

## Contributing

Start with the [backlog](docs/backlog.md) and [architecture](docs/architecture.md).
For a bug report, include the device, OS, model, and steps to reproduce it.
Use synthetic examples and remove private messages, credentials, and backups.

Run checks from the package you changed after installing its dependencies.

| Directory | Checks |
| --- | --- |
| [app/](app/README.md) | `npm run typecheck && npm run lint && npm test -- --ci && npx prettier --check .` |
| [server/](server/README.md) | `npm run typecheck && npm test` |
| [website/](website/README.md) | `npm run lint && npm run build && npm test` (requires public website settings) |

[CI](.github/workflows/ci.yml) runs all three sets of checks on pushes and pull
requests. For changes to inference or retrieval, include a before-and-after
example and say which model and device you tested.
