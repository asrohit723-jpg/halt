#!/bin/sh
# Builds the Android APK locally (no Expo account) and publishes a download link.
#   npm run android:apk            (SKIP_BUILD=1 npm run android:apk uploads the last build again)
# Needs Java 17 and the Android SDK (docs/INSTALL-ANDROID.md). The APK is release-built for arm64
# phones, signed with the project's fixed key (so newer APKs install over older ones), and checks
# Halt's own update server for new JavaScript: after code changes, `npm run update:android` is
# enough. Build a new APK only after native changes, and raise "version" in app.json first.
set -eu
cd "$(dirname "$0")/.."
export JAVA_HOME=${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}
export ANDROID_HOME=${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}
export ANDROID_SDK_ROOT=$ANDROID_HOME
VERSION=$(node -p "require('./app.json').expo.version")

if [ "${SKIP_BUILD:-0}" != "1" ]; then
  echo "› Generating android/ from app.json"
  CI=1 npx expo prebuild --platform android >/dev/null
  echo "› Building the release APK (about 15 minutes the first time, 2–5 after)"
  (cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain >../android-build.log 2>&1) || {
    grep -E "What went wrong" -A6 android-build.log >&2
    echo "Build failed. Full log: android-build.log" >&2
    exit 1
  }
fi

mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk "dist/halt-$VERSION.apk"
echo "✓ dist/halt-$VERSION.apk ($(du -h "dist/halt-$VERSION.apk" | cut -f1))"
node --env-file=.env scripts/upload-apk.mjs "dist/halt-$VERSION.apk" "$VERSION"
