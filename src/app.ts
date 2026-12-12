import * as D from './db';
import type { AIEnv as Env } from './ai';
import { codeSource, reviewCase, writeNarrative, analyseCase, PermanentError, MAX_PDF_MB, aiReady, aiMode, aiConfig, withAI, analyseCaseGroup, writeCaseNarrative, suggestCases, recheckSource, draftSubmission } from './ai';
import { exportCase } from './export';
import * as S from './submission';
import * as L from './law';
import { handleMcp } from './mcp';
import { handleApi } from './api';
import { ensureMigrated, SCHEMA_VERSION } from './migrate';
import { currentUser, type User } from './auth';
import { heldNotice, precheckBadge, release as releaseHeld } from './precheck';
import { adminPage, adminPost, aiPage, loadExamples, wipePage } from './admin';
import { admit, leftToday, limitPage, accountPage, accountPost, membersPage, membersPost } from './members';
import { page, h, badge, actLabel, who, quote, checksList, networkSvg, autoNarrative, savedNarrative, faviconSvg, legalSection, findingsTable, chips, safeUrl, setDemo, setAiBar, aiTag, aiPicker } from './ui';

const VERSION = '0.20.0';

// Security headers on every response
function secure(res: Response, isPublicAsset = false) {
  const r = new Response(res.body, res);
  const h = r.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'same-origin');
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (!h.has('content-security-policy')) h.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if (!isPublicAsset && !h.has('cache-control')) h.set('Cache-Control', 'no-store');
  return r;
}

const refuse = (title: string, body: string, status: number) =>
  new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font:16px/1.6 system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 20px;color:#14202e"><h1 style="font-size:24px">${title}</h1><p>${body}</p></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

async function enqueue(req: Request, env: Env, u: User, job: any, back: string) {
  if (!(await leftToday(env, u, 'jobs'))) return limitPage(env.ORG_NAME || 'Evidence Desk', 'jobs');
  if (!aiReady(await withAI(env, job))) return Response.redirect(new URL(back.replace(/msg=\w+/, 'msg=nokey'), req.url).toString(), 303);
  if (job.job === 'code') {
    // One job per source at a time: a second click while the AI is working does nothing
    const r = await env.DB.prepare("UPDATE sources SET queue_status='coding', queue_started=datetime('now') WHERE id=? AND queue_status<>'coding'").bind(job.id).run();
    if (!r.meta.changes) return Response.redirect(new URL(back, req.url).toString(), 303);
  }
  await track(env, job, back, u.email);
  await env.JOBS!.send(job);
  return Response.redirect(new URL(back, req.url).toString(), 303);
}
// Every background job gets a row, so the status bar on each page can show it running, finished or failed.
async function track(env: Env, job: any, back: string, who = '') {
  job.jid = D.newId('job');
  await env.DB.prepare('INSERT INTO jobs (id, kind, ref, target, created_by) VALUES (?,?,?,?,?)').bind(job.jid, job.job, String(job.id || ''), back.split('?')[0].split('#')[0] + (back.includes('#') ? '#' + back.split('#')[1] : ''), who || null).run();
}
// Sources of the same case are coded one after the other, so the second one sees what the first one found
// and adds to the same events instead of making duplicates. Everything else runs side by side.
async function codingTurn(env: Env, j: any) {
  const mine = `UPDATE jobs SET status='running', started_at=datetime('now') WHERE id=?1 AND NOT EXISTS (
    SELECT 1 FROM jobs o JOIN sources os ON os.id=o.ref JOIN sources me ON me.id=?2
    WHERE o.kind='code' AND o.status='running' AND o.id<>?1 AND o.started_at > datetime('now','-14 minutes') AND coalesce(os.case_id,'')=coalesce(me.case_id,''))`;
  for (let i = 0; i < 150; i++) {                       // up to about 12 minutes
    const r = await env.DB.prepare(mine).bind(j.jid, j.id).run();
    if (r.meta.changes) return;
    if (!(await env.DB.prepare('SELECT 1 FROM sources WHERE id=?').bind(j.id).first())) return; // deleted while waiting
    await new Promise(res => setTimeout(res, 5000));
  }
}
const jobMark = (env: Env, jid: string | undefined, status: string, error?: string) => jid
  ? env.DB.prepare(`UPDATE jobs SET status=?1, error=?2, started_at=coalesce(started_at, datetime('now')), finished_at=CASE WHEN ?1 IN ('done','failed') THEN datetime('now') END WHERE id=?3`).bind(status, error ? String(error).slice(0, 500) : null, jid).run().catch(() => {})
  : Promise.resolve();

