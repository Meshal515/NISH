# Isolated Android save gate (debug only, never part of a release APK)

Run only on a fresh, disposable emulator (API 34, google_apis, x86_64, Pixel 7, English). Use a clean checkout of the release candidate with the download patch already applied. Keep this directory outside the shipping app source set. No arm64 engine, user data, account or product secrets are used.

Prerequisites: Android SDK platform 36 and build tools with aapt, JDK required by the existing repository Gradle wrapper, Node 24 for stripTypeScriptTypes, python3, adb, one fresh emulator. From the repository root:

    ANDROID_SERIAL=emulator-5554 NISH_ISOLATED_EMULATOR=1 bash tools/nish/android-save-gate/check.sh beta

Run this script as an additional command in a fresh emulator runner, never instead of existing emulator, upgrade or stability checks. The script fails if dependencies, picker, digest, denial or handshake are absent. Do not publish this app. Throw away the emulator after this run.

The project rejects a mismatch in the two source inputs and two string resources. Adjust the explicit emulator serial to the actual dedicated emulator. The generated project uses a separate applicationId, hard-coded debug task, exact NishSave.java and variant constants parsed from Nish.java and make-beta.py. The existing TypeScript helper is type-stripped, not emulated. The test page is synthetic content intercepted locally for the exact engine origin. No server or JS/native interface is created; the dummy marker represents the existing Android WebView container. A test-only activity drives the production download object and reads only this run’s selected content URI to check SHA-256. The release app never reads the destination.

Required observations: a trusted main-frame channel, picker cancellation with no byte fetch, exact PDF bytes selected from Android DocumentsUI, a fresh activity/renderer launch before saving HTML with a BOM, a multi-chunk binary, zero bytes, and a denied source after selection. The page separately validates acknowledgement IDs and byte offsets including the empty file, and counts actual source requests. A cancellation and a denied response must not have a saved acknowledgement. No assertion is made that a third-party document provider always removes partial files. All must pass. No extra storage permission, no credentials, no accessibility-service grant and no root. Automation recognizes only the English or Arabic DocumentsUI Save button and a synthetic name.

Limits: this is a real WebView/SAF gate only when executed on Android. It does not run the bundled ARM engine, the actual React chat route, live provider generation, or guarantee arbitrary OEM/cloud storage providers. Exercise those on a separately staged ARM64 build. Never assume a green JVM mock, Android framework compile, host browser or screenshot proves this gate.
