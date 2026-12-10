// Sign-in for the Cloudflare edition, checked twice.
// 1. Cloudflare Access sits in front of the site and lets in only approved emails.
// 2. The app itself verifies the signed token Access adds to every request
//    (Cf-Access-Jwt-Assertion): signature, audience, issuer and expiry.
//    So even a request that somehow reached the Worker without Access is refused.
import type { SignIn } from './platform';

type AccessEnv = { ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string };

let certCache: { at: number; keys: Record<string, CryptoKey> } | null = null;

async function keys(team: string) {
  if (certCache && Date.now() - certCache.at < 3600_000) return certCache.keys;
  const res = await fetch(`${team.replace(/\/$/, '')}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('Could not fetch Access signing keys');
  const { keys: jwks } = (await res.json()) as any;
  const out: Record<string, CryptoKey> = {};
  for (const k of jwks) out[k.kid] = await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  certCache = { at: Date.now(), keys: out };
  return out;
}

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

async function verifyAccessJwt(token: string, env: AccessEnv): Promise<string | null> {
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

// The email of the person Access let in, or null when the request must be refused.
export const accessSignIn: SignIn = async (req, env: AccessEnv) => {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null; // not configured: refuse everything
  const token = req.headers.get('cf-access-jwt-assertion') || (req.headers.get('cookie') || '').match(/CF_Authorization=([^;]+)/)?.[1];
  if (!token) return null;
  return verifyAccessJwt(token, env);
};
