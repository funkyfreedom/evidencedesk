// The people in this workspace: invitations, roles, suspending and removing, each person's own account page,
// and a daily limit for invited people. Owners are the administrators named in ADMIN_EMAILS: they always get in
// and can't be changed from inside the app. Removing someone ends their access only. What they handed in,
// approved or wrote stays, and the activity log keeps their name, because the record needs it.
import type { AIEnv as Env } from './ai';
import { isOwner, type User } from './auth';
import { page, h } from './ui';

const setting = async (env: Env, key: string) => (await env.DB.prepare('SELECT value FROM settings WHERE key=?').bind(key).first<{ value: string }>())?.value;
const save = (env: Env, key: string, value: string, who: string) => env.DB.prepare("INSERT INTO settings (key,value,updated_by) VALUES (?1,?2,?3) ON CONFLICT(key) DO UPDATE SET value=?2, updated_by=?3, updated_at=datetime('now')").bind(key, value, who);
const log = (env: Env, who: string, action: string, id: string, detail: string) => env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', action, 'member', id, detail);
const today = () => new Date().toISOString().slice(0, 10);
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

// On when an administrator turned it on, and also, until someone decides, as soon as anyone is on the list.
export const inviteOnly = async (env: Env) => {
  const v = await setting(env, 'invite_only');
  if (v) return v === 'on';
  return !!(await env.DB.prepare('SELECT 1 FROM members LIMIT 1').first());
};
export const dailyLimit = async (env: Env) => { const v = await setting(env, 'daily_limit'); const n = Number(v); return v === undefined || !Number.isFinite(n) || n < 0 ? 20 : n; };

// Who may come in, and with which role. Returns the person, or a reason to refuse.
export async function admit(env: Env, u: User): Promise<{ u: User } | { refuse: string }> {
  if (u.demo) return { u };
  const email = u.email.toLowerCase();
  const row = await env.DB.prepare('SELECT * FROM members WHERE email=?').bind(email).first<any>();
  if (row && (!row.last_seen || row.last_seen < new Date(Date.now() - 600_000).toISOString().replace('T', ' ').slice(0, 19)))
    await env.DB.prepare("UPDATE members SET last_seen=datetime('now') WHERE email=?").bind(email).run();
  if (isOwner(email, env)) return { u: { ...u, admin: true, owner: true, name: row?.name || undefined } };
  if (row) {
    if (row.status === 'suspended') return { refuse: 'Your access to this workspace is paused. Ask the person who invited you.' };
    if (row.until && row.until < today()) return { refuse: `Your access to this workspace ended on ${h(row.until)}. Ask the person who invited you if you need more time.` };
    return { u: { ...u, admin: row.role === 'admin', name: row.name || undefined } };
  }
  if (await inviteOnly(env)) return { refuse: `This workspace is open to invited people only, and ${h(email)} isn't on the list. If someone meant to invite you, ask them to add this address.` };
  return { u };
}

// How many more hand-ins or AI jobs this person may start today. Administrators have no limit.
export async function leftToday(env: Env, u: User, what: 'handins' | 'jobs') {
  if (u.admin) return Infinity;
  const limit = await dailyLimit(env);
  if (!limit) return Infinity;
  const sql = what === 'jobs' ? "SELECT count(*) AS n FROM jobs WHERE created_by=? AND created_at >= date('now')" : "SELECT count(*) AS n FROM sources WHERE created_by=? AND created_at >= date('now')";
  const n = (await env.DB.prepare(sql).bind(u.email).first<{ n: number }>())?.n || 0;
  return Math.max(0, limit - n);
}
export const limitPage = (org: string, what: 'handins' | 'jobs') => page('Daily limit reached', `<h1>That's the limit for today</h1><p>Invited people can ${what === 'jobs' ? 'start a set number of AI jobs' : 'hand in a set number of documents'} each day, so the workspace stays fair for everyone while it's being tested. The count starts again at midnight (UTC).</p><p><a href="/">Back home</a> · <a href="/account">Your account</a></p>`, '/', org);

