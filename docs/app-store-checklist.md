# Mobile App Development & App Store Launch Checklist

This comprehensive checklist details the requirements and best practices for developing and launching your mobile application on both the **Google Play Store** and the **Apple App Store**.

---

## 1. Core Development & Technical Requirements

### Google Play Store
* **Target SDK Level:** Your app must target **Android 16 (API level 36) or higher** for new apps and updates.
* **Architecture:** Apps must provide **64-bit native libraries** in addition to 32-bit versions if they include native code.
* **Publishing Format:** Apps must be submitted using the **Android App Bundle (.aab)** format. Standard APKs are no longer accepted for new production releases.
* **App Stability:** Maintain a crash rate below **1.09%** and an App Not Responding (ANR) rate below **0.47%** to avoid falling into Google's "Bad Behavior" threshold, which lowers search visibility.

### Apple App Store
* **Target SDK Version:** Apps must be built using the **latest Xcode version** and target the latest iOS major release (e.g., iOS 19/20 depending on active Apple guidelines).
* **Architecture:** Must fully support **64-bit architecture** and run natively on Apple Silicon if configured for universal deployment.
* **Bitcode:** Note that Bitcode submission is deprecated; standard compiled binaries via Xcode are expected.
* **IPv6 Support:** Apps must support **IPv6-only networks** fully. If your app relies on hardcoded IPv4 addresses, it will be rejected.

---

## 2. Privacy, Security & Data Handling

### Google Play Store
* **Data Safety Section:** Complete a comprehensive declaration detailing what user data is collected, how it is processed, and whether it is shared with third parties.
* **Privacy Policy:** A valid, public URL to your privacy policy must be linked in the Play Console and accessible within the app itself.
* **Account Deletion Rule:** If your app allows users to create an account, you **must provide a way to delete the account and associated data** both from within the app and via a web URL.
* **Sensitive Permissions:** Minimize the use of sensitive permissions (e.g., Background Location, SMS, Call Logs). If used, you must submit a declaration form explaining why the feature is core to your app.

### Apple App Store
* **App Privacy Details (Nutrition Labels):** Declare all data collection, tracking practices, and third-party SDK data use in App Store Connect.
* **App Tracking Transparency (ATT):** You **must** implement the ATT framework and explicitly prompt the user for permission if you track them across other companies' apps and websites (common with ad SDKs).
* **Sign in with Apple:** If your app offers third-party social logins (like Google or Facebook), you **must** also offer **Sign in with Apple** as an equivalent option.
* **Account Deletion:** Apps offering account creation must allow users to **initiate deletion of their account entirely from within the app**.

---

## 3. Review Prep & Testing

### Google Play Store
* **Closed testing** for [personal accounts created after November 13, 2023](https://support.google.com/googleplay/android-developer/answer/14151465) requires at least **12 testers opted in continuously for 14 days** before applying for production access.
* **Credentials:** Provide a working demo username, password, and instructions in the Play Console if your app requires authentication.

### Apple App Store
* **App Store Review Guidelines (Rule 2.1):** Ensure your app is fully functional. Placeholder content, broken links, empty pages, or crashes will cause immediate rejection.
* **Reviewer Access:** Provide active credentials, access codes, or test hardware notes in App Store Connect.
* **TestFlight:** Utilize TestFlight for external beta testing to gather crash logs and ensure app stability before official review submission.

---

## 4. Account Setup & Financials

| Metric / Requirement | Google Play Store | Apple App Store |
| :--- | :--- | :--- |
| **Console Platform** | Google Play Console | App Store Connect |
| **Registration Fee** | **$25 USD (One-time fee)** | **$99 USD (Annual fee)** |
| **Verification Needed** | Government ID, Phone, D-U-N-S (for businesses) | D-U-N-S Number (strictly required for all organizations) |
| **Review Timelines** | Typically 3 to 7+ days (longer for new accounts) | Typically 24 to 48 hours |

---
*Disclaimer: This checklist reflects current app platform requirements as of 2026. Always consult the official Apple Developer and Google Play Console documentation before production launches.*

---

## How this project satisfies each item (tracked as we build)

| Item | Plan for this app |
|---|---|
| Android target SDK 36+ | Set via Expo config (`app.json` → `expo.android.targetSdkVersion`) once we reach the build-config milestone. |
| 64-bit native libs | Default for RN 0.86 + ExecuTorch/Hermes — no 32-bit-only native deps planned. |
| Android App Bundle (.aab) | EAS Build (or Gradle `bundleRelease`) produces `.aab` for production submissions; no raw APK uploads. |
| Crash/ANR thresholds | Keep native inference (ExecuTorch) work off the JS thread; no crash-reporter SDK (the privacy policy promises none) — use Play Console Android vitals aggregates before beta. |
| Latest Xcode / iOS target | Build via EAS/Xcode against the current iOS SDK at release time. |
| 64-bit + Apple Silicon | Default for RN 0.86; no legacy 32-bit dependencies. |
| No Bitcode | N/A — not used by current Xcode toolchains anyway. |
| IPv6-only networks | All networking (search providers, model downloads) uses standard HTTPS/fetch — no hardcoded IPv4. |
| Data Safety section / App Privacy labels | Because chat content, browsing, and search never touch our server (see project-plan.md §7), the declaration is short: sync data as implemented (email, threads, settings, memory) plus search-query sharing — see the privacy policy; match it at submission. |
| Privacy Policy URL | Implemented as a page (`website/src/app/privacy/page.tsx`); needs the real domain wired into `app/src/config.ts` and both consoles before submission. |
| Account deletion (in-app + web) | Shipped: in-app Settings deletion + server `/delete-account` page. Verify both on the release build. |
| Sensitive permissions | We don't plan to request Location/SMS/Call Log. Camera/mic only if a future feature needs them, each justified individually. |
| App Tracking Transparency | Not required unless we add ad SDKs or cross-app tracking — currently out of scope, so no ATT prompt needed. |
| Sign in with Apple | Only triggered if we add Google/Facebook login. If accounts ship with any third-party social login, Sign in with Apple ships alongside it, not after. |
| Google closed testing (12 testers / 14 days) | Plan for a closed testing track ahead of the intended production date, not the week before. |
| Apple Rule 2.1 (fully functional, no placeholders) | No screen ships to TestFlight/App Review with stub/placeholder content — model manager, browser, and chat must all be genuinely functional, not mocked, before submission. |
| Reviewer access / demo credentials | Prepare demo login (if accounts exist) and short reviewer notes explaining on-device model download flow, since first-run requires downloading a model. |
| TestFlight beta | Run an external TestFlight beta before submitting for review. |
