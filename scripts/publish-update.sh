#!/bin/sh
# Publishes the current JavaScript and images as an over-the-air update to every installed
# Halt app on the "production" channel. Usage:  npm run update -- "What changed"
# Native changes (a new native package, app.json permissions, icons) need a new build instead:
# bump "version" in app.json, then rebuild and reinstall.
set -eu
cd "$(dirname "$0")/.."
msg=${1:-}
[ -n "$msg" ] || { echo 'Say what changed:  npm run update -- "Fix the pickup screen"' >&2; exit 1; }
grep -q '"url": "https://u.expo.dev/' app.json || {
  echo 'Updates are not set up yet. Run:  npx eas-cli@latest update:configure' >&2
  exit 1
}
npx -y eas-cli@latest update --channel production --environment production --message "$msg" --non-interactive
echo "Published. Installed apps download it the next time they open or come back to the foreground."
