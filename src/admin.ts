import type { AIEnv as Env } from './ai';
import { aiConfig } from './ai';
import type { User } from './auth';
import { createKey } from './api';
import { auditLog, createCase } from './db';
import { page, h } from './ui';
import EXAMPLES from '../examples/public-examples.json';

// Two public examples: HRW's June 2025 release on M23 killings in Goma (coded, checked, analysed)
// and the African Commission's Communication 227/99 (coded as a precedent).
export async function loadExamples(env: Env, who: string, approve = false) {
  const n = await env.DB.prepare('SELECT count(*) AS n FROM events').first<any>();
  if (n && n.n > 0) return false;
  const stmts = (EXAMPLES as string[]).map(sql => env.DB.prepare(sql));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  // In the public demo nobody can review, so the examples arrive approved. In a workspace they arrive as drafts to review.
  if (approve) await env.DB.batch([...['events', 'acts', 'actors', 'places', 'decisions'].map(t => env.DB.prepare(`UPDATE ${t} SET status='approved' WHERE status='draft'`)), env.DB.prepare("UPDATE batches SET status='approved', reviewed_by='demo-setup', reviewed_at=datetime('now') WHERE status='draft'")]);
  // Put the example events in two cases, so the case page (map, timeline, gaps, export) has something to show
  for (const [src, title, desc, period] of [
    ['src_648c4cc291', 'Goma, February 2025 (example)', 'Killings of civilians in Goma after M23 took the city, coded from a public Human Rights Watch release.', 'February 2025'],
    ['src_b8e0f58fea', 'Eastern DR Congo, 1998 to 1999 (example)', 'Facts found by the African Commission in Communication 227/99, DR Congo v Burundi, Rwanda and Uganda.', '1998 to 1999'],
  ]) {
    const caseId = await createCase(env, title, desc, who, { country: 'DR Congo', period });
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO case_events (case_id, event_id) SELECT ?, e.id FROM events e JOIN batches b ON b.id=e.batch_id WHERE b.source_id=?').bind(caseId, src),
      env.DB.prepare('UPDATE sources SET case_id=? WHERE id=?').bind(caseId, src),
    ]);
  }
  await env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, 'web', 'load_examples', 'examples', 'public').run();
  return true;
}

const SCOPES: Record<string, string> = {
  submit: 'Hand in sources only (field tools, forms)',
  read: 'Read records (dashboards, exports)',
  write: 'Read, ingest coded batches and save reviews (trusted systems)',
};

