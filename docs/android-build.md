# Building the Android APK

This doc covers producing installable APKs from this repo. The app targets
`arm64-v8a`, `minSdk 24`, `compile/targetSdk 36`.

## One-time toolchain setup

Everything lives under `.toolchain/` (gitignored). Node 26, Temurin JDK 17,
Gradle 9.3.1, Android SDK (platforms + build-tools 35/36), NDK 27, CMake,
platform-tools (adb):

```sh
mkdir -p .toolchain/dl && cd .toolchain/dl
# Node 26 (pick latest v26 from https://nodejs.org/dist/index.json)
curl -sL -o node.tar.xz "https://nodejs.org/dist/v26.13.0/node-v26.13.0-linux-x64.tar.xz"
# Temurin JDK 17
curl -sL -o jdk.tar.gz "https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse"
# Android command-line tools + adb
curl -sL -o cmdtools.zip "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
curl -sL -o platform-tools.zip "https://dl.google.com/android/repository/platform-tools-latest-linux.zip"
cd ..
tar -xf dl/node.tar.xz && tar -xzf dl/jdk.tar.gz
mkdir -p android-sdk/cmdline-tools
unzip -q dl/cmdtools.zip -d android-sdk/cmdline-tools
mv android-sdk/cmdline-tools/cmdline-tools android-sdk/cmdline-tools/latest
unzip -q -o dl/platform-tools.zip -d android-sdk/
```

Then create `.toolchain/gradle-env.sh` (see the checked-in machine's copy for
the exact form, or write your own exports): it must set `JAVA_HOME`,
`ANDROID_HOME`/`ANDROID_SDK_ROOT`, `ANDROID_USER_HOME`, `GRADLE_USER_HOME`,
`npm_config_cache` (all under `.toolchain/`), extend `PATH` (node, gradle,
JDK, cmdline-tools, platform-tools), and write proxy settings to
`$GRADLE_USER_HOME/gradle.properties` if you are behind a proxy. Gradle and
the JDK ignore `http_proxy` env vars — proxy host/port must be in
`gradle.properties` as `systemProp.http(s).proxyHost/Port`.

Install SDK packages and accept licenses:

```sh
. .toolchain/gradle-env.sh
yes | sdkmanager --licenses > /dev/null
sdkmanager "platform-tools" "platforms;android-35" "platforms;android-36" \
  "build-tools;35.0.0" "build-tools;36.0.0" "ndk;27.0.12077973" "cmake;3.22.1"
```

Gradle itself: match `app/android/gradle/wrapper/gradle-wrapper.properties`
(`gradle-9.3.1-bin.zip` from `https://services.gradle.org/distributions/`),
unzipped to `.toolchain/gradle-9.3.1/`. If the wrapper's short timeout beats
your link, download it with curl and invoke `gradle` directly.

## App dependencies

```sh
. .toolchain/gradle-env.sh
cd app
npm install --no-audit --no-fund
npx expo install --fix        # REQUIRED: aligns Expo module versions; drift breaks the native Kotlin compile
node node_modules/react-native-executorch/scripts/download-libs.js  # native .so, if postinstall was skipped
```

Keep `app/package.json`'s `react-native-executorch` block as committed
(`backends: [xnnpack]`, `features: [llm]`, `libs: [opencv, phonemis]`):
the legacy C++ compiles TTS/vision sources unconditionally, so the libs must
stay enabled even though the app only uses LLM at runtime.

## Debug APK (installable, debug-signed)

```sh
. .toolchain/gradle-env.sh
cd app
npx expo prebuild --platform android   # generates android/ (gitignored)
cd android
gradle assembleDebug --max-workers=4 -x lint
# → app/build/outputs/apk/debug/app-debug.apk
.toolchain/android-sdk/platform-tools/adb install app/build/outputs/apk/debug/app-debug.apk
```

## Release APK (signed with your own key)

Expo applies `app/scripts/withReleaseSigning.js` on prebuild. For an existing
generated project, run `npx expo prebuild --platform android` from `app/` first.
Release builds require a PKCS12 upload key with alias `upload` and matching
store and key passwords. Keep the key and password outside the repo and
back them up securely. Reuse the registered key for subsequent uploads.

Set `PSAI_UPLOAD_STORE_FILE` to the absolute keystore path and
`PSAI_UPLOAD_PASSWORD` to its password. On the release workstation, load
the private environment file and build from `app/android/`.

```sh
. "$HOME/.android/personal-smart-ai/signing.env"
gradle :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk
```

## Release App Bundle (.aab)

Play Console requires `.aab` for new apps (APK stays fine for sideloading
and device testing). The same signing config from the Release APK section
applies; only the Gradle task and output change:

```sh
gradle :app:bundleRelease -PreactNativeArchitectures=arm64-v8a
jarsigner -verify app/build/outputs/bundle/release/app-release.aab
```

Output: `android\app\build\outputs\bundle\release\app-release.aab`. The
bundle carries every ABI in `reactNativeArchitectures` (Play generates
per-device APKs from it), so the arm64-only note above still applies.

To verify locally before upload, build installable APKs from the bundle
with [bundletool](https://github.com/google/bundletool/releases):

```powershell
java -jar bundletool.jar build-apks --bundle=app-release.aab --output=app.apks --mode=universal
java -jar bundletool.jar install-apks --apks=app.apks
```

Then upload the `.aab` to Play Console (internal testing track first).

## Troubleshooting

- **Plugin resolution failures behind a proxy**: the egress proxy port may
  rotate — regenerate `gradle.properties` from the live env (the env script
  does this) and retry. Gradle caches failed resolutions; if a failure
  persists after the network is fixed, delete the stale entry under
  `$GRADLE_USER_HOME/caches/modules-2/metadata-*/descriptors/<group>` or run
  once with `--refresh-dependencies`.
- **`expo-constants` Kotlin errors (`Unresolved reference`)**: Expo module
  version drift — run `npx expo install --fix` and rebuild.
- **`NDK not configured`**: install the exact side-by-side NDK the error
  names (`sdkmanager "ndk;27.0.12077973"`).
- **Executorch C++ link errors (`cv::*`, `phonemis/*`)**: the `libs` array in
  `app/package.json` must include both `opencv` and `phonemis`; re-run
  `download-libs.js` after changing it.
- **`Cannot mkdir .../.android` (adb)**: `HOME` may be read-only —
  `ANDROID_USER_HOME` under `.toolchain/` fixes it.
