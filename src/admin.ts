import type { ClaudeEnv as Env } from './claude';
import type { User } from './auth';
import { createKey } from './api';
import { page, h } from './ui';
import EXAMPLES from '../examples/public-examples.json';

// Two public examples: HRW's June 2025 release on M23 killings in Goma (coded, checked, analysed)
// and the African Commission's Communication 227/99 (coded as a precedent).
export async function loadExamples(env: Env, who: string) {
  const n = await env.DB.prepare('SELECT count(*) AS n FROM events').first<any>();
  if (n && n.n > 0) return false;
  const stmts = (EXAMPLES as string[]).map(sql => env.DB.prepare(sql));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  await env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, 'web', 'load_examples', 'examples', 'public').run();
  return true;
}

const SCOPES: Record<string, string> = {
  submit: 'Hand in sources only (field tools, forms)',
  read: 'Read records (dashboards, exports)',
  write: 'Read, ingest coded batches and save reviews (trusted systems)',
};

export async function adminPage(env: Env, u: User, org: string, newKey?: { key: string; label: string }) {
  const { results: keys } = await env.DB.prepare('SELECT key_hash, label, scope, created_at, revoked FROM api_keys ORDER BY created_at DESC').all<any>();
  const set = (v?: string) => v ? '<span class="badge b-approved">set</span>' : '<span class="badge b-rejected">not set</span>';
  return page('Administration', `
<h1>Administration</h1><p class="sub">Signed in as ${h(u.email)}.</p>
${newKey ? `<div class="card" role="status" style="background:var(--accent-bg)"><strong>New key for “${h(newKey.label)}”.</strong> Copy it now: it is shown only once.<p><code style="word-break:break-all;font-size:15px">${h(newKey.key)}</code></p></div>` : ''}

<h2>Settings</h2>
<p class="hint">These live in the Cloudflare dashboard (Workers → evidencedesk → Settings → Variables and Secrets), so updates never overwrite them.</p>
<table><tbody>
<tr><td>Organisation name</td><td>${h(org)}</td></tr>
<tr><td>Administrators</td><td>${h(env.ADMIN_EMAILS || '')}</td></tr>
<tr><td>Cloudflare Access check</td><td>${set(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD)}</td></tr>
<tr><td>Claude API key (secret)</td><td>${set(env.ANTHROPIC_API_KEY)}</td></tr>
<tr><td>Claude model</td><td>${h(env.CODER_MODEL || 'claude-opus-5-5')}</td></tr>
<tr><td>Code new sources automatically</td><td>${env.AUTO_CODE === 'false' ? 'off' : 'on'}</td></tr>
</tbody></table>

<h2>Example cases</h2>
<p class="hint">Two public examples you can explore and delete later: Human Rights Watch's June 2025 release on M23 killings in Goma, and the African Commission's decision in DR Congo v Burundi, Rwanda and Uganda. They load only into an empty workspace.</p>
<form method="post" action="/admin/examples"><button class="btn ghost">Load the example cases</button></form>

<h2>API keys</h2>
<p class="hint">For other software (KoboToolbox, forms, partner systems). Each key has one scope. Revoke a key as soon as it is no longer needed.</p>
<form method="post" action="/admin/keys" class="card">
 <label for="label">Who will use it</label><input id="label" name="label" required placeholder="e.g. Field form, Goma office">
 <label for="scope">What it can do</label><select id="scope" name="scope">${Object.entries(SCOPES).map(([k, v]) => `<option value="${k}">${h(v)}</option>`).join('')}</select>
 <p><button class="btn">Create key</button></p>
</form>
${keys.length ? `<table><thead><tr><th>Used by</th><th>Scope</th><th>Created</th><th></th></tr></thead><tbody>${keys.map(k => `<tr><td>${h(k.label)}</td><td>${h(k.scope)}</td><td>${h(k.created_at)}</td><td>${k.revoked ? '<span class="badge b-rejected">revoked</span>' : `<form method="post" action="/admin/keys/${h(k.key_hash)}/revoke"><button class="btn ghost">Revoke</button></form>`}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No keys yet.</p>'}`, '/admin', org);
}

export async function adminPost(req: Request, env: Env, u: User, p: string, org: string) {
  if (p === '/admin/keys') {
    const f = await req.formData();
    const label = String(f.get('label') || '').slice(0, 80) || 'unnamed';
    const scope = SCOPES[String(f.get('scope'))] ? String(f.get('scope')) : 'submit';
    const key = await createKey(env, label, scope);
    await env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(u.email, 'web', 'create_key', 'api_key', label, scope).run();
    return adminPage(env, u, org, { key, label });
  }
  if (p === '/admin/examples') {
    await loadExamples(env, u.email);
    return Response.redirect(new URL('/', req.url).toString(), 303);
  }
  const m = p.match(/^\/admin\/keys\/([0-9a-f]{64})\/revoke$/);
  if (m) {
    await env.DB.batch([
      env.DB.prepare('UPDATE api_keys SET revoked=1 WHERE key_hash=?').bind(m[1]),
      env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(u.email, 'web', 'revoke_key', 'api_key', m[1].slice(0, 12)),
    ]);
    return Response.redirect(new URL('/admin', req.url).toString(), 303);
  }
  return new Response('Not found', { status: 404 });
}
