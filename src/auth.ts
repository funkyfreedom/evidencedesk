// Sign-in, checked twice.
// 1. Cloudflare Access sits in front of the site and lets in only approved emails.
// 2. The app itself verifies the signed token Access adds to every request
//    (Cf-Access-Jwt-Assertion): signature, audience, issuer and expiry.
//    So even a request that somehow reached the Worker without Access is refused.

export interface AuthEnv {
  ACCESS_TEAM_DOMAIN?: string; // e.g. https://yourteam.cloudflareaccess.com
  ACCESS_AUD?: string;         // the Access application's audience tag
  ADMIN_EMAILS?: string;       // comma-separated; admins approve batches and manage API keys
  DEV_MODE?: string;           // "true" only for local development
  DEV_USER?: string;
  DEMO_MODE?: string;          // "true": public, read-only demo, no sign-in
}

export type User = { email: string; admin: boolean; demo?: boolean };

let certCache: { at: number; keys: Record<string, CryptoKey> } | null = null;

async function keys(team: string) {
  if (certCache && Date.now() - certCache.at < 3600_000) return certCache.keys;
  const res = await fetch(`${team.replace(/\/$/, '')}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('Could not fetch Access signing keys');
  const { keys: jwks } = await res.json<any>();
  const out: Record<string, CryptoKey> = {};
  for (const k of jwks) out[k.kid] = await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  certCache = { at: Date.now(), keys: out };
  return out;
}

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

async function verifyAccessJwt(token: string, env: AuthEnv): Promise<string | null> {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  const header = JSON.parse(new TextDecoder().decode(b64url(h)));
  if (header.alg !== 'RS256') return null;
  const payload = JSON.parse(new TextDecoder().decode(b64url(p)));
  const key = (await keys(env.ACCESS_TEAM_DOMAIN!))[header.kid];
  if (!key) return null;
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) return null;
  if (payload.iss !== env.ACCESS_TEAM_DOMAIN!.replace(/\/$/, '')) return null;
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
  if (payload.nbf && payload.nbf * 1000 > Date.now() + 60000) return null;
  return payload.email || null;
}

const isAdmin = (email: string, env: AuthEnv) =>
  (env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

// Returns the signed-in user, or null when the request must be refused.
export async function currentUser(req: Request, env: AuthEnv): Promise<User | null> {
  if (env.DEMO_MODE === 'true') return { email: 'demo visitor', admin: false, demo: true };
  // Development mode skips sign-in, so it only ever works on the developer's own machine.
  if (env.DEV_MODE === 'true' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(req.url).hostname)) return { email: env.DEV_USER || 'developer', admin: true };
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null; // not configured: refuse everything
  const token = req.headers.get('cf-access-jwt-assertion') || (req.headers.get('cookie') || '').match(/CF_Authorization=([^;]+)/)?.[1];
  if (!token) return null;
  try {
    const email = await verifyAccessJwt(token, env);
    return email ? { email, admin: isAdmin(email, env) } : null;
  } catch { return null; }
}
