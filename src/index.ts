import * as D from './db';
import type { ClaudeEnv as Env } from './claude';
import { codeSource, reviewCase, writeNarrative, analyseCase, PermanentError, MAX_PDF_MB } from './claude';
import { handleMcp } from './mcp';
import { handleApi } from './api';
import { ensureMigrated, SCHEMA_VERSION } from './migrate';
import { currentUser, type User } from './auth';
import { adminPage, adminPost, loadExamples, wipePage } from './admin';
import { page, h, badge, actLabel, who, quote, checksList, networkSvg, autoNarrative, savedNarrative, faviconSvg, legalSection, findingsTable } from './ui';

const VERSION = '0.2.3';

// Security headers on every response
function secure(res: Response, isPublicAsset = false) {
  const r = new Response(res.body, res);
  const h = r.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if (!isPublicAsset && !h.has('cache-control')) h.set('Cache-Control', 'no-store');
  return r;
}

const refuse = (title: string, body: string, status: number) =>
  new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font:16px/1.6 system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 20px;color:#14202e"><h1 style="font-size:24px">${title}</h1><p>${body}</p></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

async function enqueue(req: Request, env: Env, job: any, back: string) {
  if (!env.ANTHROPIC_API_KEY) return Response.redirect(new URL(back.replace(/msg=\w+/, 'msg=nokey'), req.url).toString(), 303);
  if (job.job === 'code') await env.DB.prepare("UPDATE sources SET queue_status='coding', queue_started=datetime('now') WHERE id=?").bind(job.id).run();
  await env.JOBS!.send(job);
  return Response.redirect(new URL(back, req.url).toString(), 303);
}

