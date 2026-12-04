#!/bin/sh
# Copies the app's PUBLIC settings (EXPO_PUBLIC_* in .env) to the Expo project's "production"
# environment, so `npm run update` builds an update that can reach Supabase and Stripe.
# Only EXPO_PUBLIC_* values are sent: they are compiled into the app anyway. Server secrets
# (service role key, Stripe secret, AI keys, peppers) never leave this machine.
# Run again whenever you change an EXPO_PUBLIC_* value.
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "No .env file here." >&2; exit 1; }

sent=0
grep -E '^EXPO_PUBLIC_[A-Z0-9_]+=' .env | while IFS= read -r line; do
  name=${line%%=*}
  value=${line#*=}
  value=$(printf '%s' "$value" | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")
  case "$name" in
    EXPO_PUBLIC_DEMO_PASSWORD) continue ;; # no longer used by the app
  esac
  [ -n "$value" ] || { echo "skip  $name (empty)"; continue; }
  npx -y eas-cli@latest env:set production --name "$name" --value "$value" \
    --visibility plaintext --non-interactive >/dev/null
  echo "sent  $name"
done
echo "Done. Values are not printed. Check them at expo.dev → your project → Environment variables."
