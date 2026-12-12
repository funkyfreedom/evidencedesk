import type { AIEnv as Env } from './ai';
import { aiConfig, aiMode, maxParts } from './ai';
import type { User } from './auth';
import { createKey } from './api';
import { auditLog, createCase } from './db';
import { page, h } from './ui';
import { precheckOn } from './precheck';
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
<h1>Administration</h1><p class="sub">Who can come in, which AIs are used, and a record of everything that happened here.</p>
<div class="next noprint">
 <a class="step" href="/admin/members"><span><strong>Members</strong><span class="d">Invite people, make them administrators, suspend or remove them.</span></span></a>
 <a class="step" href="/admin/ai"><span><strong>The two AIs</strong><span class="d">Which AI reads which documents, and whether both are ready.</span></span></a>
 <a class="step" href="/account"><span><strong>Your account</strong><span class="d">Signed in as ${h(u.email)}.</span></span></a>
</div>
${newKey ? `<div class="card" role="status" style="background:var(--accent-bg)"><strong>New key for “${h(newKey.label)}”.</strong> Copy it now: it is shown only once.<p><code style="word-break:break-all;font-size:15px">${h(newKey.key)}</code></p></div>` : ''}

<nav class="casetabs noprint" aria-label="Administration"><a href="#log">Activity log</a><a href="#aijobs">AI jobs</a><a href="#keys">API keys</a><a href="#examples">Example cases</a><a href="#settings">Technical settings</a></nav>

<h2 id="settings">Technical settings</h2>
<p class="hint">These live in the Cloudflare dashboard (Workers → evidencedesk → Settings → Variables and Secrets), so updates never overwrite them.</p>
<table><tbody>
<tr><td>Organisation name</td><td>${h(org)}</td></tr>
<tr><td>Owners (ADMIN_EMAILS)</td><td>${h(env.ADMIN_EMAILS || '')}</td></tr>
<tr><td>Members</td><td><a href="/admin/members">Invite, make administrators, suspend or remove</a></td></tr>
<tr><td>Cloudflare Access check</td><td>${set(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD)}</td></tr>
<tr><td>AI</td><td>Chosen for each document · <a href="/admin/ai">the two AIs</a></td></tr>
<tr><td>Main AI: provider, model (AI_PROVIDER, AI_MODEL)</td><td>${h(aiConfig(env, 'powerful').provider)} · ${h(aiConfig(env, 'powerful').model || 'not set')}</td></tr>
<tr><td>Main AI: address</td><td>${h(aiConfig(env, 'powerful').url || 'not set')}</td></tr>
<tr><td>Main AI: key (secret AI_API_KEY)</td><td>${set(env.AI_API_KEY || env.ANTHROPIC_API_KEY)}</td></tr>
<tr><td>Secure AI: provider, model (SECURE_AI_PROVIDER, SECURE_AI_MODEL)</td><td>${aiConfig(env, 'secure').set ? `${h(aiConfig(env, 'secure').provider)} · ${h(aiConfig(env, 'secure').model || 'not set')}` : 'not set up'}</td></tr>
<tr><td>Secure AI: address (SECURE_AI_BASE_URL)</td><td>${h(aiConfig(env, 'secure').url || 'not set')}</td></tr>
<tr><td>Secure AI: key (secret SECURE_AI_API_KEY)</td><td>${set(env.SECURE_AI_API_KEY)}</td></tr>
<tr><td>Lock to the secure AI (AI_LOCK)</td><td>${(env.AI_LOCK || '').toLowerCase().trim() === 'secure' ? 'on: only the secure AI is used' : 'off: set it to “secure” to switch the main AI off for good'}</td></tr>
<tr><td>Pre-check of each source before the AI reads it (PRECHECK)</td><td>${precheckOn(env) ? 'on: a source that seems to carry orders for an AI is held for an administrator' : (env as any).SCAN ? 'off: remove PRECHECK, or set it to “on”, to switch it back on' : 'not available on this host'}</td></tr>
<tr><td>Two-person rule: the person who hands a source in can't approve its draft (SECOND_REVIEWER)</td><td>${env.SECOND_REVIEWER === 'true' ? 'on' : 'off: set it to “true” to switch it on'}</td></tr>
<tr><td>Parts a long document is read in at the same time, at most (AI_PARTS)</td><td>${maxParts(env)}${maxParts(env) > 6 ? ': smaller parts, each shown the lines around it' : ': set 7 to 16 for a shorter wait with smaller parts'}${env.AI_SPLIT === 'off' ? ' (switched off: AI_SPLIT is “off”)' : ''}</td></tr>
<tr><td>The AI starts reading a document as soon as it is handed in (AUTO_CODE)</td><td>${env.AUTO_CODE === 'false' ? 'off: someone presses “Let the AI read it”' : 'on (set AUTO_CODE to "false" to switch it off)'}</td></tr>
</tbody></table>