export default {
  // Background jobs: Claude can take minutes on long reports, so it runs here, with retries.
  async queue(batch: MessageBatch<any>, env: Env) {
    await ensureMigrated(env.DB);
    for (const msg of batch.messages) {
      const j = msg.body;
      try {
        if (j.job === 'code') await codeSource(env, j.id);
        if (j.job === 'review') await reviewCase(env, j.id, j.forum);
        if (j.job === 'narrative') await writeNarrative(env, j.id);
        if (j.job === 'legal') await analyseCase(env, j.id, j.forum);
        msg.ack();
      } catch (e: any) {
        console.error(`Job ${j.job} ${j.id} failed: ${e?.message}`);
        // Retrying a rejected request or a bad file only repeats the error, so drop it.
        if (e instanceof PermanentError) msg.ack(); else msg.retry({ delaySeconds: 30 });
      }
    }
  },
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (p === '/favicon.svg') return secure(new Response(faviconSvg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' } }), true);
    if (p === '/health') return secure(Response.json({ ok: true, version: VERSION, schema: SCHEMA_VERSION }));
    await ensureMigrated(env.DB);
    // Other software uses API keys on /api/v1 (Cloudflare Access lets this path through).
    if (p.startsWith('/api/v1/')) {
      if (env.DEMO_MODE === 'true') return secure(Response.json({ error: 'The demo has no API' }, { status: 404 }));
      return secure(await handleApi(req, env, p));
    }
    if (env.DEMO_MODE === 'true') await loadExamples(env, 'demo-setup');
    const u = await currentUser(req, env);
    if (!u) return secure(refuse('Sign-in required', 'This workspace is private. Open it through your organisation\'s sign-in link.', 403));
    if (u.demo && req.method !== 'GET') return secure(refuse('This is a read-only demo', 'Install your own copy to hand in sources and run Claude. <a href="/">Back to the demo</a>.', 403));
    return secure(await this.route(req, env, u, url, p));
  },

  async route(req: Request, env: Env, u: User, url: URL, p: string): Promise<Response> {
    const user = u.email;
    const org = env.ORG_NAME || 'Evidence Desk';
    try {
      if (p === '/mcp') return env.MCP_ENABLED === 'true' ? handleMcp(req, env, user) : new Response('Not found', { status: 404 });
      if (p === '/admin' || p.startsWith('/admin/')) {
        if (!u.admin) return refuse('Admins only', 'Ask an administrator of this workspace.', 403);
        if (p === '/admin/wipe' && req.method !== 'POST') return wipePage(env, org);
        return req.method === 'POST' ? adminPost(req, env, u, p, org) : adminPage(env, u, org);
      }
      if (p === '/') return home(env, org, url.searchParams.get('msg'), u.admin);
      if (p === '/upload') return req.method === 'POST' ? uploadPost(req, env, user) : uploadForm(org);
      if (p === '/events') return eventsList(env, org);
      let m;
      if ((m = p.match(/^\/events\/([\w]+)$/))) return casePage(env, m[1], org, url.searchParams.get('msg'));
      if ((m = p.match(/^\/events\/([\w]+)\/(review|narrative|legal)$/)) && req.method === 'POST') return enqueue(req, env, { job: m[2], id: m[1], forum: String((await req.formData()).get('forum') || '') }, `/events/${m[1]}?msg=${m[2]}`);
      if ((m = p.match(/^\/queue\/([\w]+)\/code$/)) && req.method === 'POST') return enqueue(req, env, { job: 'code', id: m[1] }, '/?msg=code');
      if ((m = p.match(/^\/queue\/([\w]+)\/stop$/)) && req.method === 'POST') { await D.stopCoding(env, m[1], user); return Response.redirect(new URL('/?msg=stopped', req.url).toString(), 303); }
      if ((m = p.match(/^\/sources\/([\w]+)\/delete$/)) && req.method === 'POST') {
        if (!u.admin) return refuse('Administrators only', 'Only an administrator can delete a source.', 403);
        await D.deleteSource(env, m[1], user); return Response.redirect(new URL('/?msg=deleted', req.url).toString(), 303);
      }
      if ((m = p.match(/^\/batches\/([\w]+)$/))) {
        if (req.method === 'POST' && !u.admin) return refuse('Reviewers only', 'Only an administrator can approve or reject a batch.', 403);
        return req.method === 'POST' ? batchDecide(req, env, m[1], user) : batchPage(env, m[1], org, u.admin);
      }
      if (p === '/actors') return actorsList(env, org);
      if (p === '/decisions') return decisionsList(env, org);
      if ((m = p.match(/^\/decisions\/([\w]+)$/))) return decisionPage(env, m[1], org);
      if ((m = p.match(/^\/actors\/([\w]+)$/))) return actorPage(env, m[1], org);
      if (p === '/search') return searchPage(env, url.searchParams.get('q') || '', org);
      if ((m = p.match(/^\/files\/(.+)$/))) return file(env, decodeURIComponent(m[1]));
      if (p === '/accessibility') return page('Accessibility statement', accessibility, p, org);
      return page('Not found', '<h1>Page not found</h1><p><a href="/">Back home</a></p>', p, org);
    } catch (e: any) {
      return page('Error', `<h1>Something went wrong</h1><p>${h(e.message)}</p>`, p, org);
    }
  },
};

const MSG: Record<string, string> = {
  code: 'Claude is coding this source. A short text takes a minute or two, a long report 5 to 10 minutes. The draft then appears under “Waiting for review”.',
  stopped: 'Stopped. Nothing from this job will be saved. If Claude was already answering, that answer still counts toward your API bill.',
  deleted: 'Deleted, with its file and everything coded from it.',
  wiped: 'Everything has been deleted. The workspace is empty.',
  review: 'Claude is checking this case. Refresh in a minute to see the legal review.',
  narrative: 'Claude is writing the court narrative. Refresh in a minute.',
  legal: 'Claude is building the legal analysis. Refresh in a minute or two.',
  nokey: 'The Claude API key is not set yet. Add ANTHROPIC_API_KEY as a Cloudflare secret to switch this on.',
};
const delForm = (id: string) => `<details class="del" style="display:inline-block;margin-left:6px"><summary class="btn ghost" style="display:inline-block">Delete</summary><form method="post" action="/sources/${id}/delete" style="margin-top:6px"><span class="hint">Deletes the file and anything coded from it. This can't be undone.</span><br><button class="btn bad">Yes, delete it</button></form></details>`;
const notice = (m?: string | null) => m && MSG[m] ? `<div class="card" role="status" style="background:var(--accent-bg)">${MSG[m]}</div>` : '';

async function home(env: Env, org: string, msg?: string | null, admin = false) {
  const s = await D.stats(env);
  // A job that crashed (for example out of memory) never reports back: after 20 minutes, show it as failed.
  await env.DB.prepare("UPDATE sources SET queue_status='coded' WHERE queue_status IN ('coding','failed') AND id IN (SELECT source_id FROM batches)").run();
  await env.DB.prepare("UPDATE sources SET queue_status='failed', notes=coalesce(notes,'') || '\nCoding stopped without finishing. The file may be too big. Try a smaller file, or Code now to retry.' WHERE queue_status='coding' AND (queue_started IS NULL OR queue_started < datetime('now','-20 minutes'))").run();
  const queue = (await env.DB.prepare("SELECT id,title,url,file_key,created_by,created_at,queue_status,notes FROM sources WHERE queue_status IN ('waiting','coding','failed','stopped') ORDER BY created_at").all()).results as any[];
  const drafts = await D.listBatches(env, 'draft') as any[];
  const events = (await D.listEvents(env) as any[]).slice(0, 6);
  return page('Home', `
${notice(msg)}<h1>${h(org)}</h1><p class="sub">Hand in testimonies and reports, check what is missing, and see who did what to whom.</p>
<div class="grid">
 <div class="stat"><b>${s.events}</b><span>Events</span></div><div class="stat"><b>${s.acts}</b><span>Acts</span></div>
 <div class="stat"><b>${s.actors}</b><span>People and groups</span></div><div class="stat"><b>${s.sources}</b><span>Sources</span></div>
</div>
<h2>Waiting for review (${drafts.length})</h2>
${drafts.length ? drafts.map(b => `<div class="card"><div class="row"><strong><a href="/batches/${b.id}">${h(b.source_title)}</a></strong>${badge('draft')}</div><p class="hint">Coded by ${h(b.created_by)} via ${h(b.via)} · ${h(b.created_at)}</p></div>`).join('') : '<p class="hint">Nothing to review.</p>'}
<h2>Handed in, waiting to be coded (${queue.length})</h2>
${queue.length ? `<table><thead><tr><th>Source</th><th>Handed in</th><th>Status</th></tr></thead><tbody>${queue.map(q => `<tr><td>${h(q.title)}${q.url ? `<br><a href="${h(q.url)}" rel="noopener">${h(q.url)}</a>` : ''}${q.file_key ? `<br><a href="/files/${encodeURIComponent(q.file_key)}">Uploaded file</a>` : ''}</td><td>${h(q.created_by)}<br><span class="hint">${h(q.created_at)}</span></td><td>${q.queue_status === 'coding' ? `<span class="badge b-draft">Claude is coding…</span><span class="hint" style="display:block;margin:4px 0">Long reports take 5 to 10 minutes. Reload to check.</span><form method="post" action="/queue/${q.id}/stop" style="display:inline"><button class="btn ghost">Stop</button></form>` : `${q.queue_status === 'stopped' ? '<span class="badge">stopped</span> ' : ''}${q.queue_status === 'failed' ? `<span class="badge b-rejected">failed</span> ${q.notes ? `<span class="hint" style="display:block;margin:4px 0">${h(String(q.notes).trim().split('\n').pop()!.replace(/^Coding failed: /, ''))}</span>` : ''}` : ''}<form method="post" action="/queue/${q.id}/code" style="display:inline"><button class="btn ghost">Code now</button></form>`}${admin ? delForm(q.id) : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">Queue is empty. <a href="/upload">Hand in a source</a>.</p>'}
<h2>Recent cases</h2>${eventsTable(events)}
${!events.length && admin ? `<form method="post" action="/admin/examples" class="card"><strong>Empty workspace.</strong> Load two public example cases to see how it works (Human Rights Watch on Goma, and an African Commission decision). <p><button class="btn">Load the examples</button></p></form>` : ''}`, '/', org);
}

function eventsTable(events: any[]) {
  if (!events.length) return '<p class="hint">No cases yet.</p>';
  return `<table><thead><tr><th>Case</th><th>When</th><th>Acts</th><th>Court readiness</th></tr></thead><tbody>${events.map(e =>
    `<tr><td><a href="/events/${e.id}">${h(e.title)}</a>${e.place_name ? `<br><span class="hint">${h(e.place_name)}</span>` : ''} ${e.status === 'draft' ? badge('draft') : ''}</td><td>${h(e.date_text || e.date_start || '')}</td><td>${e.acts}</td><td>${e.readiness ? badge(e.readiness) : '<span class="hint">not reviewed</span>'}</td></tr>`).join('')}</tbody></table>`;
}

function uploadForm(org: string, done?: string) {
  return page('Hand in a source', `
<h1>Hand in a source</h1><p class="sub">A report, press release, written testimony, or the transcript of an oral testimony. It goes into the queue, and Claude codes it into events, acts and people for review.</p>
${done ? `<div class="card" role="status" style="background:var(--accent-bg)"><strong>Received.</strong> It is in the queue as ${h(done)}.</div>` : ''}
<form class="card" method="post" enctype="multipart/form-data">
 <label for="title">Title</label><input id="title" name="title" required placeholder="e.g. Testimony of a market trader, Goma">
 <label for="kind">Type</label><select id="kind" name="kind"><option value="report">Report or press release</option><option value="written_testimony">Written testimony</option><option value="oral_testimony">Oral testimony (transcript)</option><option value="document">Other document</option><option value="media">Photo or video</option></select>
 <label for="author_org">From</label><input id="author_org" name="author_org" placeholder="Organisation or person who produced it">
 <label for="url">Link</label><input id="url" name="url" type="url" placeholder="https://">
 <label for="file">File</label><input id="file" name="file" type="file" accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.mp3,.m4a,.mp4"><p class="hint">PDF, Word (.docx), text or image. PDFs up to ${MAX_PDF_MB} MB: for a bigger report, save only the pages you need. Audio is stored, but needs a transcript before coding.</p>
 <label for="text">Or paste the text</label><textarea id="text" name="text"></textarea>
 <p class="hint">Testimonies can identify people at risk. Only hand in what your organisation is allowed to store here.</p>
 <p><button class="btn" type="submit">Hand in</button></p>
</form>`, '/upload', org);
}

async function uploadPost(req: Request, env: Env, user: string) {
  const f = await req.formData();
  const file = f.get('file') as File | null;
  const r = await D.queueSource(env, { title: String(f.get('title') || 'Untitled'), kind: String(f.get('kind') || 'report'), author_org: String(f.get('author_org') || ''), url: String(f.get('url') || ''), text: String(f.get('text') || ''), file: file && typeof file !== 'string' ? file : undefined }, user);
  if (env.ANTHROPIC_API_KEY && (env as any).AUTO_CODE === 'true') { await env.DB.prepare("UPDATE sources SET queue_status='coding' WHERE id=?").bind(r.source_id).run(); await env.JOBS!.send({ job: 'code', id: r.source_id }); }
  return uploadForm(env.ORG_NAME || 'Evidence Desk', r.source_id);
}

async function eventsList(env: Env, org: string) {
  return page('Cases', `<h1>Cases</h1><p class="sub">Each case is an event grouping acts.</p>${eventsTable(await D.listEvents(env) as any[])}`, '/events', org);
}

function actBlock(a: any) {
  return `<div class="card"><div class="row"><strong>${h(actLabel(a))}</strong>${badge(a.confidence)}${a.status === 'draft' ? badge('draft') : ''}</div>
<p class="hint" style="margin:2px 0 8px">${h([a.date_text, a.place_name].filter(Boolean).join(' · ') || 'Date and place unknown')}${a.victim_count_min ? ` · at least ${a.victim_count_min} victims` : ''}</p>
${a.description ? `<p style="margin:0 0 8px">${h(a.description)}</p>` : ''}
<div>${a.participants.map(who).join('')}</div>${a.evidence.map(quote).join('')}</div>`;
}

async function casePage(env: Env, id: string, org: string, msg?: string | null) {
  const cf = await D.getCaseFile(env, id);
  if (!cf) return page('Not found', '<h1>Case not found</h1>', '/events', org);
  const { event: e, acts, checks, latest_review: r, responses } = cf as any;
  const narrative = await D.latestNarrative(env, id);
  const legal = await D.latestLegalAnalysis(env, id);
  const high = checks.filter((c: any) => c.level === 'high').length, med = checks.filter((c: any) => c.level === 'medium').length;
  return page(e.title, `
${notice(msg)}<p class="hint noprint"><a href="/events">Cases</a> / ${h(e.title)}</p>
<h1>${h(e.title)}</h1>
<div class="row">${e.date_text ? `<span>${h(e.date_text)}</span>` : ''}${e.place_name ? `<span class="hint">${h(e.place_name)}</span>` : ''}${badge(e.status)}${r ? badge(r.readiness) : ''}</div>
${e.summary ? `<p>${h(e.summary)}</p>` : ''}
<nav class="toc noprint" aria-label="On this page"><a href="#story">Narrative</a> · <a href="#map">Who did what to whom</a> · <a href="#timeline">Timeline</a> · <a href="#legal">Legal analysis</a> · <a href="#gaps">What is missing</a> · <a href="#acts">Acts and evidence</a> · <a href="javascript:print()">Print or save as PDF</a></nav>

<h2 id="story">Narrative</h2>
<form method="post" action="/events/${e.id}/narrative" class="noprint" style="margin:0 0 10px"><button class="btn ghost">${narrative ? 'Rewrite' : 'Write'} the court narrative with Claude</button></form>
<div class="card">${narrative ? `<p class="hint">${h(narrative.title || 'Narrative')} · written by ${h(narrative.created_by)} via ${h(narrative.via)} · ${h(narrative.created_at)}</p>${savedNarrative(narrative)}` : `<p class="hint">Drafted automatically from the records. Use the button above for a version written by Claude.</p>${autoNarrative(acts)}`}</div>

<h2 id="map">Who did what to whom</h2>${networkSvg(acts)}

<h2 id="timeline">Timeline</h2>
<ol class="timeline">${acts.map((a: any) => `<li><span class="when">${h(a.date_text || 'Date unknown')}</span> <span class="where">${h(a.place_name || '')}</span><br>${h(actLabel(a))}: ${h(a.participants.filter((p: any) => p.role === 'perpetrator' || p.role === 'commander').map((p: any) => p.name).join(', ') || 'perpetrator unknown')} against ${h(a.participants.filter((p: any) => p.role === 'victim').map((p: any) => p.name).join(', ') || 'victims unknown')}</li>`).join('')}</ol>

<h2 id="legal">Legal analysis</h2>
<form method="post" action="/events/${e.id}/legal" class="row noprint" style="margin:0 0 10px"><label for="lforum" style="margin:0">Focus</label><select id="lforum" name="forum" style="width:auto"><option value="">All realistic forums</option><option>International Criminal Court</option><option>African Commission on Human and Peoples' Rights</option><option>African Court on Human and Peoples' Rights</option><option>UN special procedures</option><option>National courts</option><option>Universal jurisdiction</option></select><button class="btn">${legal ? 'Run again' : 'Build the legal analysis'}</button></form>
${legalSection(legal)}

<h2 id="gaps">What is missing</h2>
<form method="post" action="/events/${e.id}/review" class="row noprint" style="margin:0 0 10px"><label for="forum" style="margin:0">Forum</label><select id="forum" name="forum" style="width:auto"><option value="">Let Claude choose</option><option>International Criminal Court</option><option>National military court</option><option>African Commission on Human and Peoples' Rights</option><option>UN special procedures (urgent appeal)</option><option>UN Fact-Finding Mission or Commission of Inquiry</option></select><button class="btn">${r ? 'Check again' : 'Check this case for court'}</button></form>
${r ? `<div class="card"><div class="row"><strong>Legal review</strong>${badge(r.readiness)}${r.forum ? `<span class="hint">Forum: ${h(r.forum)}</span>` : ''}</div><p>${h(r.summary)}</p>
${r.missing.length ? `<h3>Key facts missing</h3><ul>${r.missing.map((m: any) => `<li>${m.priority ? `<span class="lvl ${h(m.priority)}">${h(m.priority)}</span>` : ''}<strong>${h(m.fact)}</strong>. ${h(m.why)}</li>`).join('')}</ul>` : ''}
${r.follow_up.length ? `<h3>Go back and ask</h3><ol>${r.follow_up.map((f: any) => `<li>${f.to ? `<strong>${h(f.to)}:</strong> ` : ''}${h(f.question)}</li>`).join('')}</ol>` : ''}
${r.guidance.length ? `<h3>Guidance for the next testimonies</h3><ul>${r.guidance.map((g: any) => `<li>${h(g)}</li>`).join('')}</ul>` : ''}
<p class="hint">Reviewed by ${h(r.created_by)} via ${h(r.via)} · ${h(r.created_at)}</p></div>` : `<p class="hint">No legal review yet.</p>`}
<div class="card"><div class="row"><strong>Automatic checks</strong><span class="hint">${high} serious · ${med} to strengthen</span></div>${checksList(checks)}</div>

<h2 id="acts">Acts and evidence</h2>${acts.map(actBlock).join('')}
${responses.length ? `<h2>Responses</h2><ul>${responses.map((x: any) => `<li>${h(x.date_text || '')} ${h(x.actor_name || '')}: ${h(x.action)}${x.result ? ` (${h(x.result)})` : ''}</li>`).join('')}</ul>` : ''}`, '/events', org);
}

async function batchPage(env: Env, id: string, org: string, admin = false) {
  const b = await D.getBatch(env, id);
  if (!b) return page('Not found', '<h1>Batch not found</h1>', '/', org);
  const { batch, events, actors } = b as any;
  const nActs = events.reduce((s: number, e: any) => s + e.acts.length, 0);
  return page(`Review: ${batch.source_title}`, `
<p class="hint"><a href="/">Home</a> / Review</p>
<h1>Review: ${h(batch.source_title)}</h1>
<div class="row">${badge(batch.status)}<span class="hint">${events.length} events · ${nActs} acts · ${actors.length} people and groups · coded by ${h(batch.created_by)} via ${h(batch.via)}</span></div>
${batch.source_url ? `<p><a href="${h(batch.source_url)}" rel="noopener">Open the original source</a></p>` : ''}
${batch.summary ? `<p>${h(batch.summary)}</p>` : ''}
${admin && batch.source_id ? `<p class="noprint">${delForm(batch.source_id)}</p>` : ''}
${batch.flags.length ? `<div class="card flags"><strong>Check these before approving</strong><ul>${batch.flags.map((f: string) => `<li>${h(f)}</li>`).join('')}</ul></div>` : ''}
${batch.status === 'draft' ? `<form method="post" class="row noprint" style="margin:14px 0"><button class="btn" name="decision" value="approve">Approve all</button><button class="btn bad" name="decision" value="reject">Reject</button><span class="hint">Approving makes the records part of the database. You can still edit later.</span></form>` : ''}
${events.map((cf: any) => `<h2><a href="/events/${cf.event.id}">${h(cf.event.title)}</a></h2><p class="hint">${h([cf.event.date_text, cf.event.place_name].filter(Boolean).join(' · '))}</p>${cf.event.summary ? `<p>${h(cf.event.summary)}</p>` : ''}${cf.acts.map(actBlock).join('')}`).join('')}
<h2>People and groups in this batch</h2>
<table><thead><tr><th>Name</th><th>Type</th><th>Description</th></tr></thead><tbody>${actors.map((a: any) => `<tr><td><a href="/actors/${a.id}">${h(a.name)}</a></td><td>${h(a.kind)}${a.count_min ? `<br><span class="hint">at least ${a.count_min}${a.identified_count ? `, ${a.identified_count} identified` : ''}</span>` : ''}</td><td>${h(a.description || '')}</td></tr>`).join('')}</tbody></table>`, '/', org);
}

async function batchDecide(req: Request, env: Env, id: string, user: string) {
  const f = await req.formData();
  const d = f.get('decision') === 'approve' ? 'approve' : 'reject';
  await D.decideBatch(env, id, d, user, 'web');
  return Response.redirect(new URL(`/batches/${id}`, req.url).toString(), 303);
}

async function actorsList(env: Env, org: string) {
  const list = await D.listActors(env) as any[];
  return page('People and groups', `<h1>People and groups</h1><p class="sub">Victims, perpetrators, commanders and witnesses across all cases.</p>
<table><thead><tr><th>Name</th><th>Type</th><th>As perpetrator</th><th>As victim</th></tr></thead><tbody>${list.map(a => `<tr><td><a href="/actors/${a.id}">${h(a.name)}</a></td><td>${h(a.kind)}</td><td>${a.as_perp || ''}</td><td>${a.as_victim || ''}</td></tr>`).join('')}</tbody></table>`, '/actors', org);
}

async function actorPage(env: Env, id: string, org: string) {
  const w = await D.whoDidWhat(env, id) as any;
  if (!w) return page('Not found', '<h1>Not found</h1>', '/actors', org);
  const a = w.actor;
  return page(a.name, `<p class="hint"><a href="/actors">People and groups</a> / ${h(a.name)}</p><h1>${h(a.name)}</h1>
<div class="row">${badge(a.kind)}${a.count_min ? `<span class="hint">at least ${a.count_min}${a.identified_count ? `, ${a.identified_count} identified` : ''}</span>` : ''}</div>${a.description ? `<p>${h(a.description)}</p>` : ''}
<h2>Involved in ${w.acts.length} acts</h2>
<table><thead><tr><th>When</th><th>Act</th><th>Role</th><th>Others involved</th><th>Case</th></tr></thead><tbody>${w.acts.map((x: any) => `<tr><td>${h(x.date_text || '')}<br><span class="hint">${h(x.place_name || '')}</span></td><td>${h(x.act_label || x.act_type)} ${badge(x.confidence)}</td><td>${h(x.role_detail || x.role)}</td><td>${h(x.others || '')}</td><td><a href="/events/${x.event_id}">${h(x.event_title)}</a></td></tr>`).join('')}</tbody></table>`, '/actors', org);
}

async function searchPage(env: Env, q: string, org: string) {
  const res = q ? await D.search(env, q) as any[] : [];
  const link = (r: any) => r.entity === 'event' ? `/events/${r.id}` : r.entity === 'actor' ? `/actors/${r.id}` : r.entity === 'decision' ? `/decisions/${r.id}` : null;
  return page('Search', `<h1>Search</h1><form class="row" role="search"><label for="q" class="skip">Search</label><input id="q" name="q" value="${h(q)}" placeholder="A name, a place, an act" style="flex:1"><button class="btn">Search</button></form>
${q ? `<p class="hint">${res.length} results</p>${res.map(r => `<div class="card"><span class="badge">${h(r.entity)}</span> ${link(r) ? `<a href="${link(r)}"><strong>${h(r.title)}</strong></a>` : `<strong>${h(r.title)}</strong>`}<p class="hint" style="margin:4px 0 0">${String(r.snip || '').split('<mark>').map((s: string, i: number) => i ? '<mark>' + h(s.split('</mark>')[0]) + '</mark>' + h(s.split('</mark>')[1] || '') : h(s)).join('')}</p></div>`).join('')}` : ''}`, '/search', org);
}

async function file(env: Env, key: string) {
  const obj = await env.FILES.get(key);
  if (!obj) return new Response('Not found', { status: 404 });
  return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'application/octet-stream', 'content-disposition': 'inline' } });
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
${d.summary ? `<p>${h(d.summary)}</p>` : ''}${d.source_url ? `<p><a href="${h(d.source_url)}" rel="noopener">Read the decision</a></p>` : ''}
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
