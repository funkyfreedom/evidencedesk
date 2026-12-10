// The Cloudflare edition. This file and cloudflare-access.ts are the only ones that know about
// Cloudflare: they hand the app a D1 database (DB), an R2 bucket (FILES), a queue (JOBS) and
// Cloudflare Access as the sign-in. Everything else is written against src/platform.ts.
import { app } from './app';
import { accessSignIn } from './cloudflare-access';

const host = (env: any) => Object.assign(Object.create(env), { SIGN_IN: accessSignIn });

export default {
  fetch: (req: Request, env: any) => app.fetch(req, host(env)),
  // One job at a time (see wrangler.jsonc). The queue itself gives up after its retries.
  async queue(batch: MessageBatch<any>, env: any) {
    for (const msg of batch.messages) {
      if ((await app.job(host(env), msg.body, msg.attempts || 1)) === 'retry') msg.retry({ delaySeconds: 30 }); else msg.ack();
    }
  },
};
