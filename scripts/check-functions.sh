#!/bin/sh
# Type-checks every Edge Function with Deno (no Docker needed).
set -e
cd "$(dirname "$0")/../supabase/functions"
DENO=${DENO:-deno}
command -v "$DENO" >/dev/null 2>&1 || DENO="npx -y deno@2.9.6"
$DENO check --no-lock _shared/*.ts */index.ts
