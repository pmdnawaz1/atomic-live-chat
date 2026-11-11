# Agent brief: Android manual probe pass

## Mission

Run the app on the attached Android device, execute the full manual test
pass, and bring back the probe report + failure evidence for review.
Do NOT change app behavior. If the pass uncovers a bug worth filing, add
it as the next backlog row (`docs/backlog.md`, Fn+1 with file:line
evidence) — don't fix it in this pass.

## Starting state (verified by the previous agent)

- Repo: `D:\pmdnawaz1\personal-smart-ai-code`, branch
  `fix/logical-flow-review` (pushed).
- Probes: 68-probe registry in `app/src/logging/probes.ts`, Quality Lab →
  Probes UI (counts + failing list + share/copy/clear).
- Device: vivo I2223 (arm64, Android 15), serial `10BD9F2QZR000BM`,
  attached via adb. (Two stale offline emulators also exist — always pass
  `-s 10BD9F2QZR000BM` explicitly.)
- APK: `app/android/app/build/outputs/apk/debug/app-debug.apk` (arm64
  debug, Expo dev-client — JS is served by Metro, so the APK shell can be
  older than the JS as long as no native dependency changed).
- Metro serves on port 8081; the device reaches it via
  `adb reverse tcp:8081 tcp:8081`.
- Full pass checklist: `app/src/logging/README.md` ("Running a full
  manual pass"). Environment notes: `docs/android-build.md`.

## Steps

1. `git pull`, verify branch `fix/logical-flow-review` and a clean tree.
2. Reinstall the APK (uninstall first on signature mismatch):
   `adb -s 10BD9F2QZR000BM install -r <apk path above>`.
3. `adb -s 10BD9F2QZR000BM reverse tcp:8081 tcp:8081`, then from `app/`:
   `npx expo start --dev-client --port 8081`. Wait for the bundle to
   be servable before launching the app.
4. Launch the app on the device, open Quality Lab → Probes → Clear, then
   run the 10-step pass in `app/src/logging/README.md`. Use a throwaway
   install for destructive steps (delete-all-chats) and a throwaway
   server account for register/delete.
5. Collect:
   a. The shared probe-report Markdown (Quality Lab → Probes → Share).
   b. `adb -s 10BD9F2QZR000BM logcat -d | grep probe` (last ~100 lines).
   c. Screenshots + repro steps for any crash, redbox, or visibly wrong UI.
6. Sanity-check the report before handing back: fired counts plausible?
   Every `ok=0` has an error detail? For each never-fired probe, judge:
   dead code, or a path the pass didn't reach?
7. Hand back: the full probe-report Markdown + your per-area verdict
   (working / broken / untestable + why) + any new backlog rows filed.

## Rules

- Never stop or kill processes you didn't start; never use the two
  offline emulators.
- Leave the device usable when done (app installed is fine); stop the
  Metro instance you started.
- Report honest negatives: "could not test X because Y" beats a guess.
- Keep every claim grounded: file:line for code, quoted lines for logs.
