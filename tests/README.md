# Consistency test

Checks that deleting, stopping, merging, withdrawing and the kill switch never leave the workspace broken:
no record pointing at something that is gone, no page that fails to open, no file left behind.

It runs against a local copy with a stand-in AI, so it costs nothing and touches no real data.

```sh
printf 'DEV_MODE=true\nDEV_USER=test@example.org\nADMIN_EMAILS=test@example.org\nAI_PROVIDER=custom\nAI_BASE_URL=http://localhost:8811\nAI_API_KEY=x\nAI_MODEL=mock\nPRECHECK_TEST_URL=http://localhost:8811/clef\n' > .dev.vars
node tests/mock-ai.js 1500 &        # the stand-in AI, answering after 1.5 s
sed '/"ai": {/d' wrangler.jsonc > .wrangler.test.jsonc   # local runs have no Workers AI; the stand-in answers the pre-check
rm -rf .wrangler/state && npx wrangler dev -c .wrangler.test.jsonc --port 8799 &
python3 tests/consistency.py        # prints ok or FAIL per step, exits 1 on any problem
```

Run it before every release. When a new feature can delete or move something, add a step and a check.

The stand-in AI speaks both dialects the app uses, plain and live. To test the Anthropic one, set `AI_PROVIDER=anthropic` in `.dev.vars` (keep `AI_BASE_URL`). `MOCK_BREAK=stream node tests/mock-ai.js` makes live answers break off, to check that the app asks again the plain way.

To test the switch between two AIs, start a second stand-in with `PORT=8812 node tests/mock-ai.js` and add `SECURE_AI_PROVIDER=custom`, `SECURE_AI_BASE_URL=http://localhost:8812`, `SECURE_AI_MODEL=mock2` and `SECURE_AI_API_KEY=x` to `.dev.vars`. Each draft's `via` shows which one wrote it.

## Portability check

`sh tests/portable.sh` checks that the app still compiles without Cloudflare types and that only `src/cloudflare.ts` and `src/cloudflare-access.ts` name Cloudflare services. Run it before every release. See `PORTING.md`.