export async function adminPage(env: Env, u: User, org: string, newKey?: { key: string; label: string }) {
  const jobs = (await env.DB.prepare("SELECT kind, status, error, created_at, cast((julianday(started_at)-julianday(created_at))*86400 AS INTEGER) AS wait, cast((julianday(finished_at)-julianday(started_at))*86400 AS INTEGER) AS work FROM jobs ORDER BY created_at DESC LIMIT 25").all<any>()).results;
  const { results: keys } = await env.DB.prepare('SELECT key_hash, label, scope, created_at, revoked FROM api_keys ORDER BY created_at DESC').all<any>();
  const log = await auditLog(env);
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
<tr><td>AI provider (AI_PROVIDER)</td><td>${h(aiConfig(env).provider)}</td></tr>
<tr><td>AI model (AI_MODEL)</td><td>${h(aiConfig(env).model || 'not set')}</td></tr>
<tr><td>AI address</td><td>${h(aiConfig(env).url || 'not set')}</td></tr>
<tr><td>AI key (secret AI_API_KEY)</td><td>${set(env.AI_API_KEY || env.ANTHROPIC_API_KEY)}</td></tr>
<tr><td>Two-person rule: the person who hands a source in can't approve its draft (SECOND_REVIEWER)</td><td>${env.SECOND_REVIEWER === 'true' ? 'on' : 'off: set it to “true” to switch it on'}</td></tr>
<tr><td>Send new sources to the AI as soon as they are handed in (AUTO_CODE)</td><td>${env.AUTO_CODE === 'true' ? 'on' : 'off: someone clicks “Code now”'}</td></tr>
</tbody></table>

<h2>Example cases</h2>
<p class="hint">Two public examples you can review, explore and delete later: Human Rights Watch's June 2025 release on M23 killings in Goma, and the African Commission's decision in DR Congo v Burundi, Rwanda and Uganda. They load only into an empty workspace.</p>
<form method="post" action="/admin/examples"><button class="btn ghost">Load the example cases</button></form>

<h2>API keys</h2>
<p class="hint">For other software (KoboToolbox, forms, partner systems). Each key has one scope. Revoke a key as soon as it is no longer needed.</p>
<form method="post" action="/admin/keys" class="card">
 <label for="label">Who will use it</label><input id="label" name="label" required placeholder="e.g. Field form, Goma office">
 <label for="scope">What it can do</label><select id="scope" name="scope">${Object.entries(SCOPES).map(([k, v]) => `<option value="${k}">${h(v)}</option>`).join('')}</select>
 <p><button class="btn">Create key</button></p>
</form>
${keys.length ? `<table><thead><tr><th>Used by</th><th>Scope</th><th>Created</th><th></th></tr></thead><tbody>${keys.map(k => `<tr><td>${h(k.label)}</td><td>${h(k.scope)}</td><td>${h(k.created_at)}</td><td>${k.revoked ? '<span class="badge b-rejected">revoked</span>' : `<form method="post" action="/admin/keys/${h(k.key_hash)}/revoke"><button class="btn ghost">Revoke</button></form>`}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No keys yet.</p>'}
<h2 id="jobs">AI jobs and how long they took</h2>
<p class="hint">The time is almost all the AI model writing its answer. Compare models here after you change <code>AI_MODEL</code>.</p>
${jobs.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Started</th><th>Job</th><th>Result</th><th>Waited</th><th>Worked</th></tr></thead><tbody>${jobs.map((j: any) => `<tr><td>${h(j.created_at)}</td><td>${h(j.kind)}</td><td>${h(j.status)}${j.error ? `<br><span class="hint">${h(j.error)}</span>` : ''}</td><td>${j.wait ?? ''} s</td><td>${j.work == null ? '' : j.work >= 90 ? Math.round(j.work / 60) + ' min' : j.work + ' s'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">None yet.</p>'}
<h2 id="log">Activity log</h2>
<p class="hint">The last 300 actions: who handed in, coded, approved, dropped, withdrew or deleted what, and when (UTC). The log is kept in your database. It is deleted by the kill switch, which then leaves one line saying so.</p>
${log.length ? `<div style="overflow-x:auto"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>On</th><th>Detail</th></tr></thead><tbody>${log.map((l: any) => `<tr><td><span class="hint">${h(l.at)}</span></td><td>${h(l.who)}<br><span class="hint">${h(l.via || '')}</span></td><td>${h(String(l.action).replace(/_/g, ' '))}</td><td>${h(l.entity)}<br><span class="hint">${h(l.entity_id || '')}</span></td><td>${h(String(l.detail || '').slice(0, 300))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">Nothing yet.</p>'}`, '/admin', org);
}

// The kill switch: deletes every record and every file in one go.
const WIPE_PHRASE = 'DELETE EVERYTHING';
const DATA_TABLES = ['jobs', 'submissions', 'case_law', 'case_suggestions', 'case_narratives', 'case_legal_analyses', 'case_events', 'cases', 'search_index', 'evidence', 'participations', 'responses', 'case_reviews', 'narratives', 'legal_analyses',
  'decision_findings', 'decisions', 'acts', 'events', 'actors', 'places', 'batches', 'sources', 'audit'];

export async function wipePage(env: Env, org: string, error = '') {
  const c: any = await env.DB.prepare('SELECT (SELECT count(*) FROM sources) s, (SELECT count(*) FROM events) e, (SELECT count(*) FROM actors) a').first();
  return page('Delete everything', `
<p class="hint"><a href="/">Home</a> / Kill switch</p>
<h1>Delete everything</h1>
<div class="card" style="border-color:#b42318">
<p><strong>This deletes the whole workspace, at once and for good:</strong> ${c.s} sources and their uploaded files, ${c.e} cases, ${c.a} people and groups, every quote, review, narrative and legal analysis, and the activity log.</p>
<p>The workspace itself stays online and empty, ready to start again. Your sign-in and settings are kept.</p>
${error ? `<p role="alert" style="color:#b42318;font-weight:700">${h(error)}</p>` : ''}
<form method="post" action="/admin/wipe">
 <label for="confirm">To confirm, type <strong>${WIPE_PHRASE}</strong></label>
 <input id="confirm" name="confirm" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
 <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" name="keys" value="1" checked style="width:auto"> Also switch off every API key</label>
 <p style="margin-top:14px"><button class="btn bad">Delete everything now</button> <a href="/" class="btn ghost">Cancel</a></p>
</form>
</div>
<h2>What this can't reach</h2>
<ul>
<li><strong>Cloudflare's backups.</strong> Cloudflare keeps a restore point of the database for 30 days (Time Travel). Anyone who can sign in to your Cloudflare account could bring the records back in that time. To remove that too, delete the database itself in the Cloudflare dashboard, under D1.</li>
<li><strong>Copies outside the app.</strong> Printouts, downloaded PDFs, and copies in email or chat.</li>
<li><strong>Text already sent to the AI.</strong> Your AI provider's own terms apply to it.</li>
</ul>`, '/admin', org);
}

async function wipeAll(env: Env, who: string, keys: boolean) {
  // Files first: list and delete in pages of 1,000.
  let cursor: string | undefined; let files = 0;
  do {
    const list = await env.FILES.list({ cursor, limit: 1000 });
    if (list.objects.length) { await env.FILES.delete(list.objects.map(o => o.key)); files += list.objects.length; }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  const stmts = DATA_TABLES.map(t => env.DB.prepare(`DELETE FROM ${t}`));
  if (keys) stmts.push(env.DB.prepare('UPDATE api_keys SET revoked=1'));
  stmts.push(env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'wipe', 'workspace', 'all', `${files} files deleted${keys ? ', API keys switched off' : ''}`));
  await env.DB.batch(stmts);
}

export async function adminPost(req: Request, env: Env, u: User, p: string, org: string) {
  if (p === '/admin/wipe') {
    const f = await req.formData();
    if (String(f.get('confirm') || '').trim().toUpperCase() !== WIPE_PHRASE) return wipePage(env, org, `Nothing was deleted. Type ${WIPE_PHRASE} exactly to confirm.`);
    await wipeAll(env, u.email, f.get('keys') === '1');
    return Response.redirect(new URL('/?msg=wiped', req.url).toString(), 303);
  }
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
