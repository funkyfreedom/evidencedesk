// The Cloudflare edition. This file and cloudflare-access.ts are the only ones that know about
// Cloudflare: they hand the app a D1 database (DB), an R2 bucket (FILES), a queue (JOBS),
// Cloudflare Access as the sign-in, and Workers AI for the pre-check. Everything else is written
// against src/platform.ts.
import { app } from './app';
import { accessSignIn } from './cloudflare-access';
import { PRECHECK_QUESTION } from './precheck';
import type { Scan } from './platform';

// The pre-check runs on Clef, a decision model hosted in the same Cloudflare account (Workers AI),
// so a source goes to no other company for it. Cloudflare lists the model as keeping no data.
const CLEF = '@cf/cloudflare/clef';
const scan = (env: any): Scan | undefined => {
  const body = (text: string) => ({ model: 'clef', state: text, questions: { addressed_to_ai: { type: 'noul', instructions: PRECHECK_QUESTION } } });
  const read = (r: any) => { const p = (r?.result ?? r)?.answers?.addressed_to_ai?.noul; return typeof p === 'number' ? { p, model: 'cloudflare/clef' } : null; };
  // Local development has no Workers AI: a stand-in answers instead (tests/mock-ai.js).
  if (env.DEV_MODE === 'true' && env.PRECHECK_TEST_URL) return async text => read(await (await fetch(env.PRECHECK_TEST_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(text)) })).json());
  if (!env.AI) return undefined;
  return async text => read(await env.AI.run(CLEF, body(text)));
};

const host = (env: any) => Object.assign(Object.create(env), { SIGN_IN: accessSignIn, SCAN: scan(env) });

export default {
  fetch: (req: Request, env: any) => app.fetch(req, host(env)),
  // One job at a time (see wrangler.jsonc). The queue itself gives up after its retries.
  async queue(batch: MessageBatch<any>, env: any) {
    for (const msg of batch.messages) {
      if ((await app.job(host(env), msg.body, msg.attempts || 1)) === 'retry') msg.retry({ delaySeconds: 30 }); else msg.ack();
    }
  },
};