// Everyone's own page: name, role, access, today's use, own activity, sign out.
export async function accountPage(env: Env, u: User, org: string, msg?: string | null) {
  const row = await env.DB.prepare('SELECT * FROM members WHERE email=?').bind(u.email.toLowerCase()).first<any>();
  const limit = await dailyLimit(env);
  const jobs = await leftToday(env, u, 'jobs'), hand = await leftToday(env, u, 'handins');
  const acts = (await env.DB.prepare('SELECT at, action, entity, detail FROM audit WHERE who=? ORDER BY at DESC LIMIT 25').bind(u.email).all<any>()).results;
  const role = u.owner ? 'Owner (an administrator named in the workspace settings)' : u.admin ? 'Administrator' : 'Member';
  return page('Your account', `
${msg === 'saved' ? '<div class="card" role="status" style="background:var(--accent-bg)">Saved.</div>' : ''}
<h1>Your account</h1>
<div class="card"><table><tbody>
<tr><th scope="row">Email</th><td>${h(u.email)}</td></tr>
<tr><th scope="row">Role</th><td>${role}</td></tr>
${row?.until ? `<tr><th scope="row">Access until</th><td>${h(row.until)}</td></tr>` : ''}
${row?.invited_by ? `<tr><th scope="row">Invited by</th><td>${h(row.invited_by)}, ${h(String(row.invited_at).slice(0, 10))}</td></tr>` : ''}
<tr><th scope="row">Today</th><td>${u.admin || !limit ? 'No daily limit for administrators.' : `${hand} of ${limit} hand-ins and ${jobs} of ${limit} AI jobs left today.`}</td></tr>
</tbody></table>
<form method="post" action="/account" style="margin-top:14px"><label for="nm">Your name, as colleagues see it</label><input id="nm" name="name" maxlength="80" value="${h(row?.name || u.name || '')}" placeholder="e.g. Amina B.">
<p><button class="btn ghost">Save</button></p></form>
<p><a class="btn ghost" href="/cdn-cgi/access/logout">Sign out</a></p></div>
<h2>What you did recently</h2>
${acts.length ? `<div style="overflow-x:auto"><table><thead><tr><th>When</th><th>Action</th><th>Detail</th></tr></thead><tbody>${acts.map((a: any) => `<tr><td><span class="hint">${h(a.at)}</span></td><td>${h(String(a.action).replace(/_/g, ' '))}</td><td>${h(String(a.detail || '').slice(0, 160))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">Nothing yet.</p>'}`, '/account', org);
}
export async function accountPost(req: Request, env: Env, u: User) {
  const f = await req.formData();
  const name = String(f.get('name') || '').trim().slice(0, 80);
  const email = u.email.toLowerCase();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO members (email,name,role,invited_by) VALUES (?1,?2,?3,'self') ON CONFLICT(email) DO UPDATE SET name=?2").bind(email, name || null, u.admin ? 'admin' : 'member'),
    log(env, u.email, 'member_name', email, `Name set to "${name}"`),
  ]);
  return Response.redirect(new URL('/account?msg=saved', req.url).toString(), 303);
}

