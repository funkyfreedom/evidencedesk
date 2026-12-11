// Who is behind a request. The host says who signed in (see platform.ts); this file adds the
// rules that are the same everywhere: the public demo, local development, and who is an administrator.
import type { SignIn } from './platform';

export interface AuthEnv {
  SIGN_IN?: SignIn;            // supplied by the host; without it every request is refused
  ACCESS_TEAM_DOMAIN?: string; // Cloudflare edition, e.g. https://yourteam.cloudflareaccess.com
  ACCESS_AUD?: string;         // Cloudflare edition: the Access application's audience tag
  ADMIN_EMAILS?: string;       // comma-separated; admins approve batches and manage API keys
  DEV_MODE?: string;           // "true" only for local development
  DEV_USER?: string;
  DEMO_MODE?: string;          // "true": public, read-only demo, no sign-in
}

export type User = { email: string; admin: boolean; demo?: boolean; owner?: boolean; name?: string };
export const isOwner = (email: string, env: AuthEnv) => isAdmin(email, env);

const isAdmin = (email: string, env: AuthEnv) =>
  (env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

// Returns the signed-in user, or null when the request must be refused.
export async function currentUser(req: Request, env: AuthEnv): Promise<User | null> {
  if (env.DEMO_MODE === 'true') return { email: 'demo visitor', admin: false, demo: true };
  // Development mode skips sign-in, so it only ever works on the developer's own machine.
  if (env.DEV_MODE === 'true' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(req.url).hostname)) {
    const as = (req.headers.get('x-dev-user') || '').trim().toLowerCase();   // to test as someone else, locally
    return as ? { email: as, admin: isAdmin(as, env) } : { email: env.DEV_USER || 'developer', admin: true };
  }
  if (!env.SIGN_IN) return null; // no sign-in supplied: refuse everything
  try {
    const email = await env.SIGN_IN(req, env);
    return email ? { email, admin: isAdmin(email, env) } : null;
  } catch { return null; }
}
