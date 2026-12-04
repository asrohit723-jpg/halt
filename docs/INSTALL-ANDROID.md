# Halt on Android: the APK and updates without reinstalling

No Expo account and no Google Play account are needed. The APK is built on this Mac. Updates come from Halt's own update server: the `app_update` Edge Function plus the public Supabase Storage bucket `app-updates`.

## Install on a phone

1. On the Android phone, open the download link (the address is in `dist/halt-apk-link.txt`, or scan `dist/halt-apk-qr.png` with the camera):
   `https://<project>.supabase.co/storage/v1/object/public/app-updates/apk/halt-latest.apk`
2. Tap the downloaded **halt-latest.apk**. Android asks to allow installs from this source (Chrome or Files): turn on **Allow from this source**, go back and tap **Install**.
3. If Play Protect warns that the app is unknown, tap **More details → Install anyway**. The APK is signed by us, not by Google Play.
4. Open **Halt** and sign in.

You can also copy `dist/halt-1.0.0.apk` to the phone by USB, Drive or a chat app and tap it.

## Updates: change the code, publish, the phone picks it up

```bash
npm run update:android -- "What changed"
```

This exports the JavaScript bundle and assets with the local `.env` and uploads them to the bucket. It also writes the manifest that `app_update` serves.

On the phone, the update arrives in two ways:

- **By itself.** The app checks every time it opens and when it comes back to the foreground. Once the new version has downloaded, a dark bar says **"A new version of Halt is ready"** with **Restart** and **Later**. If you tap Later, it loads the next time the app starts.
- **The in-app button.** **Profile → App version → Check for updates** downloads the update and restarts straight away. The line under the button shows which version is running.

Tested on an Android 15 emulator: a published text change showed the bar within seconds, and **Restart** loaded the new text without a reinstall.

### What needs a new APK instead

Native changes: a new package with native code, `app.json` permissions, plugins, the icon or splash, or an Expo SDK upgrade. For those:

1. Raise `"version"` in `app.json` (for example 1.0.0 → 1.0.1). Updates are matched by this runtime version, so older APKs never receive JavaScript they can't run.
2. `npm run android:apk` builds a new APK and replaces the download link.
3. Install it on the phone over the old one. The app and its data stay, because the signing key is the same.

## Building the APK (this Mac)

One-time setup, already done on this Mac:

```bash
brew install openjdk@17 && brew install --cask android-commandlinetools
```

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@17 ANDROID_HOME=/opt/homebrew/share/android-commandlinetools && sdkmanager --licenses && sdkmanager "platform-tools" "platforms;android-37.0" "build-tools;37.0.0" "ndk;27.1.12297006"
```

The `sdkmanager --licenses` step asks you to accept Google's Android SDK licences.

Build and publish the download link:

```bash
npm run android:apk
```

- **Time:** about 15 minutes the first time (Gradle downloads its dependencies), a few minutes after that.
- **Output:** `dist/halt-<version>.apk`, plus the link and QR code files.
- **Architecture:** arm64 only, which covers current phones and Apple-silicon emulators.
- **Signing:** with `android/app/debug.keystore` from the Expo template. That's fine for testing; a Play Store release would need its own upload key.

### Optional: test on an emulator

```bash
sdkmanager "emulator" "system-images;android-35;google_apis;arm64-v8a"
```

```bash
avdmanager create avd -n halt_test -k "system-images;android-35;google_apis;arm64-v8a" -d pixel_7
```

```bash
$ANDROID_HOME/emulator/emulator -avd halt_test
```

```bash
$ANDROID_HOME/platform-tools/adb install -r dist/halt-1.0.0.apk
```

## How it works

| Piece | Where |
| --- | --- |
| Update URL in the app | `app.config.js` builds `…/functions/v1/app_update` from `EXPO_PUBLIC_SUPABASE_URL` |
| Runtime version | `app.json` `runtimeVersion: { policy: "appVersion" }`, so 1.0.0 |
| Update server | `supabase/functions/app_update` (Expo Updates protocol v1, multipart manifest, 204 when nothing is published) |
| Files | bucket `app-updates`: `updates/assets/<md5>.<ext>` (shared, never change), `updates/android/1.0.0/<id>/…`, `updates/android/1.0.0/latest.json` |
| Publish | `scripts/publish-update.mjs` (`npm run update:android` / `update:ios`) |
| In-app UI | `src/lib/updates.tsx` (checks on open and on foreground, the Restart bar, Profile → Check for updates) |
| APK + link | `scripts/android-apk.sh`, `scripts/upload-apk.mjs`; the bucket limit is 50 MB per file |
