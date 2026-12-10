#!/bin/sh
# Is the app still portable? Two checks, run before every release.
# 1. Everything except the two Cloudflare files must compile against standard web types only.
# 2. No Cloudflare-only name may appear outside those two files.
set -e
cd "$(dirname "$0")/.."
npx tsc --noEmit -p tsconfig.portable.json
if grep -nE "D1Database|D1PreparedStatement|R2Bucket|R2Object|MessageBatch|ExecutionContext|Queue<|cf-access|CF_Authorization|cloudflare:|HTMLRewriter|request\.cf|caches\.default|waitUntil" src/*.ts | grep -vE "^src/cloudflare(-access)?\.ts:" | grep -vE "^src/[a-z]+\.ts:[0-9]+:\s*//"; then
  echo "FAIL: Cloudflare-only code outside src/cloudflare.ts and src/cloudflare-access.ts"; exit 1
fi
echo "ok   portable: the app compiles without Cloudflare types, and only 2 files name Cloudflare services"
