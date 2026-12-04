#!/bin/sh
# Builds a Release copy of Halt and installs it on the iPhone plugged into this Mac, signed with
# the free Apple ID ("Personal Team") added in Xcode → Settings → Apple Accounts.
#   npm run ios:device
# Free-team installs expire after 7 days: plug in and run this again. Needs Developer Mode on the phone.
# APPLE_TEAM_ID and IPHONE_UDID can be set in the environment; otherwise they are detected.
set -eu
cd "$(dirname "$0")/.."
export LANG=en_US.UTF-8

TEAM=${APPLE_TEAM_ID:-$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null | awk '/teamID/ {gsub(/[ ;"]/,"",$3); print $3; exit}')}
[ -n "$TEAM" ] || { echo "No Apple ID in Xcode. Add one: Xcode → Settings → Apple Accounts." >&2; exit 1; }

UDID=${IPHONE_UDID:-$(xcrun devicectl list devices 2>/dev/null | awk '/physical/ && /iPhone|iPad/ && /connected|available/ {for(i=1;i<=NF;i++) if($i ~ /^[0-9A-F]{8}-[0-9A-F]{16}$/) {print $i; exit}}')}
[ -n "$UDID" ] || { echo "No iPhone found. Plug it in, unlock it and tap Trust." >&2; exit 1; }

echo "› Regenerating ios/ for a free Apple ID (no Push Notifications capability)"
HALT_FREE_SIGNING=1 CI=1 npx expo prebuild --platform ios >/dev/null

echo "› Building Release (5–10 minutes the first time)"
LOG=ios/build/device-build.log
mkdir -p ios/build
if ! xcodebuild -workspace ios/Halt.xcworkspace -scheme Halt -configuration Release \
  -destination "id=$UDID" -derivedDataPath ios/build -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic build >"$LOG" 2>&1; then
  grep -E " error:" "$LOG" | sort -u | head -10 >&2
  echo "Build failed. Full log: $LOG" >&2
  exit 1
fi

echo "› Installing on the iPhone"
xcrun devicectl device install app --device "$UDID" ios/build/Build/Products/Release-iphoneos/Halt.app >/dev/null
echo "✓ Installed. First time only: iPhone Settings → General → VPN & Device Management → your Apple ID → Trust."