// The administrators' page: who is in, invitations, roles, suspending, removing, and the two rules.
export async function membersPage(env: Env, u: User, org: string, msg?: string | null, host = '') {
  const rows = (await env.DB.prepare('SELECT m.*, (SELECT count(*) FROM sources s WHERE s.created_by=m.email) AS handins FROM members m ORDER BY m.status, m.role DESC, m.invited_at').all<any>()).results;
  const owners = (env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
  const people = rows.filter((r: any) => !owners.includes(r.email));
  const only = await inviteOnly(env), limit = await dailyLimit(env);
  const MSG: Record<string, string> = { invited: 'Invited. Send them the message below.', saved: 'Saved.', removed: 'Removed. What they made stays in the workspace.', self: "You can't change your own access here.", bad: 'Nothing was invited: check the email addresses.' };
  const btn = (email: string, action: string, label: string, cls = 'ghost') => `<form method="post" action="/admin/members" style="display:inline"><input type="hidden" name="action" value="${action}"><input type="hidden" name="email" value="${h(email)}"><button class="btn ${cls}">${label}</button></form>`;
  const status = (r: any) => r.status === 'suspended' ? '<span class="badge b-rejected">suspended</span>' : r.until && r.until < today() ? '<span class="badge b-rejected">ended</span>' : '<span class="badge b-approved">active</span>';
  const invite = `Hello,

I'd like your view on Evidence Desk, a prototype I'm testing for documenting human rights violations. I've given you access.

1. Open ${host || 'the workspace address'}
2. Sign in with this email address. You'll get a one-time code by email.

Please use public material only (published reports, press releases, court decisions). It's a test workspace. Tell me what helps, what's confusing and what's missing.

Thank you!`;
  return page('Members', `
<p class="hint"><a href="/admin">Admin</a> / Members</p>
${msg && MSG[msg] ? `<div class="card" role="status" style="background:var(--accent-bg)">${MSG[msg]}</div>` : ''}
<h1>Members</h1>
<p class="sub">Invite people, make them administrators, pause or remove their access. Removing someone ends their access only: what they handed in, approved or wrote stays, and the activity log keeps their name.</p>

<div class="card"><h2 style="margin-top:0">Invite</h2>
<form method="post" action="/admin/members"><input type="hidden" name="action" value="invite">
<label for="ie">Email addresses</label><textarea id="ie" name="emails" rows="3" required placeholder="one per line, or separated by commas"></textarea>
<div class="grid2"><div><label for="in">Name (optional, for one person)</label><input id="in" name="name" maxlength="80"></div>
<div><label for="iu">Access until (optional)</label><input id="iu" name="until" type="date" min="${today()}"></div></div>
<label for="ir">Role</label><select id="ir" name="role"><option value="member">Member: hands in, reads, runs the AI, within the daily limit</option><option value="admin">Administrator: also approves drafts, manages people, keys and the kill switch</option></select>
<p><button class="btn">Invite</button></p></form>
<details style="margin-top:6px"><summary>A message to send them</summary><textarea rows="11" readonly onclick="this.select()">${h(invite)}</textarea></details></div>

<h2>Who is in</h2>
<div style="overflow-x:auto"><table><thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Invited</th><th>Last seen</th><th></th></tr></thead><tbody>
${owners.map(e => `<tr><td>${h(e)}${e === u.email.toLowerCase() ? ' <span class="hint">(you)</span>' : ''}</td><td>Owner</td><td><span class="badge b-approved">active</span></td><td><span class="hint">in the settings (ADMIN_EMAILS)</span></td><td><span class="hint">${h(rows.find((r: any) => r.email === e)?.last_seen || '')}</span></td><td><span class="hint">Change in the settings</span></td></tr>`).join('')}
${people.map((r: any) => `<tr><td>${r.name ? `${h(r.name)}<br>` : ''}<span class="hint">${h(r.email)}</span>${r.handins ? `<br><span class="hint">${r.handins} hand-in(s)</span>` : ''}</td><td>${r.role === 'admin' ? 'Administrator' : 'Member'}</td><td>${status(r)}${r.until ? `<br><span class="hint">until ${h(r.until)}</span>` : ''}</td><td><span class="hint">${h(r.invited_by || '')}<br>${h(String(r.invited_at || '').slice(0, 10))}</span></td><td><span class="hint">${h(r.last_seen || 'not yet')}</span></td>
<td>${r.email === u.email.toLowerCase() ? '<span class="hint">you</span>' : `${r.role === 'admin' ? btn(r.email, 'member', 'Make member') : btn(r.email, 'admin', 'Make administrator')} ${r.status === 'suspended' ? btn(r.email, 'restore', 'Restore') : btn(r.email, 'suspend', 'Suspend')}
<details style="display:inline-block"><summary class="btn ghost" style="list-style:none">Remove…</summary><div style="margin-top:6px;max-width:260px"><p class="hint">Ends their access. What they made stays.</p>${btn(r.email, 'delete', 'Remove for good', 'bad')}</div></details>`}</td></tr>`).join('')}
</tbody></table></div>
${people.length ? '' : '<p class="hint">Nobody invited yet.</p>'}

<h2>Rules</h2>
<div class="card"><form method="post" action="/admin/members"><input type="hidden" name="action" value="rules">
<label style="display:flex;gap:8px;align-items:flex-start;font-weight:400"><input type="checkbox" name="invite_only" value="on" ${only ? 'checked' : ''} style="width:auto;margin-top:5px"> <span><strong>Invited people only.</strong> Only the people on this page and the owners get in. Anyone else who signs in sees a polite "not invited" page.</span></label>
<label for="dl" style="margin-top:12px">Daily limit for members</label><input id="dl" name="daily_limit" type="number" min="0" max="1000" value="${limit}" style="max-width:120px">
<p class="hint">How many documents each member may hand in, and how many AI jobs they may start, each day. 0 means no limit. Administrators have none.</p>
<p><button class="btn ghost">Save the rules</button></p></form>
<p class="hint">On Cloudflare, the sign-in page in front of the workspace (Cloudflare Access) must also let invited people through. The simplest set-up: let anyone sign in with a one-time code sent by email, and let this page decide who gets in. You set that once in Zero Trust, Access, Applications, under the workspace's policy.</p></div>`, '/admin', org);
}

export async function membersPost(req: Request, env: Env, u: User) {
  const f = await req.formData();
  const action = String(f.get('action') || '');
  const back = (m: string) => Response.redirect(new URL(`/admin/members?msg=${m}`, req.url).toString(), 303);
  if (action === 'invite') {
    const emails = [...new Set(String(f.get('emails') || '').split(/[\s,;]+/).map(e => e.trim().toLowerCase()).filter(Boolean))];
    if (!emails.length || emails.some(e => !EMAIL.test(e))) return back('bad');
    const role = f.get('role') === 'admin' ? 'admin' : 'member';
    const until = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get('until') || '')) ? String(f.get('until')) : null;
    const name = emails.length === 1 ? String(f.get('name') || '').trim().slice(0, 80) || null : null;
    const stmts = emails.flatMap(e => [
      env.DB.prepare("INSERT INTO members (email,name,role,until,invited_by) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(email) DO UPDATE SET role=?3, until=?4, status='active', name=coalesce(?2,name)").bind(e, name, role, until, u.email),
      log(env, u.email, 'invite', e, `Invited as ${role}${until ? ` until ${until}` : ''}`),
    ]);
    // The first invitation turns invite-only on, so the list starts working straight away
    if (!(await setting(env, 'invite_only'))) stmts.push(save(env, 'invite_only', 'on', u.email));
    await env.DB.batch(stmts);
    return back('invited');
  }
  if (action === 'rules') {
    const only = f.get('invite_only') === 'on' ? 'on' : 'off';
    const limit = String(Math.max(0, Math.min(1000, Math.floor(Number(f.get('daily_limit')) || 0))));
    await env.DB.batch([save(env, 'invite_only', only, u.email), save(env, 'daily_limit', limit, u.email), log(env, u.email, 'member_rules', 'workspace', `Invited people only: ${only}. Daily limit: ${limit === '0' ? 'none' : limit}`)]);
    return back('saved');
  }
  const email = String(f.get('email') || '').toLowerCase();
  if (email === u.email.toLowerCase()) return back('self');
  if (isOwner(email, env)) return back('self');
  const SQL: Record<string, [string, string]> = {
    admin: ["UPDATE members SET role='admin' WHERE email=?", 'Made an administrator'],
    member: ["UPDATE members SET role='member' WHERE email=?", 'Made a member'],
    suspend: ["UPDATE members SET status='suspended' WHERE email=?", 'Access suspended'],
    restore: ["UPDATE members SET status='active' WHERE email=?", 'Access restored'],
    delete: ['DELETE FROM members WHERE email=?', 'Removed. What they made stays'],
  };
  if (!SQL[action]) return back('saved');
  await env.DB.batch([env.DB.prepare(SQL[action][0]).bind(email), log(env, u.email, `member_${action}`, email, SQL[action][1])]);
  return back(action === 'delete' ? 'removed' : 'saved');
}