<h2 id="examples">Example cases</h2>
<p class="hint">Two public examples you can review, explore and delete later: Human Rights Watch's June 2025 release on M23 killings in Goma, and the African Commission's decision in DR Congo v Burundi, Rwanda and Uganda. They load only into an empty workspace.</p>
<form method="post" action="/admin/examples"><button class="btn ghost">Load the example cases</button></form>

<h2 id="keys">API keys</h2>
<p class="hint">For other software (KoboToolbox, forms, partner systems). Each key has one scope. Revoke a key as soon as it is no longer needed.</p>
<form method="post" action="/admin/keys" class="card">
 <label for="label">Who will use it</label><input id="label" name="label" required placeholder="e.g. Field form, Goma office">
 <label for="scope">What it can do</label><select id="scope" name="scope">${Object.entries(SCOPES).map(([k, v]) => `<option value="${k}">${h(v)}</option>`).join('')}</select>
 <p><button class="btn">Create key</button></p>
</form>
${keys.length ? `<table><thead><tr><th>Used by</th><th>Scope</th><th>Created</th><th></th></tr></thead><tbody>${keys.map(k => `<tr><td>${h(k.label)}</td><td>${h(k.scope)}</td><td>${h(k.created_at)}</td><td>${k.revoked ? '<span class="badge b-rejected">revoked</span>' : `<form method="post" action="/admin/keys/${h(k.key_hash)}/revoke"><button class="btn ghost">Revoke</button></form>`}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No keys yet.</p>'}
<h2 id="aijobs">AI jobs and how long they took</h2>
<p class="hint">The time is almost all the AI model writing its answer. Compare models here after you change <code>AI_MODEL</code>.</p>
${jobs.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Started</th><th>Job</th><th>Result</th><th>Waited</th><th>Worked</th></tr></thead><tbody>${jobs.map((j: any) => `<tr><td>${h(j.created_at)}</td><td>${h(j.kind)}</td><td>${h(j.status)}${j.error ? `<br><span class="hint">${h(j.error)}</span>` : ''}</td><td>${j.wait ?? ''} s</td><td>${j.work == null ? '' : j.work >= 90 ? Math.round(j.work / 60) + ' min' : j.work + ' s'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">None yet.</p>'}
<h2 id="log">Activity log</h2>
<p class="hint">The last 300 actions: who handed in, coded, approved, dropped, withdrew or deleted what, and when (UTC). The log is kept in your database. It is deleted by the kill switch, which then leaves one line saying so.</p>
${log.length ? `<div style="overflow-x:auto"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>On</th><th>Detail</th></tr></thead><tbody>${log.map((l: any) => `<tr><td><span class="hint">${h(l.at)}</span></td><td>${h(l.who)}<br><span class="hint">${h(l.via || '')}</span></td><td>${h(String(l.action).replace(/_/g, ' '))}</td><td>${h(l.entity)}<br><span class="hint">${h(l.entity_id || '')}</span></td><td>${h(String(l.detail || '').slice(0, 300))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">Nothing yet.</p>'}`, '/admin', org);
}

// The two AIs. Each document says which one may read it; keys are never shown and never stored in the database.
export async function aiPage(env: Env, org: string, error = '') {
  const m = await aiMode(env);
  const main = aiConfig(env, 'powerful'), sec = aiConfig(env, 'secure');
  const set = (v?: string) => v ? 'set' : 'not set';
  const col = (c: typeof main) => `<td>${c.set ? `${h(c.provider)}<br>${h(c.model || 'no model set')}<br>${h(c.host || 'no address set')}<br>key ${set(c.key)}<br>${c.ready ? 'ready' : '<strong>not ready: something is missing</strong>'}` : 'not set up'}</td>`;
  const counts = await env.DB.prepare("SELECT sum(CASE WHEN ai_mode='secure' THEN 1 ELSE 0 END) AS s, sum(CASE WHEN ai_mode='powerful' THEN 1 ELSE 0 END) AS p, sum(CASE WHEN ai_mode IS NULL THEN 1 ELSE 0 END) AS o FROM sources").first<any>() || {};
  const older = Number(counts.o || 0);
  const box = m.locked ? `<p><strong>This workspace is locked to the secure AI</strong> (the setting AI_LOCK). Every document goes to it, and the choice at hand-in is hidden. To change that, remove AI_LOCK where your settings are kept.</p>`
    : !m.both ? `<p>Only one AI is set up, so every document goes to it. To add the second one, add these where your settings are kept (on Cloudflare: Workers, evidencedesk, Settings, Variables and Secrets):</p>
<ul><li><code>SECURE_AI_PROVIDER</code>: <code>custom</code>, or <code>mistral</code>, <code>openai</code>, <code>openrouter</code>, <code>gemini</code>, <code>anthropic</code></li>
<li><code>SECURE_AI_BASE_URL</code>: the address of the API, for <code>custom</code></li>
<li><code>SECURE_AI_MODEL</code>: the model name your provider gives you</li>
<li><code>SECURE_AI_API_KEY</code>, as a <strong>secret</strong>: the key. Add it yourself, and never paste it into a chat or an email.</li></ul>
<p class="hint">Once both are set up, everyone chooses an AI for each document they hand in, with the secure AI selected unless they change it.</p>`
    : `<p><strong>${Number(counts.s || 0)}</strong> document(s) set to the secure AI, <strong>${Number(counts.p || 0)}</strong> to the powerful AI.</p>
${older ? `<p><strong>${older} older document(s)</strong> were handed in before this choice existed. They go to the <strong>${m.mode}</strong> AI.</p>
${m.mode === 'secure' ? `<form method="post" action="/admin/ai"><input type="hidden" name="mode" value="powerful">
<label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="understood" value="1" style="width:auto;margin-top:5px" required> <span>These ${older} older documents are public or training material.</span></label>
<p style="margin-top:10px"><button class="btn ghost">Send the older documents to the powerful AI</button></p></form>`
    : `<form method="post" action="/admin/ai"><input type="hidden" name="mode" value="secure"><button class="btn ghost">Send the older documents to the secure AI</button></form>`}` : ''}`;
  return page('The two AIs', `
<p class="hint"><a href="/">Home</a> / <a href="/admin">Admin</a> / AI</p>
<h1>The two AIs</h1>
<p class="sub">A powerful AI for public and training material, and a secure one for sensitive material. Each has its own key.</p>
${error ? `<p role="alert" style="color:#b42318;font-weight:700">${h(error)}</p>` : ''}
<table><thead><tr><th></th><th>Powerful AI (main)</th><th>Secure AI</th></tr></thead><tbody>
<tr><th scope="row">Set up</th>${col(main)}${col(sec)}</tr>
</tbody></table>
<div class="card" style="margin-top:16px">${box}</div>
<h2>How the choice works</h2>
<ul>
<li><strong>Each document chooses at hand-in.</strong> The secure AI is selected unless the person picks the powerful one, which confirms the document is public material or for training. Anyone can change it later from the queue or the case page.</li>
<li><strong>Anything that reads several documents plays safe.</strong> A case narrative, a legal analysis, a submission or a grouping uses the secure AI as soon as one document behind it is set to secure. Coding a document in a case does the same, because the AI sees the case's events.</li>
<li><strong>A job waiting in line follows a change made since.</strong> A job already running finishes with the AI it started with.</li>
<li><strong>Every draft records which AI wrote it</strong>, and every choice and change is in the activity log with the person's name.</li>
<li><strong>“Secure” is your organisation's judgement.</strong> The app can't check who runs that AI or what they keep. It only sends your material to the address you set.</li>
<li><strong>It can't call back what was already sent.</strong> Text sent to an AI stays with that provider under its terms.</li>
<li><strong>To rule out mistakes</strong> in a workspace for sensitive casework, set <code>AI_LOCK</code> to <code>secure</code>. The choice then disappears and the main AI is never used.</li>
</ul>`, '/admin', org);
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
 <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" name="keys" value="1" checked style="width:auto"> Also switch off every API key and suspend every invited person</label>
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
  if (keys) stmts.push(env.DB.prepare('UPDATE api_keys SET revoked=1'), env.DB.prepare("UPDATE members SET status='suspended'"));
  stmts.push(env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'wipe', 'workspace', 'all', `${files} files deleted${keys ? ', API keys switched off, invited people suspended' : ''}`));
  await env.DB.batch(stmts);
}

export async function adminPost(req: Request, env: Env, u: User, p: string, org: string) {
  if (p === '/admin/wipe') {
    const f = await req.formData();
    if (String(f.get('confirm') || '').trim().toUpperCase() !== WIPE_PHRASE) return wipePage(env, org, `Nothing was deleted. Type ${WIPE_PHRASE} exactly to confirm.`);
    await wipeAll(env, u.email, f.get('keys') === '1');
    return Response.redirect(new URL('/?msg=wiped', req.url).toString(), 303);
  }
  if (p === '/admin/ai') {
    // The AI for documents handed in before each one had its own choice
    const f = await req.formData();
    const m = await aiMode(env);
    const to = f.get('mode') === 'powerful' ? 'powerful' : 'secure';
    if (m.locked) return aiPage(env, org, 'Nothing was changed. This workspace is locked to the secure AI.');
    if (!m.both) return aiPage(env, org, 'Nothing was changed. Only one AI is set up.');
    if (to === 'powerful' && f.get('understood') !== '1') return aiPage(env, org, 'Nothing was changed. Tick the box to confirm what the older documents are.');
    await env.DB.batch([
      env.DB.prepare("INSERT INTO settings (key,value,updated_by) VALUES ('ai_mode',?1,?2) ON CONFLICT(key) DO UPDATE SET value=?1, updated_by=?2, updated_at=datetime('now')").bind(to, u.email),
      env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(u.email, 'web', 'ai_mode', 'workspace', to, `Older documents (handed in before the choice per document) set to the ${to} AI`),
    ]);
    return Response.redirect(new URL('/admin/ai', req.url).toString(), 303);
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