export const app = {
  // One background job: the AI can take minutes on long reports, so the host runs it outside the request.
  // Returns 'done' when the job is finished or not worth repeating, 'retry' when the host should try again.
  async job(base: Env, j: any, attempts = 1): Promise<'done' | 'retry'> {
    await ensureMigrated(base.DB);
    // Which AI is read when the job starts, from the sources it reads: secure as soon as one is sensitive.
    const env = await withAI(base, j);
    try {
      if (j.job === 'code' && j.jid) await codingTurn(env, j); else await jobMark(env, j.jid, 'running');
      // What the AI is doing right now, shown in the status bar
      const note = j.jid ? (text: string) => { env.DB.prepare("UPDATE jobs SET progress=? WHERE id=? AND status='running'").bind(String(text).slice(0, 200), j.jid).run().catch(() => {}); } : undefined;
      if (j.job === 'code') await codeSource(env, j.id, note);
      if (j.job === 'review') await reviewCase(env, j.id, j.forum, note);
      if (j.job === 'narrative') await writeNarrative(env, j.id, note);
      if (j.job === 'legal') await analyseCase(env, j.id, j.forum, note);
      if (j.job === 'case_legal') await analyseCaseGroup(env, j.id, j.forum, note);
      if (j.job === 'case_narrative') await writeCaseNarrative(env, j.id, note);
      if (j.job === 'submission') await draftSubmission(env, j.id, j.forum, note);
      if (j.job === 'recheck') await recheckSource(env, j.id, j.who || 'system');
      if (j.job === 'suggest_cases') await suggestCases(env, j.id === 'all' ? 'all' : 'unsorted');
      await jobMark(env, j.jid, 'done');
      return 'done';
    } catch (e: any) {
      console.error(`Job ${j.job} ${j.id} failed: ${e?.message}`);
      // Retrying a rejected request or a bad file only repeats the error, so drop it.
      const last = e instanceof PermanentError || attempts >= 3;
      await jobMark(env, j.jid, last ? 'failed' : 'retrying', e?.message || 'It stopped without saying why.');
      return e instanceof PermanentError ? 'done' : 'retry';
    }
  },
  async fetch(req: Request, base: Env): Promise<Response> {
    let env = base;
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (p === '/favicon.svg') return secure(new Response(faviconSvg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' } }), true);
    if (p === '/health') return secure(Response.json({ ok: true, version: VERSION, schema: SCHEMA_VERSION }));
    await ensureMigrated(env.DB);
    const ai = await aiMode(env);
    env = Object.assign(Object.create(base), { AI_MODE_NOW: ai.mode });
    // Other software uses API keys on /api/v1 (Cloudflare Access lets this path through).
    if (p.startsWith('/api/v1/')) {
      if (env.DEMO_MODE === 'true') return secure(Response.json({ error: 'The demo has no API' }, { status: 404 }));
      return secure(await handleApi(req, env, p));
    }
    setDemo(env.DEMO_MODE === 'true');
    if (env.DEMO_MODE === 'true') await loadExamples(env, 'demo-setup', true);
    let u = await currentUser(req, env);
    // Invited people only, when that rule is on; suspended or ended access is refused here, on every request
    if (u) { const a = await admit(env, u); if ('refuse' in a) return secure(refuse('Not invited', a.refuse, 403)); u = a.u; }
    setAiBar(env.DEMO_MODE === 'true' ? null : { both: ai.both, locked: ai.locked, admin: !!u?.admin, secModel: aiConfig(env, 'secure').model || 'no model set', mainModel: aiConfig(env, 'powerful').model || 'no model set', oneModel: aiConfig(env).model || 'not set', fallback: ai.mode });
    if (!u) return secure(refuse('Sign-in required', 'This workspace is private. Open it through your organisation\'s sign-in link.', 403));
    // Changes must come from this site's own pages: a form on another site can't act with a signed-in person's session.
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.get('origin'), site = req.headers.get('sec-fetch-site');
      // Browsers set Sec-Fetch-Site themselves and a page can't fake it, so it decides. Origin is the fallback for older browsers.
      const ok = site ? (site === 'same-origin' || site === 'none') : origin && origin !== 'null' ? origin === url.origin : env.DEV_MODE === 'true';
      if (!ok) return secure(refuse('Request refused', 'This request did not come from the workspace itself. Go back, reload the page and try again.', 403));
    }
    if (u.demo && req.method !== 'GET') return secure(refuse('This is a read-only demo', 'Install your own copy to hand in sources and use the AI. <a href="/">Back to the demo</a>.', 403));
    try {
      return secure(await this.route(req, env, u, url, p));
    } catch (e: any) {
      // A mistake in a form (a bad link, a missing title) or a fault: say so on a normal page, never a blank error
      console.error(`${req.method} ${p} failed: ${e?.message}`);
      return secure(page('Something went wrong', `<h1>That didn't work</h1><p>${h(e?.message || 'Unknown error')}</p><p><a href="javascript:history.back()">Go back</a> · <a href="/">Home</a></p>`, p, env.ORG_NAME || 'Evidence Desk'));
    }
  },

  async route(req: Request, env: Env, u: User, url: URL, p: string): Promise<Response> {
    const user = u.email;
    const org = env.ORG_NAME || 'Evidence Desk';
    try {
      if (p === '/mcp') return env.MCP_ENABLED === 'true' ? handleMcp(req, env, user) : new Response('Not found', { status: 404 });
      if (p === '/account') return req.method === 'POST' ? accountPost(req, env, u) : accountPage(env, u, org, url.searchParams.get('msg'));
      if (p === '/admin' || p.startsWith('/admin/')) {
        if (!u.admin) return refuse('Admins only', 'Ask an administrator of this workspace.', 403);
        if (p === '/admin/members') return req.method === 'POST' ? membersPost(req, env, u) : membersPage(env, u, org, url.searchParams.get('msg'), url.origin);
        if (p === '/admin/wipe' && req.method !== 'POST') return wipePage(env, org);
        if (p === '/admin/ai' && req.method !== 'POST') return aiPage(env, org);
        return req.method === 'POST' ? adminPost(req, env, u, p, org) : adminPage(env, u, org);
      }
      if (p === '/') return home(env, org, url.searchParams.get('msg'), u.admin);
      if (p === '/upload') return req.method === 'POST' ? uploadPost(req, env, u) : uploadForm(org, undefined, await D.listCases(env), url.searchParams.get('case'));
      if (p === '/events') return eventsList(env, org, url.searchParams.get('case'));
      if (p === '/cases') {
        if (req.method === 'POST') { const f = await req.formData(); const id = await D.createCase(env, String(f.get('title') || 'Untitled case').slice(0, 200), String(f.get('description') || '').slice(0, 2000), user, { country: String(f.get('country') || '').slice(0, 120), period: String(f.get('period') || '').slice(0, 120) }); return Response.redirect(new URL(`/cases/${id}`, req.url).toString(), 303); }
        return casesList(env, org, url.searchParams.get('msg'));
      }
      let m;
      if ((m = p.match(/^\/events\/([\w]+)$/))) return casePage(env, m[1], org, url.searchParams.get('msg'), u.admin);
      if ((m = p.match(/^\/(events|acts)\/([\w]+)\/withdraw$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Reviewers only', 'Only an administrator can withdraw a record.', 403);
        const f = await req.formData(); const r = await D.withdraw(env, m[1] === 'events' ? 'event' : 'act', m[2], String(f.get('note') || '').slice(0, 1000), user);
        return Response.redirect(new URL(r ? `/events/${r.event_id}?msg=withdrawn${m[1] === 'acts' ? '#history' : ''}` : '/events', req.url).toString(), 303);
      }
      if ((m = p.match(/^\/batches\/([\w]+)\/items$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Reviewers only', 'Only an administrator can approve a batch.', 403);
        const f = await req.formData();
        await D.decideBatchItems(env, m[1], f.getAll('keep_event').map(String), f.getAll('keep_act').map(String), String(f.get('note') || '').slice(0, 1000), user);
        return Response.redirect(new URL(`/batches/${m[1]}?msg=approved`, req.url).toString(), 303);
      }
      if ((m = p.match(/^\/sources\/([\w]+)\/recode$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Reviewers only', 'Only an administrator can send a source back to the AI.', 403);
        const f = await req.formData(); const note = String(f.get('note') || '').trim().slice(0, 2000);
        if (!note) return Response.redirect(new URL('/', req.url).toString(), 303);
        await D.prepareRecode(env, m[1], note, user);
        return enqueue(req, env, u, { job: 'code', id: m[1] }, '/?msg=recode');
      }
      if ((m = p.match(/^\/cases\/([\w]+)\/submission$/)) && req.method === 'GET') return submissionPage(env, m[1], org, url.searchParams.get('forum'), url.searchParams.get('msg'));
      if ((m = p.match(/^\/cases\/([\w]+)\/submission$/)) && req.method === 'POST') {
        const form = await req.formData(); const f = S.forum(String(form.get('forum') || ''));
        if (!f || !(await D.getCase(env, m[1]))) return page('Not found', '<h1>Not found</h1>', '/cases', org);
        await S.saveAnswers(env, m[1], f, form, user);
        const back = `/cases/${m[1]}/submission?forum=${f.id}`;
        if (form.get('do') !== 'draft') return Response.redirect(new URL(`${back}&msg=subsaved`, req.url).toString(), 303);
        return enqueue(req, env, u, { job: 'submission', id: m[1], forum: f.id }, `${back}&msg=subdraft`);
      }
      if ((m = p.match(/^\/cases\/([\w]+)\/submission\.docx$/)) && req.method === 'GET') {
        const f = S.forum(url.searchParams.get('forum')); const g: any = f && await D.getCase(env, m[1]); const sub = g && await S.getSubmission(env, m[1], f!.id);
        if (!sub?.body) return page('Not found', '<h1>No draft yet</h1>', '/cases', org);
        const blob = await S.submissionDocx(f!, g.case, sub.answers, sub.body, await D.caseFiles(env, m[1]), g.sources, org);
        await env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(user, 'web', 'submission_download', 'case', m[1], f!.id).run();
        const name = `${f!.kind} - ${String(g.case.title).replace(/[^\p{L}\p{N} .-]+/gu, ' ').trim().slice(0, 60)} (draft).docx`;
        return new Response(blob, { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'content-disposition': `attachment; filename="draft-submission.docx"; filename*=UTF-8''${encodeURIComponent(name)}`, 'cache-control': 'no-store' } });
      }
      if ((m = p.match(/^\/cases\/([\w]+)\/export$/)) && req.method === 'GET') {
        if (u.demo) return refuse('Not in the demo', 'The export is switched off in the public demo. <a href="/">Back to the demo</a>.', 403);
        return (await exportCase(env, m[1], user, org, VERSION)) || page('Not found', '<h1>Case not found</h1>', '/cases', org);
      }
      if ((m = p.match(/^\/sources\/([\w]+)\/ai$/)) && req.method === 'POST') {
        const f = await req.formData();
        const to = f.get('mode') === 'powerful' ? 'powerful' : 'secure';
        const back = req.headers.get('referer') && new URL(req.headers.get('referer')!).origin === url.origin ? new URL(req.headers.get('referer')!).pathname : '/';
        const ai = await aiMode(env);
        if (!ai.both) return page('Nothing changed', `<h1>Nothing changed</h1><p>${ai.locked ? 'This workspace is locked to the secure AI.' : 'Only one AI is set up, so every document goes to it.'}</p><p><a href="${h(back)}">Go back</a></p>`, back, org);
        if (to === 'powerful' && f.get('public') !== '1') return page('Nothing changed', '<h1>Nothing changed</h1><p>Tick the box to confirm this is public material, or for training.</p><p><a href="javascript:history.back()">Go back</a></p>', back, org);
        const s = await env.DB.prepare('SELECT id,title,ai_mode FROM sources WHERE id=?').bind(m[1]).first<any>();
        if (!s) return page('Not found', '<h1>Document not found</h1>', back, org);
        await env.DB.batch([
          env.DB.prepare('UPDATE sources SET ai_mode=? WHERE id=?').bind(to, m[1]),
          env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(user, 'web', 'source_ai', 'source', m[1], `${String(s.title).slice(0, 120)}: set to the ${to} AI${to === 'powerful' ? ' (confirmed as public or training material)' : ''}`),
        ]);
        return Response.redirect(new URL(`${back}?msg=ai_${to}`, req.url).toString(), 303);
      }
      if ((m = p.match(/^\/sources\/([\w]+)\/recheck$/)) && req.method === 'POST') {
        // Reading a PDF takes a while, so it runs in the background when a job queue is there
        if (env.JOBS) { const job: any = { job: 'recheck', id: m[1], who: user }; await track(env, job, `/sources/${m[1]}/integrity`, user); await env.JOBS.send(job); } else await recheckSource(await withAI(env, { job: 'recheck', id: m[1] }), m[1], user);
        return Response.redirect(new URL(`/sources/${m[1]}/integrity?msg=recheck`, req.url).toString(), 303);
      }
      if ((m = p.match(/^\/actors\/([\w]+)\/(merge|unmerge)$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Reviewers only', 'Only an administrator can merge two entries.', 403);
        const f = await req.formData();
        if (m[2] === 'unmerge') { const a = await env.DB.prepare('SELECT merged_into FROM actors WHERE id=?').bind(m[1]).first<any>(); await D.unmergeActor(env, m[1], user); return Response.redirect(new URL(`/actors/${a?.merged_into || m[1]}?msg=unmerged`, req.url).toString(), 303); }
        const r = await D.mergeActors(env, m[1], String(f.get('into') || ''), String(f.get('note') || ''), user);
        return Response.redirect(new URL(`/actors/${r.into}?msg=merged`, req.url).toString(), 303);
      }
      if ((m = p.match(/^\/cases\/([\w]+)\/checklist$/))) return checklistPage(env, m[1], org);
      if ((m = p.match(/^\/sources\/([\w]+)\/integrity$/))) return integrityPage(env, m[1], org, url.searchParams.get('msg'));
      if (p === '/events/history') return historyPage(env, org);
      if ((m = p.match(/^\/events\/([\w]+)\/cases$/)) && req.method === 'POST') {
        const f = await req.formData(); let cid = String(f.get('case_id') || '');
        if (cid === '__new') cid = await D.createCase(env, String(f.get('new_case') || 'Untitled case').slice(0, 200), '', user);
        if (cid) await D.setCaseEvent(env, cid, m[1], f.get('remove') !== '1', user);
        const back = String(f.get('back') || ''); // only ever back to a page of this workspace
        return Response.redirect(new URL(/^\/(?![\/\\])/.test(back) ? back : `/events/${m[1]}`, req.url).toString(), 303);
      }
      if (p === '/cases/suggest') {
        if (req.method === 'POST') { const f = await req.formData().catch(() => new FormData()); return enqueue(req, env, u, { job: 'suggest_cases', id: f.get('scope') === 'all' ? 'all' : 'unsorted' }, '/cases/suggest?msg=suggest'); }
        return suggestPage(env, org, url.searchParams.get('msg'));
      }
      if (p === '/cases/suggest/apply' && req.method === 'POST') return suggestApply(req, env, user);
      if (p === '/cases/suggest/dismiss' && req.method === 'POST') { const f = await req.formData(); await D.closeCaseSuggestion(env, String(f.get('sid')), 'dismissed'); return Response.redirect(new URL('/cases#unsorted', req.url).toString(), 303); }
      if ((m = p.match(/^\/cases\/([\w]+)\/narrative$/)) && req.method === 'POST') return enqueue(req, env, u, { job: 'case_narrative', id: m[1] }, `/cases/${m[1]}?msg=narrative#narrative`);
      if ((m = p.match(/^\/cases\/([\w]+)\/edit$/)) && req.method === 'POST') { const f = await req.formData(); await D.updateCase(env, m[1], { title: String(f.get('title') || 'Untitled case').slice(0, 200), description: String(f.get('description') || '').slice(0, 2000), country: String(f.get('country') || '').slice(0, 120), period: String(f.get('period') || '').slice(0, 120) }, user); return Response.redirect(new URL(`/cases/${m[1]}`, req.url).toString(), 303); }
      if ((m = p.match(/^\/sources\/([\w]+)\/case$/)) && req.method === 'POST') {
        const f = await req.formData(); let cid = String(f.get('case_id') || '');
        if (cid === '__new') cid = String(f.get('new_case') || '').trim() ? await D.createCase(env, String(f.get('new_case')).slice(0, 200), '', user) : '';
        if (cid) await D.fileSource(env, m[1], cid, user);
        return Response.redirect(new URL(cid ? `/cases/${cid}` : '/cases#unsorted', req.url).toString(), 303);
      }
      if ((m = p.match(/^\/cases\/([\w]+)\/legal$/)) && req.method === 'POST') return enqueue(req, env, u, { job: 'case_legal', id: m[1], forum: String((await req.formData().catch(() => new FormData())).get('forum') || '') }, `/cases/${m[1]}?msg=legal`);
      if ((m = p.match(/^\/cases\/([\w]+)$/))) return caseGroupPage(env, m[1], org, u.admin, url.searchParams.get('msg'));
      if ((m = p.match(/^\/cases\/([\w]+)\/delete$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Administrators only', 'Only an administrator can delete a case.', 403);
        await D.deleteCase(env, m[1], user); return Response.redirect(new URL('/cases', req.url).toString(), 303);
      }
      if ((m = p.match(/^\/events\/([\w]+)\/(review|narrative|legal)$/)) && req.method === 'POST' && !(await env.DB.prepare("SELECT 1 FROM events WHERE id=? AND status='approved'").bind(m[1]).first())) return Response.redirect(new URL(`/events/${m[1]}?msg=notapproved`, req.url).toString(), 303);
      if ((m = p.match(/^\/events\/([\w]+)\/(review|narrative|legal)$/)) && req.method === 'POST') return enqueue(req, env, u, { job: m[2], id: m[1], forum: String((await req.formData().catch(() => new FormData())).get('forum') || '') }, `/events/${m[1]}?msg=${m[2]}`);
      if ((m = p.match(/^\/queue\/([\w]+)\/code$/)) && req.method === 'POST') return enqueue(req, env, u, { job: 'code', id: m[1] }, '/?msg=code');
      if ((m = p.match(/^\/queue\/([\w]+)\/release$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Administrators only', 'Only an administrator can send a held source to the AI.', 403);
        if (!await releaseHeld(env, m[1], user)) return Response.redirect(new URL('/', req.url).toString(), 303);
        return enqueue(req, env, u, { job: 'code', id: m[1] }, '/?msg=code');
      }
      if ((m = p.match(/^\/queue\/([\w]+)\/stop$/)) && req.method === 'POST') { await D.stopCoding(env, m[1], user); return Response.redirect(new URL('/?msg=stopped', req.url).toString(), 303); }
      if ((m = p.match(/^\/sources\/([\w]+)\/delete$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Administrators only', 'Only an administrator can delete a source.', 403);
        await D.deleteSource(env, m[1], user); return Response.redirect(new URL('/?msg=deleted', req.url).toString(), 303);
      }
      if ((m = p.match(/^\/batches\/([\w]+)\/case$/)) && req.method === 'POST') {
        const f = await req.formData(); let cid = String(f.get('case_id') || '');
        if (cid === '__new') cid = String(f.get('new_case') || '').trim() ? await D.createCase(env, String(f.get('new_case')).slice(0, 200), '', user) : '';
        const b: any = await D.getBatch(env, m[1]);
        if (cid && b) { for (const cf of b.events) await D.setCaseEvent(env, cid, cf.event.id, true, user); await env.DB.prepare('UPDATE sources SET case_id=coalesce(case_id, ?) WHERE id=?').bind(cid, b.batch.source_id).run(); }
        return Response.redirect(new URL(cid ? `/cases/${cid}` : `/batches/${m[1]}`, req.url).toString(), 303);
      }
      if ((m = p.match(/^\/batches\/([\w]+)$/)) && req.method === 'GET') return batchPage(env, m[1], org, u.admin, url.searchParams.get('msg'), user);
      if ((m = p.match(/^\/batches\/([\w]+)$/))) {
        if (req.method === 'POST' && !u.admin) return refuse('Reviewers only', 'Only an administrator can approve or reject a batch.', 403);
        return req.method === 'POST' ? batchDecide(req, env, m[1], user) : batchPage(env, m[1], org, u.admin, url.searchParams.get('msg'), user);
      }
      if (p === '/law') {
        if (req.method === 'POST') {
          if (!u.admin) return refuse('Administrators only', 'Only an administrator can change which law this workspace uses.', 403);
          await L.setSelection(env, (await req.formData()).getAll('on').map(String), user);
          return Response.redirect(new URL('/law?msg=lawsaved', req.url).toString(), 303);
        }
        return lawPage(env, org, u.admin, url.searchParams.get('msg'));
      }
      if ((m = p.match(/^\/law\/([\w-]+)$/))) return instrumentPage(m[1], org);
      if ((m = p.match(/^\/cases\/([\w]+)\/law$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Administrators only', 'Only an administrator can change which law applies to a case.', 403);
        const f = await req.formData();
        await L.setCaseSelection(env, m[1], f.get('reset') === '1' ? [] : f.getAll('on').map(String), user);
        return Response.redirect(new URL(`/cases/${m[1]}?msg=lawsaved#legal`, req.url).toString(), 303);
      }
      if (p === '/actors') return actorsList(env, org);
      if (p === '/decisions') return decisionsList(env, org);
      if ((m = p.match(/^\/decisions\/([\w]+)$/))) return decisionPage(env, m[1], org);
      if ((m = p.match(/^\/actors\/([\w]+)$/))) return actorPage(env, m[1], org, u.admin, url.searchParams.get('msg'));
      if (p === '/search') return searchPage(env, url.searchParams.get('q') || '', org);
      if ((m = p.match(/^\/files\/(.+)$/))) return file(env, decodeURIComponent(m[1]));
      if (p === '/jobs.json') {
        // What is running in the background right now, what just finished, and what failed in the last 10 minutes
        const rows = u.demo ? [] : (await env.DB.prepare(`SELECT id, kind, target, status, error, CASE WHEN status='running' THEN progress END AS progress, cast((julianday('now') - julianday(created_at)) * 86400 AS INTEGER) AS secs FROM jobs
          WHERE (status IN ('queued','running','retrying') AND created_at > datetime('now','-25 minutes')) OR (status='failed' AND finished_at > datetime('now','-10 minutes')) OR (status='done' AND finished_at > datetime('now','-30 seconds')) ORDER BY created_at`).all<any>()).results;
        return Response.json({ jobs: rows }, { headers: { 'cache-control': 'no-store' } });
      }
      if (p === '/help') return helpPage(org, env.SECOND_REVIEWER === 'true');
      if (p === '/accessibility') return page('Accessibility statement', accessibility, p, org);
      return page('Not found', '<h1>Page not found</h1><p><a href="/">Back home</a></p>', p, org);
    } catch (e: any) {
      return page('Error', `<h1>Something went wrong</h1><p>${h(e.message)}</p>`, p, org);
    }
  },
};

const MSG: Record<string, string> = {
  reading: '<strong>Received.</strong> The AI is reading it now. A long report takes 5 to 10 minutes. Its draft will appear below, under “Drafts to check”.',
  readsome: '<strong>Received.</strong> The AI is reading what it could start. The rest is waiting below: press “Let the AI read it”.',
  code: 'The AI is coding this source. A short text takes a minute or two, a long report a few minutes. The bar at the top shows how far it is. The draft then appears under “Waiting for review”.',
  stopped: 'Stopped. Nothing from this job will be saved. If the AI was already answering, that answer still counts toward your API bill.',
  deleted: 'Deleted, with its file and everything coded from it.',
  wiped: 'Everything has been deleted. The workspace is empty.',
  notapproved: 'This event is still a draft. Review and approve it first: the AI only analyses approved records.',
  approved: 'Approved. Anything you unticked was dropped and is kept in the history with your reason.',
  withdrawn: 'Withdrawn. It is out of the record and kept in the history, and write-ups based on it are marked out of date.',
  recode: 'The AI is reading the source again with your note. The new draft appears under “Waiting for review”.',
  suggest: 'The AI is reading your events and working out how they group. Reload in a minute or two.',
  review: 'The AI is checking this case. Refresh in a minute to see the legal review.',
  narrative: 'The AI is writing the narrative. Refresh in a minute or two.',
  subsaved: 'Your answers are saved.',
  subdraft: 'The AI is drafting the submission. That takes a few minutes. The bar at the top of the page shows it working, and this page reloads by itself when it is ready.',
  legal: 'The AI is building the legal analysis. A large case takes a few minutes. The bar at the top of the page shows it working, and this page reloads by itself when it is ready.',
  recheck: 'Checking the quotes against the file. For a PDF this takes up to a minute: reload this page to see the result.',
  merged: 'Merged. Every role the other entry had is now here, its name is kept below, and the merge is in the activity log. You can undo it on this page.',
  unmerged: 'Separated again. Each entry has its own roles back.',
  sugdone: 'Done. The cases were created and the events filed in them.',
  sugpart: 'Done. Some events in the proposal no longer exist, because their source was deleted since, so they were left out.',
  sugold: 'That proposal was already applied or replaced, so nothing was changed. Run the grouping again for a fresh one.',
  lawsaved: 'Saved. Legal analyses written from now on use this selection. Earlier ones keep the law they were written with.',
  nokey: 'The AI in use is not fully set up yet: its key, model or address is missing. An administrator can see what is missing under Admin.',
  ai_powerful: 'Done. This document goes to the powerful AI from now on. The change is in the activity log.',
  ai_secure: 'Done. This document goes to the secure AI from now on. The change is in the activity log.',
};
const delForm = (id: string) => `<details class="del" style="display:inline-block;margin-left:6px"><summary class="btn ghost" style="display:inline-block">Delete</summary><form method="post" action="/sources/${id}/delete" style="margin-top:6px"><span class="hint">Deletes the file and anything coded from it. This can't be undone.</span><br><button class="btn bad">Yes, delete it</button></form></details>`;
const notice = (m?: string | null) => m && MSG[m] ? `<div class="card" role="status" style="background:var(--accent-bg)">${MSG[m]}</div>` : '';

async function home(env: Env, org: string, msg?: string | null, admin = false) {
  const s = await D.stats(env);
  // A job that crashed (for example out of memory) never reports back: after 20 minutes, show it as failed.
  await env.DB.prepare("UPDATE sources SET queue_status='coded' WHERE queue_status IN ('coding','failed') AND id IN (SELECT source_id FROM batches)").run();
  await env.DB.prepare("UPDATE sources SET queue_status='failed', notes=coalesce(notes,'') || '\nCoding stopped without finishing. The file may be too big. Try a smaller file, or ask the AI to read it again.' WHERE queue_status='coding' AND (queue_started IS NULL OR queue_started < datetime('now','-20 minutes'))").run();
  const queue = (await env.DB.prepare("SELECT id,title,url,file_key,created_by,created_at,queue_status,notes,precheck,ai_mode FROM sources WHERE queue_status IN ('waiting','coding','failed','stopped','held') ORDER BY created_at").all()).results as any[];
  const drafts = await D.listBatches(env, 'draft') as any[];
  const cases = await D.listCases(env);
  const events = (await D.listEvents(env) as any[]).slice(0, 6);
  return page('Home', `
${notice(msg)}<h1>${h(org)}</h1><p class="sub">Hand in your documents. The AI turns them into events: who did what to whom. You check its drafts, then read the case.</p>
<div class="next noprint">
 <a class="step${!drafts.length ? ' go' : ''}" href="/upload"><span class="num">1</span><span><strong>Hand in a document</strong><span class="d">A testimony, report or transcript, as it is.${queue.length ? ` ${queue.length} waiting for the AI, below.` : ''}</span></span></a>
 <a class="step${drafts.length ? ' go' : ''}" href="${drafts.length ? `/batches/${drafts[0].id}` : '#review'}"><span class="num">2</span><span><strong>Check the AI's drafts</strong><span class="d">${drafts.length ? `${drafts.length} draft${drafts.length > 1 ? 's' : ''} waiting for you.` : 'Nothing waiting right now.'}</span></span></a>
 <a class="step" href="/cases"><span class="num">3</span><span><strong>Open your cases</strong><span class="d">${cases.length ? `${cases.length} case${cases.length > 1 ? 's' : ''}: the map, the timeline, the narrative, the legal analysis.` : 'The map, the timeline, the narrative, the legal analysis.'}</span></span></a>
</div>
<details class="fold how noprint"${s.sources ? '' : ' open'}><summary>How it works: 1 step for you, 6 for the AI</summary>
<ol class="how7">
<li class="you"><b>You hand in</b> testimonies, reports, transcripts, as they are.</li>
<li><b>The AI extracts</b> events, victims, perpetrators, with the exact words behind each fact. You approve.</li>
<li><b>It groups</b> the events into cases. You adjust.</li>
<li><b>It finds the gaps</b> and what to ask the next witness.</li>
<li><b>It writes the narrative</b>, with a footnote for every fact.</li>
<li><b>It drafts the legal analysis</b> from the law you selected.</li>
<li><b>It drafts the submission</b> for a commission, a committee or your lawyer.</li>
</ol>
<p class="hint">You stay in charge: nothing enters the record until a person approves it. <a href="https://evidencedesk.org/#how" rel="noopener" target="_blank">Watch the one-minute video</a> (opens the Evidence Desk website) · <a href="/help">Help</a></p></details>
${!s.sources && admin ? `<form method="post" action="/admin/examples" class="card"><strong>New here?</strong> Load two public example cases to see how it works (Human Rights Watch on Goma, and an African Commission decision). <p><button class="btn">Load the examples</button></p></form>` : ''}
<h2 id="review">Drafts to check (${drafts.length})</h2>
${drafts.length ? drafts.map(b => `<div class="card"><div class="row"><strong><a href="/batches/${b.id}">${h(b.source_title)}</a></strong>${badge('draft')}<a class="btn" href="/batches/${b.id}" style="margin-left:auto">Check it</a></div><p class="hint">Read by ${h(b.created_by)} via ${h(b.via)} · ${h(b.created_at)}</p></div>`).join('') : '<p class="hint">Nothing to check. When the AI has read a document, its draft shows here.</p>'}
<h2>Handed in, waiting for the AI (${queue.length})</h2>
${queue.length ? `<table><thead><tr><th>Document</th><th>Handed in</th><th>Next step</th></tr></thead><tbody>${queue.map(q => `<tr><td>${h(q.title)}${aiTag(q) ? `<br>${aiTag(q)}` : ''}${safeUrl(q.url) ? `<br><a href="${h(safeUrl(q.url))}" rel="noopener noreferrer">${h(q.url)}</a>` : (q.url ? `<br>${h(q.url)}` : '')}${q.file_key ? `<br><a href="/files/${encodeURIComponent(q.file_key)}">Uploaded file</a>` : ''}</td><td>${h(q.created_by)}<br><span class="hint">${h(q.created_at)}</span></td><td>${q.queue_status === 'held' ? heldNotice(q, admin) : q.queue_status === 'coding' ? `<span class="badge b-draft">The AI is reading it…</span><span class="hint" style="display:block;margin:4px 0">Long reports take 5 to 10 minutes. Reload to check.</span><form method="post" action="/queue/${q.id}/stop" style="display:inline"><button class="btn ghost">Stop</button></form>` : `${q.queue_status === 'stopped' ? '<span class="badge">stopped</span> ' : ''}${q.queue_status === 'failed' ? `<span class="badge b-rejected">failed</span> ${q.notes ? `<span class="hint" style="display:block;margin:4px 0">${h(String(q.notes).trim().split('\n').pop()!.replace(/^Coding failed: /, ''))}</span>` : ''}` : ''}<form method="post" action="/queue/${q.id}/code" style="display:inline"><button class="btn">Let the AI read it</button></form>`}${admin ? delForm(q.id) : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">Nothing waiting. <a href="/upload">Hand in a document</a>.</p>'}
<h2>Cases</h2>
${cases.length ? `<table><thead><tr><th>Case</th><th>Events</th><th>Documents</th></tr></thead><tbody>${cases.slice(0, 8).map((c: any) => `<tr><td><a href="/cases/${c.id}">${h(c.title)}</a></td><td>${c.events}</td><td>${c.sources}</td></tr>`).join('')}</tbody></table><p><a href="/cases">All cases</a> · <a href="/cases#new">Start a new case</a></p>` : `<div class="card"><strong>Start with a case.</strong> A case is one investigation or dossier. Create it, hand in your documents for it, and the AI turns them into events. <p style="margin-top:10px"><a class="btn" href="/cases#new">Start a case</a></p></div>`}
<h2>Recent events</h2>${eventsTable(events)}
<div class="grid small" style="margin-top:22px">
 <div class="stat"><b>${s.events}</b><span>Events</span></div><div class="stat"><b>${s.acts}</b><span>Acts</span></div>
 <div class="stat"><b>${s.actors}</b><span>People and groups</span></div><div class="stat"><b>${s.sources}</b><span>Documents</span></div>
</div>`, '/', org);
}

function eventsTable(events: any[], opts: { removeFrom?: string } = {}) {
  if (!events.length) return '<p class="hint">No events yet.</p>';
  return `<table><thead><tr><th>Event</th><th>When</th><th>Acts</th><th>Sources</th><th>Cases</th><th title="From the AI's check of what a court would still need: ready, partial or weak">Ready for court?</th>${opts.removeFrom ? '<th><span class="sr">Remove</span></th>' : ''}</tr></thead><tbody>${events.map(e =>
    `<tr><td><a href="/events/${e.id}">${h(e.title)}</a>${e.place_name ? `<br><span class="hint">${h(e.place_name)}</span>` : ''} ${e.status === 'draft' ? badge('draft') : ''}</td><td>${h(e.date_text || e.date_start || '')}</td><td>${e.acts}</td>
<td>${e.sources?.length ? `<span class="hint">${e.sources.length}:</span> ${e.sources.map((x: any) => h(x.title)).join('<br>')}` : '<span class="hint">none</span>'}</td>
<td>${e.cases?.length ? chips(e.cases, '/cases/') : '<span class="hint">none</span>'}</td>
<td>${e.readiness ? badge(e.readiness) : '<span class="hint">not checked yet</span>'}</td>${opts.removeFrom ? `<td><form method="post" action="/events/${e.id}/cases"><input type="hidden" name="case_id" value="${opts.removeFrom}"><input type="hidden" name="remove" value="1"><input type="hidden" name="back" value="/cases/${opts.removeFrom}"><button class="btn ghost" aria-label="Remove ${h(e.title)} from this case">Remove</button></form></td>` : ''}</tr>`).join('')}</tbody></table>`;
}

const caseSelect = (cases: any[], selected?: string | null, none = 'No case') => `<select name="case_id" id="case_id" onchange="var n=document.getElementById('newcase');if(n)n.hidden=this.value!=='__new'"><option value="">${none}</option>${cases.map(c => `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${h(c.title)}</option>`).join('')}<option value="__new">New case…</option></select><div id="newcase" hidden><label for="new_case">Name of the new case</label><input id="new_case" name="new_case" placeholder="e.g. Goma, February 2025"></div>`;

async function checklistPage(env: Env, id: string, org: string) {
  const g: any = await D.getCase(env, id);
  if (!g) return page('Not found', '<h1>Case not found</h1>', '/cases', org);
  const files = await D.caseFiles(env, id, 200);
  const blocks = files.map((f: any) => {
    const gaps = f.checks.filter((k: any) => k.level !== 'low');
    const qs = (f.latest_review?.follow_up || []) as any[];
    const tips = (f.latest_review?.guidance || []) as any[];
    if (!gaps.length && !qs.length) return '';
    return `<section class="cl"><h2>${h(f.event.title)}</h2><p class="hint">${h([f.event.date_text, f.event.place_name].filter(Boolean).join(' · '))}</p>
${qs.length ? `<h3>Questions to ask</h3><ol>${qs.map((q: any) => `<li><span class="box" aria-hidden="true"></span>${q.to ? `<strong>${h(q.to)}:</strong> ` : ''}${h(q.question)}</li>`).join('')}</ol>` : ''}
${gaps.length ? `<h3>What's still missing</h3><ul>${gaps.map((k: any) => `<li><span class="box" aria-hidden="true"></span>${h(k.check)}${k.act ? ` <span class="hint" style="display:inline">(${h(k.act)})</span>` : ''}</li>`).join('')}</ul>` : ''}
${tips.length ? `<h3>Tips for the interviews</h3><ul>${tips.map((t: any) => `<li>${h(typeof t === 'string' ? t : t.tip || JSON.stringify(t))}</li>`).join('')}</ul>` : ''}</section>`;
  }).filter(Boolean);
  const noReview = files.filter((f: any) => !f.latest_review).length;
  return page(`Go back and ask: ${g.case.title}`, `<p class="hint noprint"><a href="/cases">Cases</a> / <a href="/cases/${id}">${h(g.case.title)}</a> / Checklist</p>
<h1>Go back and ask</h1>
<p class="sub">${h(g.case.title)}: what to collect on the next visit. When you have it, hand it in to this case and the AI adds it to the events and says which gaps it closes.</p>
<div class="warnbox"><strong>Before you go back to a witness.</strong> Every new interview has a cost for the person, and repeated accounts by the same witness can be used against them in court. Ask only what the case really needs, prefer documents, photos and other witnesses where they can fill the gap, and for survivors of sexual violence, children and people in distress, leave detailed questioning to trained interviewers. Ask open questions ("What happened next?"), never questions that suggest the answer. Get informed consent again.</div>
<p class="row noprint"><a class="btn" href="javascript:print()">Print the checklist</a><a class="btn ghost" href="/upload?case=${id}">Hand in new evidence</a></p>
${noReview ? `<p class="hint noprint">${noReview} event${noReview > 1 ? 's have' : ' has'} no AI check yet, so ${noReview > 1 ? 'they show' : 'it shows'} only the automatic gaps. Open an event and use "Check this case" for witness questions.</p>` : ''}
${blocks.length ? blocks.join('') : '<p>No open gaps found.</p>'}
<p class="hint" style="margin-top:30px">Printed ${new Date().toISOString().slice(0, 10)}. Keep it safe: it names people and places.</p>`, '/cases', org);
}

async function integrityPage(env: Env, id: string, org: string, msg?: string | null) {
  const r = await D.checkIntegrity(env, id);
  if (!r) return page('Not found', '<h1>Source not found</h1>', '/', org);
  const s = r.source;
  const isPdf = s.file_key && (s.content_type === 'application/pdf' || String(s.file_key).toLowerCase().endsWith('.pdf'));
  const textState = s.text ? 'The text of this source is stored, so every quote is checked against it.' : String(s.text_key || '').startsWith('text/') ? 'The text was read out of the PDF, so every quote is checked against it. Line breaks and punctuation are ignored in the comparison.' : s.text_key === 'none' ? 'No text could be read out of this file (a scan, or pages saved as pictures). Its quotes have to be checked by eye against the original.' : isPdf ? 'The text of this PDF has not been read yet. Press the button to read it and check the quotes.' : 'This source has no stored text (an image). Its quotes have to be checked by eye.';
  return page('Integrity check', `${notice(msg)}<p class="hint"><a href="/">Home</a> / Integrity check</p><h1>Integrity check</h1>
<p class="sub">${h(s.title)}</p>
${!s.sha256 ? '<div class="warnbox"><strong>No fingerprint on record.</strong> This source was handed in before fingerprints were taken, or its text has not been captured yet.</div>' : r.match ? '<div class="card" role="status" style="background:var(--accent-bg)"><strong>Unchanged.</strong> The stored original matches the fingerprint taken when it was handed in.</div>' : '<div class="warnbox"><strong>Does not match.</strong> The stored original is missing or differs from the fingerprint taken at hand-in. Do not rely on it until you know why.</div>'}
<table><tbody>
<tr><td>Handed in by</td><td>${h(s.created_by || '')}</td></tr>
<tr><td>Handed in (UTC)</td><td>${h(s.created_at || '')}</td></tr>
<tr><td>Size</td><td>${s.bytes != null ? h(s.bytes) + ' bytes' : ''}</td></tr>
<tr><td>Fingerprint at hand-in (SHA-256)</td><td><code style="word-break:break-all">${h(s.sha256 || 'none')}</code></td></tr>
<tr><td>Fingerprint now</td><td><code style="word-break:break-all">${h(r.now || 'not available')}</code></td></tr>
<tr><td>Consent</td><td>${h(D.CONSENT[s.consent] || 'not recorded')}</td></tr>
<tr><td>How it reached us</td><td>${h(s.provenance || 'not recorded')}</td></tr>
</tbody></table>
<h2>Quotes taken from this source</h2>
<p>${s.quotes ? `${s.quotes} quote${s.quotes > 1 ? 's' : ''}: <strong>${s.q_ok}</strong> match the source word for word, <strong>${s.q_bad}</strong> not found word for word, <strong>${s.quotes - s.q_ok - s.q_bad}</strong> not checked automatically.` : 'No quotes yet.'}</p>
<p class="hint">${textState}</p>
${s.quotes && (s.text || isPdf) ? `<form method="post" action="/sources/${h(s.id)}/recheck" class="noprint"><button class="btn ghost">Check the quotes against the file again</button></form>` : ''}
<p class="hint">A fingerprint is a code worked out from the exact content of the file. Change one character and the code changes. Note it in your own records when you hand a source in: it lets you show later that the original was not altered.</p>`, '/', org);
}

async function historyPage(env: Env, org: string) {
  const list = await D.outEvents(env);
  return page('Dropped and withdrawn', `<p class="hint"><a href="/events">Events</a> / Dropped and withdrawn</p><h1>Dropped and withdrawn events</h1>
<p class="sub">Events taken out of the record, at review or later. They count nowhere, and stay here so anyone can see what was taken out, by whom and why. Acts taken out of an event that is still in the record are listed on that event's page.</p>
${list.length ? `<table><thead><tr><th>Event</th><th>Status</th><th>Why</th><th>Who and when</th></tr></thead><tbody>${list.map(x => `<tr><td><a href="/events/${x.id}">${h(x.title)}</a>${x.date_text ? `<br><span class="hint">${h(x.date_text)}</span>` : ''}</td><td>${badge(x.status)}</td><td>${h(x.status_note || '')}</td><td><span class="hint">${h(x.status_by || '')}<br>${h(x.status_at || '')}</span></td></tr>`).join('')}</tbody></table>` : '<p class="hint">Nothing has been dropped or withdrawn.</p>'}`, '/events', org);
}

async function suggestPage(env: Env, org: string, msg?: string | null) {
  const sug = await D.pendingCaseSuggestion(env);
  if (!sug) return page('Group events into cases', `${notice(msg)}<p class="hint"><a href="/cases">Cases</a> / Grouping</p><h1>Group events into cases</h1><p>${msg === 'suggest' ? 'Working on it.' : 'No proposal waiting.'} <a href="/cases/suggest">Reload</a> · <a href="/cases#unsorted">Back to Cases</a></p>`, '/cases', org);
  const ids = sug.payload.groups.flatMap((g: any) => g.event_ids);
  const evs = new Map<string, any>();
  for (const e of await D.listEvents(env) as any[]) if (ids.includes(e.id) || (sug.payload.left_out || []).some((l: any) => l.event_id === e.id)) evs.set(e.id, e);
  const cases = new Map((await D.listCases(env)).map((c: any) => [c.id, c]));
  return page('Group events into cases', `${notice(msg)}<p class="hint"><a href="/cases">Cases</a> / Grouping</p>
<h1>Proposed grouping</h1>
<p class="sub">The AI read ${sug.scope === 'all' ? 'all your events' : 'your unsorted events'} and suggests the cases below. Untick what doesn't belong, rename as you like, then create them. Proposed by ${h(sug.via)} · ${h(sug.created_at)}.</p>
<form method="post" action="/cases/suggest/apply"><input type="hidden" name="sid" value="${sug.id}">
${sug.payload.groups.map((g: any, i: number) => `<div class="card" style="margin:14px 0">
 <label style="display:flex;gap:10px;align-items:center;margin:0"><input type="checkbox" name="g${i}_on" value="1" checked style="width:auto"> <strong>${g.case_id ? `Add to the existing case “${h((cases.get(g.case_id) as any)?.title || g.title)}”` : 'New case'}</strong></label>
 ${g.case_id ? `<input type="hidden" name="g${i}_case" value="${h(g.case_id)}">` : `<label for="g${i}_title">Name</label><input id="g${i}_title" name="g${i}_title" value="${h(g.title)}"><input type="hidden" name="g${i}_desc" value="${h(g.description || '')}"><input type="hidden" name="g${i}_country" value="${h(g.country || '')}"><input type="hidden" name="g${i}_period" value="${h(g.period || '')}">`}
 <p class="hint" style="margin:8px 0">${h(g.reason)}</p>
 <ul style="list-style:none;padding:0;margin:0">${g.event_ids.map((id: string) => { const e = evs.get(id); return `<li><label style="display:flex;gap:10px;align-items:baseline;margin:4px 0;font-weight:400"><input type="checkbox" name="g${i}_ev" value="${h(id)}" checked style="width:auto"> <span><a href="/events/${h(id)}">${h(e?.title || id)}</a> <span class="hint" style="display:inline">${h([e?.date_text, e?.place_name].filter(Boolean).join(' · '))}${e?.cases?.length ? ` · already in ${e.cases.map((c: any) => h(c.title)).join(', ')}` : ''}</span></span></label></li>`; }).join('')}</ul>
</div>`).join('')}
${(sug.payload.left_out || []).length ? `<h2>Left out</h2><ul>${sug.payload.left_out.map((l: any) => `<li><a href="/events/${h(l.event_id)}">${h(evs.get(l.event_id)?.title || l.event_id)}</a> <span class="hint" style="display:inline">${h(l.reason || '')}</span></li>`).join('')}</ul>` : ''}
<input type="hidden" name="n" value="${sug.payload.groups.length}">
<p class="row"><button class="btn">Create these cases</button></p>
</form>
<form method="post" action="/cases/suggest/dismiss"><input type="hidden" name="sid" value="${sug.id}"><button class="btn ghost">Dismiss the proposal</button></form>`, '/cases', org);
}

async function suggestApply(req: Request, env: Env, user: string) {
  const f = await req.formData();
  const sid = String(f.get('sid') || '');
  // A proposal is applied once. A second click, or an old page, changes nothing.
  const sug = await env.DB.prepare('SELECT status FROM case_suggestions WHERE id=?').bind(sid).first<any>();
  if (!sug || sug.status !== 'pending') return Response.redirect(new URL('/cases?msg=sugold', req.url).toString(), 303);
  const live = await D.existingEvents(env);
  const n = Number(f.get('n') || 0);
  let skipped = 0;
  for (let i = 0; i < n; i++) {
    if (f.get(`g${i}_on`) !== '1') continue;
    const all = f.getAll(`g${i}_ev`).map(String).filter(Boolean);
    const evs = all.filter(e => live.has(e));          // events deleted since the proposal was made are left out
    skipped += all.length - evs.length;
    if (!evs.length) continue;                          // never create an empty case
    let cid = String(f.get(`g${i}_case`) || '');
    if (cid && !(await env.DB.prepare('SELECT 1 FROM cases WHERE id=?').bind(cid).first())) cid = '';
    if (!cid) cid = await D.createCase(env, String(f.get(`g${i}_title`) || 'Untitled case').slice(0, 200), String(f.get(`g${i}_desc`) || '').slice(0, 2000), user, { country: String(f.get(`g${i}_country`) || ''), period: String(f.get(`g${i}_period`) || '') });
    for (const e of evs) await D.setCaseEvent(env, cid, e, true, user);
  }
  await D.closeCaseSuggestion(env, sid, 'applied');
  return Response.redirect(new URL(`/cases?msg=${skipped ? 'sugpart' : 'sugdone'}`, req.url).toString(), 303);
}

async function casesList(env: Env, org: string, msg?: string | null) {
  const cases = await D.listCases(env);
  const loose = (await D.listEvents(env, 'none') as any[]).length;
  const unsorted = await D.unsortedSources(env);
  const pending = await D.pendingCaseSuggestion(env);
  return page('Cases', `${notice(msg)}<h1>Cases</h1><p class="sub">A case is one investigation or dossier. Open one to see its events, map, timeline, narrative and legal analysis.</p>
<p><a class="btn" href="#new">Start a new case</a></p>
${cases.length ? `<table><thead><tr><th>Case</th><th>Events</th><th>Documents</th><th>Period</th></tr></thead><tbody>${cases.map(c => `<tr><td><a href="/cases/${c.id}">${h(c.title)}</a>${c.description || c.country ? `<br><span class="hint">${h([c.country, c.description].filter(Boolean).join(' · '))}</span>` : ''}</td><td>${c.events}</td><td>${c.sources}</td><td>${h(c.period || [c.first_date, c.last_date].filter(Boolean).filter((v: string, i: number, a: string[]) => a.indexOf(v) === i).join(' to '))}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No cases yet.</p>'}
<div class="card noprint" style="margin-top:22px"><h2 style="margin-top:0">Let the AI organise your events into cases</h2>
<p style="margin:0 0 8px">It reads your approved events and proposes how to group them: by place, period, perpetrators, victims or pattern, each with a title. You check the proposal and change it before anything is filed.</p>
${pending ? `<div class="card" role="status" style="background:var(--accent-bg)"><strong>A grouping proposal is waiting.</strong> <a href="/cases/suggest">Review it</a></div>` : ''}
<form method="post" action="/cases/suggest" class="row noprint" style="margin:10px 0">${loose ? `<button class="btn" name="scope" value="unsorted">Group the ${loose} unsorted event${loose > 1 ? 's' : ''} with the AI</button>` : ''}<button class="btn ghost" name="scope" value="all">Re-check all events</button><span class="hint">The AI proposes cases by place, period, perpetrators and victims. You approve before anything changes.</span></form>
</div>
<h2 id="unsorted">Unsorted</h2>
<p class="hint">Sources handed in without a case, and events that are in no case yet. File them when you know where they belong.</p>
${loose ? `<p><a href="/events?case=none">${loose} event${loose > 1 ? 's' : ''} in no case</a></p>` : ''}
${unsorted.length ? `<table><thead><tr><th>Source</th><th>Status</th><th>File it under</th></tr></thead><tbody>${unsorted.map(u => `<tr><td>${h(u.title)}<br><span class="hint">${h(u.created_at)}</span></td><td>${badge(u.queue_status || 'coded')}</td><td><form method="post" action="/sources/${u.id}/case" class="row">${caseSelect(cases, null, 'Choose a case…').replace(/id="case_id"/, `id="cs_${u.id}"`).replace(/id="newcase"/, `id="nc_${u.id}"`).replace(/getElementById\('newcase'\)/, `getElementById('nc_${u.id}')`).replace(/id="new_case"/, `id="ncn_${u.id}"`).replace(/for="new_case"/, `for="ncn_${u.id}"`)}<button class="btn ghost">File</button></form></td></tr>`).join('')}</tbody></table>` : (loose ? '' : '<p class="hint">Nothing unsorted.</p>')}
<h2 id="new">New case</h2>
<form class="card" method="post" action="/cases">
 <label for="title">Name</label><input id="title" name="title" required placeholder="e.g. Goma, February 2025">
 <label for="description">What it covers</label><input id="description" name="description" placeholder="e.g. M23 killings after the capture of Goma">
 <div class="grid2"><div><label for="country">Country (optional)</label><input id="country" name="country" placeholder="e.g. DR Congo"></div><div><label for="period">Period (optional)</label><input id="period" name="period" placeholder="e.g. January to March 2025"></div></div>
 <p><button class="btn">Create the case</button></p>
</form>`, '/cases', org);
}

// Draft submission: pick where it goes, answer what the testimonies can't, let the AI draft, download as Word
async function submissionPage(env: Env, id: string, org: string, forumId?: string | null, msg?: string | null) {
  const g: any = await D.getCase(env, id);
  if (!g) return page('Not found', '<h1>Case not found</h1>', '/cases', org);
  const c = g.case, f = S.forum(forumId);
  const have = new Map<string, any>((await S.listSubmissions(env, id)).map((r: any) => [r.forum, r]));
  const head = `${notice(msg)}<p class="hint noprint"><a href="/cases">Cases</a> / <a href="/cases/${c.id}">${h(c.title)}</a> / Draft submission</p><h1>Draft submission</h1>
<p class="sub">Turn this case into the document you send: the facts with a footnote on every sentence, who did what to whom, the rights violated with the treaty text, and what you ask for. Every draft is for a lawyer to check and finish. It is not legal advice, and nothing is sent anywhere.</p>`;
  const picker = `<div class="grid noprint">${S.FORUMS.map(x => `<a class="card" style="text-decoration:none;color:inherit;display:block${f?.id === x.id ? ';outline:3px solid var(--accent)' : ''}" href="/cases/${c.id}/submission?forum=${x.id}"><strong>${h(x.name)}</strong><br><span class="hint" style="display:inline">${h(x.kind)}. ${h(x.about)}</span>${have.get(x.id)?.drafted_at ? `<br><span class="badge b-approved">Draft ready</span>` : have.has(x.id) ? `<br><span class="badge b-draft">Answers saved</span>` : ''}</a>`).join('')}</div>`;
  if (!f) return page('Draft submission', `${head}<h2>Where will it go?</h2>${picker}`, '/cases', org);
  const sub = await S.getSubmission(env, id, f.id);
  const a: Record<string, string> = sub?.answers || {};
  const files = sub?.body ? await D.caseFiles(env, id) : [];
  const nEvents = g.events.filter((e: any) => e.status === 'approved').length;
  const lawMissing = f.law.filter(x => !L.instrument(x));
  const form = `<form method="post" action="/cases/${c.id}/submission" class="card noprint"><input type="hidden" name="forum" value="${f.id}">
<h2 style="margin-top:0">A few facts the testimonies don't contain</h2>
<p class="hint">Answer what you know and leave the rest empty. An empty answer becomes an open point in the draft. The AI never fills it in.</p>
${f.questions.map(q => `<label for="q-${q.key}"><strong>${h(q.label)}</strong></label>${q.help ? `<span class="hint">${h(q.help)}</span>` : ''}${q.short ? `<input id="q-${q.key}" name="${q.key}" value="${h(a[q.key] || '')}">` : `<textarea id="q-${q.key}" name="${q.key}" rows="3">${h(a[q.key] || '')}</textarea>`}`).join('')}
<p style="margin-top:14px"><button class="btn" name="do" value="draft"${nEvents ? '' : ' disabled'}>${sub?.body ? 'Save answers and draft again' : 'Save answers and draft it'}</button> <button class="btn secondary" name="do" value="save">Save answers only</button></p>
${nEvents ? '' : '<p class="hint">This case has no approved events yet. Review its drafts first.</p>'}${lawMissing.length ? `<p class="hint">Not in this workspace's law library: ${h(lawMissing.join(', '))}.</p>` : ''}</form>`;
  const draft = sub?.body ? `<h2 id="draft">The draft</h2>${sub.stale ? '<div class="warnbox"><strong>Out of date.</strong> The case or its law selection changed after this was drafted. Draft it again before using it.</div>' : ''}
<p class="noprint"><a class="btn" href="/cases/${c.id}/submission.docx?forum=${f.id}">Download as Word</a> <a class="btn secondary" href="javascript:print()">Print</a> <span class="hint" style="display:inline">Drafted ${h(sub.drafted_at)} UTC${sub.via ? ' by ' + h(String(sub.via).replace(/^ai:/, '')) : ''}.</span></p>
${S.submissionHtml(f, c, a, sub.body, files, g.sources)}` : '';
  return page(`${f.kind}: ${c.title}`, `${head}${picker}<h2>${h(f.doc)}</h2>${form}${draft}`, '/cases', org);
}

async function caseGroupPage(env: Env, id: string, org: string, admin = false, msg?: string | null) {
  const g = await D.getCase(env, id);
  if (!g) return page('Not found', '<h1>Case not found</h1>', '/cases', org);
  const { case: c, events, sources, people } = g as any;
  const others = (await D.listEvents(env) as any[]).filter(e => !events.some((x: any) => x.id === e.id));
  const legal = await D.latestCaseLegalAnalysis(env, id);
  const narrative = await D.latestCaseNarrative(env, id);
  const lawSel = await L.caseSelection(env, id);
  const files = await D.caseFiles(env, id);
  // Every act across the case, in date order, labelled with its event
  const acts = files.flatMap((f: any) => f.acts.map((a: any) => ({ ...a, event_title: f.event.title, event_id: f.event.id })))
    .sort((a: any, b: any) => (a.date_start ? 0 : 1) - (b.date_start ? 0 : 1) || String(a.date_start || '').localeCompare(String(b.date_start || '')));
  const checks = files.flatMap((f: any) => f.checks.map((k: any) => ({ ...k, act: `${f.event.title}${k.act ? ': ' + k.act : ''}` })));
  const nActs = acts.length;
  const tabs = [['events', 'Events'], ['sources', 'Documents'], ['map', 'Map'], ['timeline', 'Timeline'], ['narrative', 'Narrative'], ['gaps', "What's missing"], ['legal', 'Legal analysis']];
  return page(c.title, `${notice(msg)}<p class="hint noprint"><a href="/cases">Cases</a> / ${h(c.title)}</p>
<h1>${h(c.title)}</h1>
${c.description || c.country || c.period ? `<p class="sub">${h([c.description, c.country, c.period].filter(Boolean).join(' · '))}</p>` : ''}
<p class="hint">${events.length} event${events.length === 1 ? '' : 's'} · ${nActs} act${nActs === 1 ? '' : 's'} · ${people.length} people and groups · ${sources.length} document${sources.length === 1 ? '' : 's'}</p>
<p class="row noprint"><a class="btn" href="/upload?case=${c.id}">Hand in documents for this case</a><a class="btn ghost" href="/cases/${c.id}/submission" title="A Word document for the African Commission, the UN Human Rights Committee or your lawyer">Draft a submission</a><a class="btn ghost" href="/cases/${c.id}/export" title="One ZIP with the approved record, the originals, their fingerprints and the activity log">Export for a lawyer (ZIP)</a></p>
<nav class="casetabs noprint" aria-label="This case">${tabs.map(([k, l]) => `<a href="#${k}">${l}</a>`).join('')}<a href="javascript:print()">Print</a></nav>

<h2 id="sources">Documents</h2>
<p class="row noprint"><span class="hint">Several at once is fine. The AI adds new accounts to the events already here, so 5 testimonies about one massacre stay one event.</span></p>
${sources.length ? `<table><thead><tr><th>Source</th><th>Type</th><th>Handed in</th><th>Status</th></tr></thead><tbody>${sources.map((s: any) => `<tr><td>${h(s.title)}<br>${aiTag(s)}</td><td>${h(String(s.kind || '').replace(/_/g, ' '))}</td><td><span class="hint">${h(s.created_at)}</span><br><a class="hint" href="/sources/${s.id}/integrity">Integrity check</a></td><td>${s.draft_batch ? `<a href="/batches/${s.draft_batch}">${badge('draft')} Review it</a>` : s.queue_status === 'held' ? '' : badge(s.queue_status || 'coded')} ${precheckBadge(s)}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No sources yet.</p>'}

<h2 id="events">Events</h2>
<p class="hint">Each event is one incident. Open one for its own map, narrative and legal analysis.</p>
${eventsTable(events, { removeFrom: c.id })}
${others.length ? `<form method="post" action="/events/${others[0].id}/cases" class="row noprint" onsubmit="this.action='/events/'+this.querySelector('[name=ev]').value+'/cases'" style="margin-top:12px"><input type="hidden" name="case_id" value="${c.id}"><input type="hidden" name="back" value="/cases/${c.id}#events"><label for="ev" style="margin:0">Add an event from elsewhere</label><select id="ev" name="ev" style="width:auto;max-width:100%">${others.map(e => `<option value="${e.id}">${h(e.title)}</option>`).join('')}</select><button class="btn ghost">Add</button></form>` : ''}

<h2 id="map">Who did what to whom</h2>
${acts.length ? networkSvg(acts) : '<p class="hint">No acts yet.</p>'}
<h3>People and groups</h3>
${people.length ? `<p>${people.map((p: any) => `<a class="chip" href="/actors/${p.id}">${h(p.name)} <span class="hint">(${h(String(p.roles).replace(/,/g, ', '))})</span></a>`).join(' ')}</p>` : '<p class="hint">None yet.</p>'}

<h2 id="timeline">Timeline</h2>
${acts.length ? `<ol class="timeline">${acts.map((a: any) => `<li><span class="when">${h(a.date_text || 'Date unknown')}</span> <span class="where">${h(a.place_name || '')}</span><br>${h(actLabel(a))}: ${h(a.participants.filter((p: any) => p.role === 'perpetrator' || p.role === 'commander').map((p: any) => p.name).join(', ') || 'perpetrator unknown')} → ${h(a.participants.filter((p: any) => p.role === 'victim').map((p: any) => p.name).join(', ') || 'victims not recorded')}<br><a class="hint" href="/events/${a.event_id}">${h(a.event_title)}</a></li>`).join('')}</ol>` : '<p class="hint">No acts yet.</p>'}

<h2 id="narrative">Narrative</h2>
${events.length ? `<form method="post" action="/cases/${c.id}/narrative" class="noprint" style="margin:0 0 10px"><button class="btn ghost">${narrative ? 'Rewrite' : 'Write'} the narrative of the whole case with the AI</button></form>` : ''}
<div class="card">${narrative ? `<p class="hint">${h(narrative.title || 'Narrative')} · written by ${h(narrative.created_by)} via ${h(narrative.via)} · ${h(narrative.created_at)}</p>${savedNarrative(narrative)}` : (acts.length ? `<p class="hint">Drafted automatically from the records, in date order. Use the button above for one written by the AI.</p>${autoNarrative(acts)}` : '<p class="hint">Nothing to tell yet.</p>')}</div>

<h2 id="gaps">What's missing</h2>
<p class="hint">Automatic checks across every event in the case. For witness questions and court readiness, open an event and use "Check this case".</p>
<p class="row noprint"><a class="btn ghost" href="/cases/${c.id}/checklist">Go back and ask: the checklist for the next interviews</a></p>
${checksList(checks)}

<h2 id="legal">Legal analysis of the whole case</h2>
<p class="hint">Law applied to this case: <strong>${lawSel.ids.size ? L.LAW.filter(i => lawSel.ids.has(i.id)).map(i => h(i.short)).join(', ') : 'none selected'}</strong> ${lawSel.own ? '(chosen for this case)' : '(the workspace selection)'}. The analysis quotes only these, plus the decisions in your library. <a href="/law">See the law library</a></p>
${admin ? `<details class="noprint card" style="margin:8px 0 14px"><summary><strong>Choose the law for this case</strong></summary><form method="post" action="/cases/${c.id}/law">${lawChecks(lawSel.ids)}<p class="row"><button class="btn">Use these for this case</button><button class="btn ghost" name="reset" value="1">Go back to the workspace selection</button></p></form></details>` : ''}
<p class="hint">The AI reads every event together. That's where patterns show: a widespread or systematic attack, the same unit or commander across incidents, which events support which charge. Each event also has its own, act-by-act analysis on its page.</p>
${events.length ? `<form method="post" action="/cases/${c.id}/legal" class="row noprint" style="margin:0 0 10px"><label for="lforum" style="margin:0">Focus</label><select id="lforum" name="forum" style="width:auto"><option value="">All realistic forums</option><option>International Criminal Court</option><option>African Commission on Human and Peoples\' Rights</option><option>African Court on Human and Peoples\' Rights</option><option>UN special procedures</option><option>National courts</option><option>Universal jurisdiction</option></select><button class="btn">${legal ? 'Run again' : 'Build the case analysis'}</button></form>` : '<p class="hint">Add events first.</p>'}
${legal ? legalSection(legal) : ''}

<details class="noprint" style="margin-top:36px"><summary class="hint">Edit this case</summary>
<form class="card" method="post" action="/cases/${c.id}/edit" style="margin-top:10px">
 <label for="et">Name</label><input id="et" name="title" required value="${h(c.title)}">
 <label for="ed">What it covers</label><input id="ed" name="description" value="${h(c.description || '')}">
 <div class="grid2"><div><label for="ec">Country</label><input id="ec" name="country" value="${h(c.country || '')}"></div><div><label for="ep">Period</label><input id="ep" name="period" value="${h(c.period || '')}"></div></div>
 <p><button class="btn ghost">Save</button></p>
</form></details>
${admin ? `<details class="noprint" style="margin-top:12px"><summary class="hint">Delete this case</summary><form method="post" action="/cases/${c.id}/delete" style="margin-top:8px"><p class="hint">Removes the grouping, its narrative and its legal analysis. The events, sources and records stay.</p><button class="btn bad">Delete the case</button></form></details>` : ''}`, '/cases', org);
}

function uploadForm(org: string, done?: string, cases: any[] = [], caseId?: string | null) {
  return page('Hand in a document', `
<h1>Hand in a document</h1><p class="sub">A testimony, a report, a press release or a transcript, just as it is. The AI reads it and drafts the events, acts and people. Nothing counts until you approve its draft.</p>
${done ? `<div class="card" role="status" style="background:var(--accent-bg)"><strong>Received.</strong> ${h(done)} <a href="/">See it on the home page</a>.</div>` : ''}
<form class="card" method="post" enctype="multipart/form-data">
 <label for="file">1. The document</label><input id="file" name="file" type="file" multiple accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.mp3,.m4a,.mp4" onchange="var t=document.getElementById('title');if(!t.value&&this.files.length)t.value=this.files.length>1?'':this.files[0].name.replace(/\\.[^.]+$/,'').replace(/[_-]+/g,' ')"><p class="hint">One or several files: PDF, Word (.docx), text or image. PDFs up to ${MAX_PDF_MB} MB.</p>
 <details class="fold" style="margin:4px 0 0"><summary>Or paste the text, or give a link</summary>
 <label for="text">Text</label><textarea id="text" name="text"></textarea>
 <label for="url">Link</label><input id="url" name="url" type="url" placeholder="https://"></details>
 <label for="title">2. Title</label><input id="title" name="title" required placeholder="e.g. Testimony of a market trader, Goma">
 <label for="case_id">3. Case</label>${caseSelect(cases, caseId, 'Unsorted: file it in a case later')}<p class="hint">Hand several documents about the same events in to one case: the AI adds each new account to the events already there.</p>
 ${aiPicker().replace('<legend>Which AI may read it?</legend>', '<legend>4. Which AI may read it?</legend>')}
 <details class="fold"><summary>More details (optional): type, author, consent, how it reached you</summary>
 <label for="kind">Type</label><select id="kind" name="kind"><option value="report">Report or press release</option><option value="written_testimony">Written testimony</option><option value="oral_testimony">Oral testimony (transcript)</option><option value="document">Other document</option><option value="media">Photo or video</option></select>
 <label for="author_org">From</label><input id="author_org" name="author_org" placeholder="Organisation or person who produced it">
 <label for="consent">Consent</label><select id="consent" name="consent"><option value="">Choose…</option>${Object.entries(D.CONSENT).map(([k, v]) => `<option value="${k}">${h(v)}</option>`).join('')}</select><p class="hint">For testimonies: what did the person agree to? It shows when the draft is checked.</p>
 <label for="provenance">How it reached you</label><input id="provenance" name="provenance" placeholder="e.g. Interview by A.B. in Goma on 3 March, recorded with consent, transcribed by C.D."><p class="hint">Who collected it, when, where and how. This is the start of its chain of custody.</p>
 <p class="hint">Audio and video are stored, but need a transcript before the AI can read them. For a PDF over ${MAX_PDF_MB} MB, save only the pages you need.</p></details>
 <p class="hint">Testimonies can identify people at risk. Only hand in what your organisation is allowed to store here.</p>
 <p><button class="btn" type="submit">Hand in</button></p>
</form>`, '/upload', org);
}

async function uploadPost(req: Request, env: Env, u: User) {
  const user = u.email;
  const f = await req.formData();
  let caseId = String(f.get('case_id') || '');
  if (caseId === '__new') caseId = String(f.get('new_case') || '').trim() ? await D.createCase(env, String(f.get('new_case')).slice(0, 200), '', user) : '';
  const files = (f.getAll('file') as any[]).filter(x => x && typeof x !== 'string' && x.size);
  const base = { title: String(f.get('title') || 'Untitled'), kind: String(f.get('kind') || 'report'), author_org: String(f.get('author_org') || ''), case_id: caseId || null, consent: String(f.get('consent') || ''), provenance: String(f.get('provenance') || ''), ai_mode: f.get('ai_mode') === 'powerful' ? 'powerful' : 'secure' };
  const ids: string[] = [];
  if ((await leftToday(env, u, 'handins')) < Math.max(1, files.length)) return limitPage(env.ORG_NAME || 'Evidence Desk', 'handins');
  if (files.length) for (const file of files) ids.push((await D.queueSource(env, { ...base, title: files.length > 1 ? `${base.title}: ${file.name}` : base.title, url: files.length === 1 ? String(f.get('url') || '') : '', text: files.length === 1 ? String(f.get('text') || '') : '', file }, user)).source_id);
  else ids.push((await D.queueSource(env, { ...base, url: String(f.get('url') || ''), text: String(f.get('text') || '') }, user)).source_id);
  // The AI starts reading straight away, unless the workspace switched that off (AUTO_CODE=false), the AI isn't set up, or the person's daily limit is reached
  let started = 0;
  if ((env as any).AUTO_CODE !== 'false' && env.JOBS) for (const id of ids) { if (!aiReady(await withAI(env, { job: 'code', id })) || !(await leftToday(env, u, 'jobs'))) continue; await env.DB.prepare("UPDATE sources SET queue_status='coding', queue_started=datetime('now') WHERE id=?").bind(id).run(); const job: any = { job: 'code', id }; await track(env, job, '/', user); await env.JOBS.send(job); started++; }
  if (started) return Response.redirect(new URL(`/?msg=${started === ids.length ? 'reading' : 'readsome'}`, req.url).toString(), 303);
  const cases = await D.listCases(env);
  return uploadForm(env.ORG_NAME || 'Evidence Desk', ids.length > 1 ? `${ids.length} documents are waiting for the AI.` : 'It is waiting for the AI.', cases, caseId || null);
}

async function eventsList(env: Env, org: string, caseId?: string | null) {
  const cases = await D.listCases(env);
  const cur = cases.find(c => c.id === caseId);
  const st = await D.stats(env);
  return page('Events', `<h1>Events</h1><p class="sub">An event is one incident: what happened, when and where. Its acts say who did what to whom. Group events into <a href="/cases">cases</a>.</p>
${cases.length ? `<form method="get" class="row noprint" style="margin:0 0 14px"><label for="fcase" style="margin:0">Case</label><select id="fcase" name="case" style="width:auto" onchange="this.form.submit()"><option value="">All events</option><option value="none"${caseId === 'none' ? ' selected' : ''}>In no case</option>${cases.map(c => `<option value="${c.id}"${c.id === caseId ? ' selected' : ''}>${h(c.title)}</option>`).join('')}</select><noscript><button class="btn ghost">Show</button></noscript>${cur ? `<a href="/cases/${cur.id}">Open the case</a>` : ''}</form>` : ''}
${st.drafts ? `<div class="card" role="status" style="background:var(--warn-bg)"><strong>${st.drafts} source${st.drafts > 1 ? 's are' : ' is'} waiting for review.</strong> Their events appear here once approved. <a href="/">Review now</a></div>` : ''}
${eventsTable(await D.listEvents(env, caseId) as any[])}
${st.out ? `<p class="hint" style="margin-top:14px"><a href="/events/history">Dropped and withdrawn events (${st.out})</a></p>` : ''}`, '/events', org);
}

function actBlock(a: any, opts: { keep?: boolean; withdraw?: boolean } = {}) {
  const out = ['dropped', 'withdrawn', 'rejected'].includes(a.status);
  return `<div class="card${out ? ' outrec' : ''}"><div class="row">${opts.keep ? `<label class="keep"><input type="checkbox" name="keep_act" value="${h(a.id)}"${out ? '' : ' checked'}> Keep</label>` : ''}<strong>${h(actLabel(a))}</strong>${badge(a.confidence)}${a.status === 'draft' || out ? badge(a.status) : ''}</div>
<p class="hint" style="margin:2px 0 8px">${h([a.date_text, a.place_name].filter(Boolean).join(' · ') || 'Date and place unknown')}${a.victim_count_min ? ` · at least ${a.victim_count_min} victims` : ''}</p>
${a.description ? `<p style="margin:0 0 8px">${h(a.description)}</p>` : ''}
<div>${a.participants.map(who).join('')}</div>${a.evidence.map(quote).join('')}
${opts.withdraw ? `<details class="noprint" style="margin-top:10px"><summary class="hint">Withdraw this act</summary><form method="post" action="/acts/${h(a.id)}/withdraw" style="margin-top:8px"><label for="wn_${h(a.id)}">Why? (kept in the history)</label><input id="wn_${h(a.id)}" name="note" required placeholder="e.g. single unverified account; the witness later retracted"><p style="margin:8px 0 0"><button class="btn bad">Withdraw</button></p></form></details>` : ''}</div>`;
}

async function casePage(env: Env, id: string, org: string, msg?: string | null, admin = false) {
  const st: any = await env.DB.prepare(`SELECT e.status, e.batch_id, (SELECT count(*) FROM acts a WHERE a.event_id=e.id AND a.status='draft') AS draft_acts FROM events e WHERE e.id=?`).bind(id).first();
  const isDraft = st?.status === 'draft';
  // An approved event shows the record. A draft shows as a preview, clearly marked.
  const cf = await D.getCaseFile(env, id, st && st.status !== 'approved' ? { preview: true } : {});
  if (!cf) return page('Not found', '<h1>Case not found</h1>', '/events', org);
  const { event: e, acts, checks, latest_review: r, responses } = cf as any;
  const narrative = await D.latestNarrative(env, id);
  const history = await D.withdrawnActs(env, id);
  const srcs = await D.eventSources(env, id);
  const allCases = await D.listCases(env);
  const inCases = (await env.DB.prepare('SELECT c.id, c.title FROM case_events ce JOIN cases c ON c.id=ce.case_id WHERE ce.event_id=?').bind(id).all()).results as any[];
  const legal = await D.latestLegalAnalysis(env, id);
  const high = checks.filter((c: any) => c.level === 'high').length, med = checks.filter((c: any) => c.level === 'medium').length;
  return page(e.title, `
${notice(msg)}<p class="hint noprint"><a href="/events">Events</a> / ${h(e.title)}</p>
${isDraft ? `<div class="warnbox"><strong>Draft, not yet part of the record.</strong> This is a preview of what the AI proposes. It counts in no case, map or analysis until someone approves it. <a href="/batches/${h(st.batch_id)}">Review it</a></div>` : (st?.draft_acts ? `<div class="warnbox">A draft from another source proposes ${st.draft_acts} more act${st.draft_acts > 1 ? 's' : ''} for this event. They aren't shown here until approved. <a href="/">See what's waiting for review</a></div>` : '')}
${['withdrawn', 'dropped', 'rejected'].includes(e.status) ? `<div class="warnbox"><strong>This event is out of the record (${h(e.status)}).</strong> ${h(e.status_note || '')} ${e.status_by ? `· ${h(e.status_by)}, ${h(e.status_at || '')}` : ''}</div>` : ''}
<h1>${h(e.title)}</h1>
<p class="sub noprint">One incident. The tabs show its story, who did what to whom, what's still missing and the legal analysis.</p>
<div class="row">${e.date_text ? `<span>${h(e.date_text)}</span>` : ''}${e.place_name ? `<span class="hint">${h(e.place_name)}</span>` : ''}${badge(e.status)}${r ? badge(r.readiness) : ''}</div>
${e.summary ? `<p>${h(e.summary)}</p>` : ''}
<div class="card" style="margin:12px 0"><p style="margin:0 0 6px"><strong>Sources (${srcs.length})</strong> ${srcs.length ? srcs.map((x: any) => `<span class="chip">${h(x.title)}${x.author_org ? ` · ${h(x.author_org)}` : ''}</span>`).join(' ') : '<span class="hint">none</span>'}</p>
<p style="margin:0" class="row"><strong>Cases</strong> ${inCases.length ? chips(inCases, '/cases/') : '<span class="hint">not in a case yet</span>'}</p>
<details class="fold noprint" style="margin:6px 0 0"><summary class="hint" style="font-weight:400;padding:4px 0">Add this event to a case</summary><form method="post" action="/events/${e.id}/cases" class="row"><label for="case_id" style="margin:0">Case</label>${caseSelect(allCases.filter((c: any) => !inCases.some((x: any) => x.id === c.id)), null, 'Choose…')}<button class="btn ghost">Add</button></form></details>
<p class="hint noprint" style="margin:8px 0 0">More testimonies about this event? <a href="/upload${inCases[0] ? `?case=${inCases[0].id}` : ''}">Hand them in</a>${inCases[0] ? ' for this case, and the AI adds them to this event.' : ' after adding the event to a case, and the AI adds them to it.'}</p></div>
<nav class="casetabs noprint" aria-label="This event"><a href="#story">Narrative</a><a href="#map">Who did what to whom</a><a href="#timeline">Timeline</a><a href="#gaps">What's missing</a><a href="#legal">Legal analysis</a><a href="#acts">Acts and evidence</a><a href="#history">History</a><a href="javascript:print()">Print</a></nav>

<h2 id="story">Narrative</h2>
<form method="post" action="/events/${e.id}/narrative" class="noprint" style="margin:0 0 10px"><button class="btn ghost">${narrative ? 'Rewrite' : 'Write'} the court narrative with the AI</button></form>
<div class="card">${narrative ? `<p class="hint">${h(narrative.title || 'Narrative')} · written by ${h(narrative.created_by)} via ${h(narrative.via)} · ${h(narrative.created_at)}</p>${savedNarrative(narrative)}` : `<p class="hint">Drafted automatically from the records. Use the button above for a version written by Claude.</p>${autoNarrative(acts)}`}</div>

<h2 id="map">Who did what to whom</h2>${networkSvg(acts)}

<h2 id="timeline">Timeline</h2>
<ol class="timeline">${acts.map((a: any) => `<li><span class="when">${h(a.date_text || 'Date unknown')}</span> <span class="where">${h(a.place_name || '')}</span><br>${h(actLabel(a))}: ${h(a.participants.filter((p: any) => p.role === 'perpetrator' || p.role === 'commander').map((p: any) => p.name).join(', ') || 'perpetrator unknown')} against ${h(a.participants.filter((p: any) => p.role === 'victim').map((p: any) => p.name).join(', ') || 'victims unknown')}</li>`).join('')}</ol>

<h2 id="legal">Legal analysis</h2>
<form method="post" action="/events/${e.id}/legal" class="row noprint" style="margin:0 0 10px"><label for="lforum" style="margin:0">Focus</label><select id="lforum" name="forum" style="width:auto"><option value="">All realistic forums</option><option>International Criminal Court</option><option>African Commission on Human and Peoples' Rights</option><option>African Court on Human and Peoples' Rights</option><option>UN special procedures</option><option>National courts</option><option>Universal jurisdiction</option></select><button class="btn">${legal ? 'Run again' : 'Build the legal analysis'}</button></form>
${legalSection(legal)}

<h2 id="gaps">What is missing</h2>
<form method="post" action="/events/${e.id}/review" class="row noprint" style="margin:0 0 10px"><label for="forum" style="margin:0">Forum</label><select id="forum" name="forum" style="width:auto"><option value="">Let the AI choose</option><option>International Criminal Court</option><option>National military court</option><option>African Commission on Human and Peoples' Rights</option><option>UN special procedures (urgent appeal)</option><option>UN Fact-Finding Mission or Commission of Inquiry</option></select><button class="btn">${r ? 'Check again' : 'Check this case for court'}</button></form>
${r ? `${r.stale ? '<div class="warnbox"><strong>Out of date.</strong> A source this review drew on has since been deleted. Run the check again.</div>' : ''}<div class="card"><div class="row"><strong>Legal review</strong>${badge(r.readiness)}${r.forum ? `<span class="hint">Forum: ${h(r.forum)}</span>` : ''}</div><p>${h(r.summary)}</p>
${r.missing.length ? `<h3>Key facts missing</h3><ul>${r.missing.map((m: any) => `<li>${m.priority ? `<span class="lvl ${h(m.priority)}">${h(m.priority)}</span>` : ''}<strong>${h(m.fact)}</strong>. ${h(m.why)}</li>`).join('')}</ul>` : ''}
${r.follow_up.length ? `<h3>Go back and ask</h3><ol>${r.follow_up.map((f: any) => `<li>${f.to ? `<strong>${h(f.to)}:</strong> ` : ''}${h(f.question)}</li>`).join('')}</ol>` : ''}
${r.guidance.length ? `<h3>Guidance for the next testimonies</h3><ul>${r.guidance.map((g: any) => `<li>${h(g)}</li>`).join('')}</ul>` : ''}
<p class="hint">Reviewed by ${h(r.created_by)} via ${h(r.via)} · ${h(r.created_at)}</p></div>` : `<p class="hint">No legal review yet.</p>`}
<div class="card"><div class="row"><strong>Automatic checks</strong><span class="hint">${high} serious · ${med} to strengthen</span></div>${checksList(checks)}</div>

<h2 id="acts">Acts and evidence</h2>${acts.map((a: any) => actBlock(a, { withdraw: admin && a.status === 'approved' })).join('')}
<h2 id="history">History</h2>
${history.length ? `<p class="hint">Items dropped at review or withdrawn later. They're out of the record, and kept here so anyone can see what was taken out, by whom and why.</p><table><thead><tr><th>Act</th><th>Status</th><th>Why</th><th>Who and when</th></tr></thead><tbody>${history.map((x: any) => `<tr><td>${h(actLabel(x))}${x.date_text ? `<br><span class="hint">${h(x.date_text)}</span>` : ''}${x.source_title ? `<br><span class="hint">from ${h(x.source_title)}</span>` : ''}</td><td>${badge(x.status)}</td><td>${h(x.status_note || '')}</td><td><span class="hint">${h(x.status_by || '')}<br>${h(x.status_at || '')}</span></td></tr>`).join('')}</tbody></table>` : '<p class="hint">Nothing dropped or withdrawn.</p>'}
${admin && e.status === 'approved' ? `<details class="noprint" style="margin-top:18px"><summary class="hint">Withdraw this whole event</summary><form method="post" action="/events/${e.id}/withdraw" style="margin-top:8px"><label for="ewn">Why? (kept in the history)</label><input id="ewn" name="note" required><p style="margin:8px 0 0"><button class="btn bad">Withdraw the event</button></p></form></details>` : ''}
${responses.length ? `<h2>Responses</h2><ul>${responses.map((x: any) => `<li>${h(x.date_text || '')} ${h(x.actor_name || '')}: ${h(x.action)}${x.result ? ` (${h(x.result)})` : ''}</li>`).join('')}</ul>` : ''}`, '/events', org);
}

async function batchPage(env: Env, id: string, org: string, admin = false, msg?: string | null, user = '') {
  const b = await D.getBatch(env, id);
  if (!b) return page('Not found', '<h1>Batch not found</h1>', '/', org);
  const { batch, events, actors } = b as any;
  const cases = await D.listCases(env);
  const nActs = events.reduce((s: number, e: any) => s + e.acts.filter((a: any) => a.batch_id === batch.id).length, 0);
  const draft = batch.status === 'draft';
  const own = draft && await D.ownHandIn(env, id, user);
  return page(`Check: ${batch.source_title}`, `
${notice(msg)}<p class="hint"><a href="/">Home</a> / Check a draft</p>
<h1>${draft ? "Check the AI's draft" : 'What the AI drafted'}</h1>
<p class="sub">${h(batch.source_title)}</p>
${draft ? `<div class="card noprint" style="background:var(--accent-bg)"><strong>What to do here:</strong> go through the events one at a time, next to the document. Untick anything the document doesn't really support, then press <strong>Approve what's ticked</strong> at the bottom of the screen. Nothing enters the record before that.</div>` : ''}
<div class="row">${badge(batch.status)}${precheckBadge(batch)}<span class="hint">${events.length} events · ${nActs} acts · ${actors.length} people and groups · read by ${h(batch.created_by)} via ${h(batch.via)}</span></div>
${safeUrl(batch.source_url) ? `<p><a href="${h(safeUrl(batch.source_url))}" rel="noopener noreferrer">Open the original source</a></p>` : ''}
${batch.summary ? `<p>${h(batch.summary)}</p>` : ''}
${batch.source_id ? `<p class="hint">Original handed in by ${h(batch.source_by || '')} on ${h(batch.source_at || '')} UTC${batch.source_sha ? ` · fingerprint ${h(String(batch.source_sha).slice(0, 16))}…` : ''} · <a href="/sources/${h(batch.source_id)}/integrity">Integrity check</a><br>Consent: ${h(D.CONSENT[batch.source_consent] || 'not recorded')}${batch.source_provenance ? ` · How it reached us: ${h(batch.source_provenance)}` : ''}</p>${batch.source_consent === 'none' || batch.source_consent === 'internal' ? `<div class="warnbox"><strong>Check consent before using this.</strong> ${batch.source_consent === 'none' ? 'Consent was not obtained or is not known.' : 'The person agreed to internal use only.'} Do not share what comes from this source outside your organisation, or send it to an outside AI service, unless that is covered.</div>` : ''}` : ''}
<details class="fold noprint"><summary>File these ${events.length} events in a case</summary><form method="post" action="/batches/${batch.id}/case" class="row"><label for="case_id" style="margin:0">Case</label>${caseSelect(cases)}<button class="btn ghost">Add them</button></form></details>
${batch.flags.length ? `<div class="card flags"><strong>Check these before approving</strong><ul>${batch.flags.map((f: string) => `<li>${h(f)}</li>`).join('')}</ul></div>` : ''}
${draft ? `<p class="hint noprint">Dropped items aren't deleted: they stay in the history with your reason. You can't edit a fact here. If the AI misread something, use “Read this document again with a note” at the bottom; if something is missing, hand in more evidence.</p>
<form method="post" action="/batches/${batch.id}/items" id="itemsform">` : ''}
${events.map((cf: any) => { const own = cf.event.batch_id === batch.id; return `<div class="revstep"><h2>${draft && own ? `<label class="keep big"><input type="checkbox" name="keep_event" value="${h(cf.event.id)}" checked> Keep</label> ` : ''}<a href="/events/${cf.event.id}">${h(cf.event.title)}</a>${own ? '' : ' <span class="badge">existing event</span>'}</h2><p class="hint">${h([cf.event.date_text, cf.event.place_name].filter(Boolean).join(' · '))}${draft && own ? ' · unticking the event drops all its acts' : ''}</p>${cf.event.summary ? `<p>${h(cf.event.summary)}</p>` : ''}${cf.acts.filter((a: any) => a.batch_id === batch.id || !draft).map((a: any) => actBlock(a, { keep: draft && a.batch_id === batch.id })).join('')}${draft ? cf.acts.filter((a: any) => a.batch_id !== batch.id && a.evidence.some((q: any) => q.source_id === batch.source_id)).map((a: any) => `<div class="card"><span class="badge">existing act</span> <strong>${h(actLabel(a))}</strong> <span class="hint">already in the record. This source adds the quotes below, and any new people named in them. They count once you approve this draft.</span>${a.evidence.filter((q: any) => q.source_id === batch.source_id).map(quote).join('')}</div>`).join('') : ''}</div>`; }).join('')}
${draft ? `<div class="card noprint sticky-approve" style="padding:12px 14px"><details style="margin:0 0 8px"><summary class="hint">Unticked something? Add a reason (optional, kept in the history)</summary><label for="dnote" class="sr">Why are you dropping the unticked items?</label><input id="dnote" name="note" placeholder="e.g. second-hand account only; date contradicts other sources"></details><p class="row" style="margin:0">${own ? '<span class="hint"><strong>A colleague has to approve this.</strong> You handed this source in, and your organisation uses the two-person rule.</span>' : `<button class="btn">Approve what's ticked</button>`}</p></div></form>
<form method="post" class="noprint" style="margin:10px 0"><button class="btn bad" name="decision" value="reject">Reject everything from this source</button></form>` : ''}
${admin && batch.source_id ? `<details class="noprint card" style="margin:18px 0"><summary><strong>Read this document again with a note</strong></summary><p class="hint">For coding mistakes only, when the source is right but the AI misread it. Write what it got wrong; it reads the same source again and you review a fresh draft. It can only use what the source says.</p><form method="post" action="/sources/${h(batch.source_id)}/recode"><label for="rnote">Your note to the AI</label><textarea id="rnote" name="note" required placeholder="e.g. The 15-year-old boy is one of the 11 bodies, not a separate victim."></textarea><p><button class="btn ghost">Read it again</button></p></form>${draft ? '<p class="hint">This draft will be set aside.</p>' : ''}</details>` : ''}
<h2>People and groups in this draft</h2>
<table><thead><tr><th>Name</th><th>Type</th><th>Description</th></tr></thead><tbody>${actors.map((a: any) => `<tr><td><a href="/actors/${a.id}">${h(a.name)}</a></td><td>${h(a.kind)}${a.count_min ? `<br><span class="hint">at least ${a.count_min}${a.identified_count ? `, ${a.identified_count} identified` : ''}</span>` : ''}</td><td>${h(a.description || '')}</td></tr>`).join('')}</tbody></table>
${admin && batch.source_id ? `<details class="fold noprint"><summary>Delete this document and everything drafted from it</summary>${delForm(batch.source_id)}</details>` : ''}`, '/', org);
}

async function batchDecide(req: Request, env: Env, id: string, user: string) {
  const f = await req.formData();
  const d = f.get('decision') === 'approve' ? 'approve' : 'reject';
  await D.decideBatch(env, id, d, user, 'web');
  return Response.redirect(new URL(`/batches/${id}`, req.url).toString(), 303);
}

const kindLabel = (k: string) => ({ person: 'Person', group: 'Group', armed_group: 'Armed group', state_force: 'State force', institution: 'Institution' } as Record<string, string>)[k] || String(k || '').replace(/_/g, ' ');
async function actorsList(env: Env, org: string) {
  const list = await D.listActors(env) as any[];
  return page('People and groups', `<h1>People and groups</h1><p class="sub">Everyone named in your approved events: victims, perpetrators, commanders and witnesses. Open a name to see every act they're involved in.</p>
<table><thead><tr><th>Name</th><th>Type</th><th>As perpetrator</th><th>As victim</th></tr></thead><tbody>${list.map(a => `<tr><td><a href="/actors/${a.id}">${h(a.name)}</a></td><td>${h(kindLabel(a.kind))}</td><td>${a.as_perp || ''}</td><td>${a.as_victim || ''}</td></tr>`).join('')}</tbody></table>`, '/actors', org);
}

async function actorPage(env: Env, id: string, org: string, admin = false, msg?: string | null) {
  const w = await D.whoDidWhat(env, id) as any;
  if (!w) return page('Not found', '<h1>Not found</h1>', '/actors', org);
  const a = w.actor;
  if (a.status === 'merged' && a.merged_into) return new Response(null, { status: 302, headers: { location: `/actors/${a.merged_into}` } });
  let aliases: string[] = []; try { aliases = JSON.parse(a.aliases || '[]'); } catch {}
  const others = admin && a.status === 'approved' ? (await D.listActors(env) as any[]).filter(x => x.id !== a.id) : [];
  const prot = a.sensitive && a.pseudonym;
  const shown = prot ? a.pseudonym : a.name;
  return page(shown, `${notice(msg)}<p class="hint"><a href="/actors">People and groups</a> / ${h(shown)}</p><h1>${h(shown)}</h1>
${aliases.length ? `<p class="hint">Also recorded as: ${aliases.map(h).join('; ')}</p>` : ''}
${prot ? `<div class="warnbox"><strong>Protected identity.</strong> This person is shown under a pseudonym everywhere, including in what is sent to the AI for analysis. ${admin ? `Name on record: ${h(a.name)}. ` : 'Administrators can see the name on record. '}The name may still appear inside quotes and in the original source.</div>` : ''}
<div class="row">${badge(a.kind)}${a.count_min ? `<span class="hint">at least ${a.count_min}${a.identified_count ? `, ${a.identified_count} identified` : ''}</span>` : ''}</div>${a.description ? `<p>${h(a.description)}</p>` : ''}
<h2>Involved in ${w.acts.length} act${w.acts.length === 1 ? '' : 's'}</h2>
${w.acts.length ? '' : '<p class="hint">No approved act names this entry yet. It appears here once a draft that mentions it is approved.</p>'}
<table><thead><tr><th>When</th><th>Act</th><th>Role</th><th>Others involved</th><th>Case</th></tr></thead><tbody>${w.acts.map((x: any) => `<tr><td>${h(x.date_text || '')}<br><span class="hint">${h(x.place_name || '')}</span></td><td>${h(x.act_label || x.act_type)} ${badge(x.confidence)}</td><td>${h(x.role_detail || x.role)}</td><td>${h(x.others || '')}</td><td><a href="/events/${x.event_id}">${h(x.event_title)}</a></td></tr>`).join('')}</tbody></table>
${w.mergedIn.length ? `<h2>Merged into this entry</h2><p class="hint">These entries were found to be the same ${a.kind === 'person' ? 'person' : 'group'}. Their roles now show above. Each merge is in the activity log with its reason.</p><table><tbody>${w.mergedIn.map((x: any) => `<tr><td>${h(x.name)}</td><td>${admin ? `<form method="post" action="/actors/${h(x.id)}/unmerge"><button class="btn ghost">Undo this merge</button></form>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
${others.length ? `<details class="card noprint" style="margin:18px 0"><summary><strong>Same ${a.kind === 'person' ? 'person' : 'group'} as another entry? Merge them</strong></summary>
<p class="hint">Use this when two entries are the same person or group under two spellings or names. Every role moves to the entry you choose, this name is kept there as "also recorded as", and nothing is deleted. The merge is logged with your reason and can be undone.</p>
<form method="post" action="/actors/${h(a.id)}/merge"><label for="into">Merge "${h(shown)}" into</label><select id="into" name="into" required><option value="">Choose…</option>${others.map(x => `<option value="${h(x.id)}">${h(x.name)} (${h(x.kind)})</option>`).join('')}</select>
<label for="mnote">How do you know they are the same?</label><input id="mnote" name="note" required placeholder="e.g. same commander: two spellings of the name in the two testimonies">
<p><button class="btn">Merge</button></p></form></details>` : ''}`, '/actors', org);
}

function helpPage(org: string, twoPerson: boolean) {
  const site = 'https://evidencedesk.org';
  return page('Help', `<h1>Help</h1><p class="sub">How this workspace works, in short. The full guides are on the Evidence Desk website.</p>
<div class="card"><h2 style="margin-top:0">The steps</h2><ol>
<li><strong>Open a case</strong> under Cases: one investigation or dossier.</li>
<li><strong>Hand in documents</strong> for it: testimonies, reports, links. Under “More details” you can say what the person consented to and how the material reached you. Each file gets a fingerprint.</li>
<li><strong>Let the AI read it.</strong> On the home page, press "Let the AI read it" and the AI proposes events, acts and people, with the exact quotes. The bar at the top of every page shows how far it is. A long report is read in several parts at the same time, which is faster; its draft then says so and asks you to check that nothing is listed twice.</li>
<li><strong>Review.</strong> Open the draft under "Waiting for review". Untick what the source doesn't support and approve the rest. Nothing counts until this step.${twoPerson ? ' Here a second person approves: you can\'t approve a source you handed in yourself.' : ''}</li>
<li><strong>Read the case:</strong> map, timeline, narrative, what's missing and the legal analysis. Under Law, tick the treaties your work rests on: the analysis quotes only those.</li>
<li><strong>Draft the submission:</strong> on the case, open "Draft submission", choose where it goes (the African Commission, the UN Human Rights Committee, or a general brief for your lawyer) and answer a few questions the testimonies can't answer, such as what was tried inside the country. The AI drafts the document with a footnote on every fact and the treaty text quoted from the law library. What you left empty is listed as an open point. Download it as a Word file for your lawyer: it is a draft, never legal advice.</li>
<li><strong>Export</strong> the case as a ZIP for a lawyer, with the originals, fingerprints and the activity log.</li></ol></div>
<div class="card"><h2 style="margin-top:0">Correcting things</h2><ul>
<li><strong>A fact is wrong because the source is thin:</strong> hand in more evidence. Facts can't be typed in or edited.</li>
<li><strong>The AI misread a good source:</strong> on the draft, use "Read this source again with a note".</li>
<li><strong>An approved item turns out wrong:</strong> withdraw it with a reason. It stays in the history.</li>
<li><strong>The same person or group appears twice:</strong> open one of the two under People and use "Merge them".</li></ul></div>
<div class="card"><h2 style="margin-top:0">Checking the evidence</h2><ul>
<li>Under every quote you see whether it <strong>matches the source word for word</strong>, was not found, or could not be checked (scans and images).</li>
<li>"Integrity check" next to each source shows its fingerprint and tells you whether the stored file is unchanged.</li>
<li>Administrators can read the activity log under Admin.</li></ul></div>
<div class="card"><h2 style="margin-top:0">Staying safe</h2><ul>
<li>Don't send sensitive testimonies to an outside AI service. For real casework, use an open-source model on a server your organisation controls.</li>
<li>Before a source goes to the AI, a pre-check reads it for text written to give orders to an AI. A source that passes shows “Pre-check passed”. One that doesn't is held, and an administrator reads the passage and decides. It is a first look and can miss things: the review of every draft by a person stays the real safeguard.</li>
<li>An organisation can set up two AIs: a powerful one for public and training material, and a secure one for sensitive material. You choose one for each document when you hand it in, the secure one unless you change it. A case or an analysis that reads several documents uses the secure AI as soon as one of them is sensitive. Every choice is in the activity log.</li>
<li>The Safety menu at the top right shows the AIs, and holds the kill switch, which deletes everything in this workspace.</li></ul></div>
<p><a class="btn" href="${site}/methodology/" rel="noopener">Coding methodology</a> <a class="btn ghost" href="${site}/security/" rel="noopener">Security</a> <a class="btn ghost" href="${site}/install/" rel="noopener">Install guide</a></p>`, '/help', org);
}

async function searchPage(env: Env, q: string, org: string) {
  const res = q ? await D.search(env, q) as any[] : [];
  const link = (r: any) => r.entity === 'event' ? `/events/${r.id}` : r.entity === 'actor' ? `/actors/${r.id}` : r.entity === 'decision' ? `/decisions/${r.id}` : null;
  return page('Search', `<h1>Search</h1><p class="sub">Search the approved record: events, people and groups, and the decisions in your law library.</p><form class="row" role="search"><label for="q" class="skip">Search</label><input id="q" name="q" value="${h(q)}" placeholder="A name, a place, an act" style="flex:1"><button class="btn">Search</button></form>
${q ? `<p class="hint">${res.length} results</p>${res.map(r => `<div class="card"><span class="badge">${h(r.entity)}</span> ${link(r) ? `<a href="${link(r)}"><strong>${h(r.title)}</strong></a>` : `<strong>${h(r.title)}</strong>`}<p class="hint" style="margin:4px 0 0">${String(r.snip || '').split('<mark>').map((s: string, i: number) => i ? '<mark>' + h(s.split('</mark>')[0]) + '</mark>' + h(s.split('</mark>')[1] || '') : h(s)).join('')}</p></div>`).join('')}` : ''}`, '/search', org);
}

// Uploaded files are served as downloads, never as pages: a file can't run scripts in the workspace.
const INLINE = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'text/plain']);
async function file(env: Env, key: string) {
  if (!key.startsWith('sources/') || key.includes('..')) return new Response('Not found', { status: 404 });
  const obj = await env.FILES.get(key);
  if (!obj) return new Response('Not found', { status: 404 });
  const type = (obj.httpMetadata?.contentType || '').split(';')[0].trim().toLowerCase();
  const inline = INLINE.has(type);
  const name = key.split('/').pop()!.replace(/[^\w.\- ]/g, '_');
  return new Response(obj.body, { headers: {
    'content-type': inline ? type : 'application/octet-stream',
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"`,
    'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:",
  } });
}

// One tick box per instrument, grouped by family, each with where its text comes from
function lawChecks(on: Set<string>, disabled = false) {
  const fams = [...new Set(L.LAW.map(i => i.family))];
  return fams.map(f => `<fieldset style="border:0;padding:0;margin:14px 0 0"><legend style="font-weight:700;margin-bottom:4px">${h(f)}</legend>${L.LAW.filter(i => i.family === f).map(i => `<label style="display:flex;gap:10px;align-items:flex-start;font-weight:400;margin:8px 0"><input type="checkbox" name="on" value="${h(i.id)}" ${on.has(i.id) ? 'checked' : ''} ${disabled ? 'disabled' : ''} style="width:auto;margin-top:5px"><span><a href="/law/${h(i.id)}">${h(i.title)}</a> <span class="hint">(${i.year}) · ${i.articles.length} ${h(i.unit.toLowerCase())}s · text from ${h(i.publisher)}</span></span></label>`).join('')}</fieldset>`).join('');
}
async function lawPage(env: Env, org: string, admin = false, msg?: string | null) {
  const on = await L.selection(env);
  const decisions = await D.listDecisions(env) as any[];
  return page('Law', `${notice(msg)}<h1>Law library</h1>
<p class="sub">The treaties below come with Evidence Desk, article by article. Tick the ones your work rests on. A legal analysis may quote only the ticked treaties and the decisions in your own library, and every quote is compared with the text in this library.</p>
<form method="post" class="card">${lawChecks(on, !admin)}
${admin ? '<p style="margin-top:16px"><button class="btn">Save the selection</button></p>' : '<p class="hint" style="margin-top:14px">An administrator chooses the selection.</p>'}</form>
<div class="card"><h2 style="margin-top:0">Where the texts come from</h2>
<p>Each text was downloaded from the source named next to it and split into articles by a script. Most come from the University of Minnesota Human Rights Library, a long-standing public collection of these texts, and the African Charter from the African Commission's own site. Nothing was typed or edited by hand. Open a treaty to see its source link, the date it was retrieved and the fingerprint of the downloaded page. This edition of the library was built on ${h(L.LAW_BUILT)}.</p>
<p class="hint">Not in the library: which States have ratified what (check the treaty body's own page), national laws, and case law. Add decisions and local jurisprudence yourself, below.</p></div>
<h2>Your own decisions and case law</h2>
<p>${decisions.length ? `${decisions.length} decision${decisions.length > 1 ? 's' : ''} in your library.` : 'None yet.'} Hand in a decision of a court or treaty body as a file or a link, and the AI codes it as a precedent, finding by finding.</p>
<p><a class="btn ghost" href="/decisions">See your decisions</a> <a class="btn ghost" href="/upload">Hand one in</a></p>`, '/law', org);
}
function instrumentPage(id: string, org: string) {
  const i = L.instrument(id);
  if (!i) return page('Not found', '<h1>Not in the law library</h1><p><a href="/law">Back to the law library</a></p>', '/law', org);
  let part = '';
  return page(i.short, `<p class="hint"><a href="/law">Law library</a> / ${h(i.short)}</p><h1>${h(i.title)}</h1>
<div class="card"><table style="table-layout:fixed;width:100%"><tbody>
<tr><td style="width:34%">Adopted</td><td>${i.year}</td></tr>
<tr><td>Text from</td><td>${h(i.publisher)}</td></tr>
<tr><td>Source page</td><td style="overflow-wrap:anywhere"><a href="${h(safeUrl(i.source_url))}" rel="noopener noreferrer">${h(i.source_url)}</a></td></tr>
<tr><td>Retrieved</td><td>${h(i.retrieved)}</td></tr>
<tr><td>Fingerprint of the downloaded page (SHA-256)</td><td><code style="word-break:break-all">${h(i.sha256)}</code></td></tr>
</tbody></table><p class="hint">The text below is as published on that page on that date, split into articles by a script. For anything you file, check it against the treaty's official publication, which prevails. Whether a State is bound depends on ratification, which is not recorded here.</p>${i.note ? `<div class="warnbox"><strong>About this copy.</strong> ${h(i.note)}</div>` : ''}</div>
${i.articles.map(a => `${a.part && a.part !== part ? `<h2>${h(part = a.part)}</h2>` : ''}<section id="art-${h(a.n)}" style="scroll-margin-top:80px"><h3>${a.n === 'Preamble' ? 'Preamble' : `${h(i.unit)} ${h(a.n)}`}${a.heading ? `: ${h(a.heading)}` : ''}</h3>${a.text.split('\n').map(t => `<p>${h(t)}</p>`).join('')}</section>`).join('')}`, '/law', org);
}

async function decisionsList(env: Env, org: string) {
  const list = await D.listDecisions(env) as any[];
  return page('Decisions', `<h1>Decisions</h1><p class="sub">Decisions of courts and treaty bodies, coded as precedents. The legal analysis of a case can only cite what is here.</p>
${list.length ? `<table><thead><tr><th>Decision</th><th>Body</th><th>Date</th><th>Violations found</th></tr></thead><tbody>${list.map(d => `<tr><td><a href="/decisions/${d.id}">${h(d.reference ? d.reference + ': ' : '')}${h(d.title)}</a> ${d.status === 'draft' ? badge('draft') : ''}</td><td>${h(d.body)}</td><td>${h(d.decision_date || '')}</td><td>${d.violations}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No decisions yet. Hand one in like any other source.</p>'}`, '/decisions', org);
}

async function decisionPage(env: Env, id: string, org: string) {
  const d = await D.getDecision(env, id) as any;
  if (!d) return page('Not found', '<h1>Decision not found</h1>', '/decisions', org);
  return page(d.title, `<p class="hint"><a href="/decisions">Decisions</a> / ${h(d.reference || d.title)}</p>
<h1>${h(d.title)}</h1>
<div class="row">${d.reference ? `<span>${h(d.reference)}</span>` : ''}<span class="hint">${h(d.body)}</span>${d.decision_date ? `<span class="hint">${h(d.decision_date)}</span>` : ''}${badge(d.status)}</div>
<p class="hint">Complainant: ${h(d.complainant || 'not recorded')} · Respondent: ${h(d.respondent || 'not recorded')} · Stage: ${h(d.stage || '')} · Outcome: ${h((d.outcome || '').replace(/_/g, ' '))}</p>
${d.summary ? `<p>${h(d.summary)}</p>` : ''}${safeUrl(d.source_url) ? `<p><a href="${h(safeUrl(d.source_url))}" rel="noopener noreferrer">Read the decision</a></p>` : ''}
<h2>Findings</h2>${findingsTable(d.findings)}
${d.remedies.length ? `<h2>Remedies and recommendations</h2><ul>${d.remedies.map((r: string) => `<li>${h(r)}</li>`).join('')}</ul>` : ''}
${d.events.length ? `<h2>Facts coded from this decision</h2><ul>${d.events.map((e: any) => `<li><a href="/events/${e.id}">${h(e.title)}</a> <span class="hint">${h(e.date_text || '')}</span></li>`).join('')}</ul>` : ''}`, '/decisions', org);
}

const accessibility = `<h1>Accessibility statement</h1>
<p>We want everyone on the team to be able to use this workspace, including people using screen readers, keyboards only, or phones.</p>
<ul><li>Every page can be used with a keyboard, with a visible focus outline and a “skip to content” link.</li>
<li>Charts have text equivalents: the who-did-what-to-whom map is also given as a timeline and a list of acts with their evidence.</li>
<li>Colour is never the only signal: levels and roles are also written out.</li>
<li>Pages follow the system text size and work at 200% zoom.</li></ul>
<p>If something does not work for you, tell the workspace administrator and we will fix it.</p>`;
