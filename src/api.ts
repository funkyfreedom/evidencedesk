import * as D from './db';
import type { Env } from './db';

// REST API for other software. Same functions and rules as the MCP.
// Scopes: submit = hand in sources only; read = read records; write = ingest and review.
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function handleApi(req: Request, env: Env, path: string): Promise<Response> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const key = token ? await env.DB.prepare('SELECT label, scope FROM api_keys WHERE key_hash=? AND revoked=0').bind(await sha(token)).first<any>() : null;
  if (!key) return Response.json({ error: 'Missing or invalid API key' }, { status: 401 });
  // submit keys only hand in; read keys only read; write keys do everything
  const ALLOW: Record<string, string[]> = { submit: ['submit'], read: ['read'], write: ['submit', 'read', 'write'] };
  const need = (scope: string) => { if (!(ALLOW[key.scope] || []).includes(scope)) throw Object.assign(new Error(`This key has scope "${key.scope}"`), { status: 403 }); };
  const who = `api:${key.label}`;
  const m = req.method;
  let x: RegExpMatchArray | null;
  try {
    if (path === '/api/v1/sources' && m === 'POST') { // hand in: JSON {title,url,text,kind,author_org} or multipart with file
      need('submit');
      if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
        const f = await req.formData(); const file = f.get('file');
        return Response.json(await D.queueSource(env, { title: String(f.get('title') || 'Untitled'), url: String(f.get('url') || ''), text: String(f.get('text') || ''), kind: String(f.get('kind') || 'report'), author_org: String(f.get('author_org') || ''), file: file && typeof file !== 'string' ? file : undefined, ai_mode: f.get('ai') === 'powerful' && f.get('public') === 'true' ? 'powerful' : 'secure' }, who), { status: 201 });
      }
      const j: any = await req.json();
      return Response.json(await D.queueSource(env, { title: String(j.title || ''), url: j.url ? String(j.url) : '', text: j.text ? String(j.text) : '', kind: j.kind ? String(j.kind) : 'report', author_org: j.author_org ? String(j.author_org) : '', case_id: typeof j.case_id === 'string' ? j.case_id : null, consent: j.consent ? String(j.consent) : '', provenance: j.provenance ? String(j.provenance) : '', ai_mode: j.ai === 'powerful' && j.public === true ? 'powerful' : 'secure' }, who), { status: 201 });
    }
    if (path === '/api/v1/batches' && m === 'POST') { need('write'); return Response.json(await D.ingestBatch(env, await req.json(), who, 'api'), { status: 201 }); }
    if (path === '/api/v1/batches' && m === 'GET') { need('read'); return Response.json(await D.listBatches(env, new URL(req.url).searchParams.get('status') || undefined)); }
    if ((x = path.match(/^\/api\/v1\/batches\/(\w+)$/)) && m === 'GET') { need('read'); return Response.json(await D.getBatch(env, x[1])); }
    if (path === '/api/v1/events' && m === 'GET') { need('read'); return Response.json(await D.listEvents(env)); }
    if ((x = path.match(/^\/api\/v1\/events\/(\w+)$/)) && m === 'GET') { need('read'); return Response.json(await D.getCaseFile(env, x[1])); }
    if ((x = path.match(/^\/api\/v1\/events\/(\w+)\/review$/)) && m === 'POST') { need('write'); return Response.json(await D.saveCaseReview(env, { ...(await req.json() as any), event_id: x[1] }, who, 'api'), { status: 201 }); }
    if ((x = path.match(/^\/api\/v1\/events\/(\w+)\/narrative$/)) && m === 'POST') { need('write'); return Response.json(await D.saveNarrative(env, { ...(await req.json() as any), event_id: x[1] }, who, 'api'), { status: 201 }); }
    if ((x = path.match(/^\/api\/v1\/events\/(\w+)\/legal$/)) && m === 'POST') { need('write'); return Response.json(await D.saveLegalAnalysis(env, { ...(await req.json() as any), event_id: x[1] }, who, 'api'), { status: 201 }); }
    if (path === '/api/v1/decisions' && m === 'GET') { need('read'); return Response.json(await D.listDecisions(env)); }
    if ((x = path.match(/^\/api\/v1\/decisions\/(\w+)$/)) && m === 'GET') { need('read'); return Response.json(await D.getDecision(env, x[1])); }
    if ((x = path.match(/^\/api\/v1\/actors\/(\w+)$/)) && m === 'GET') { need('read'); return Response.json(await D.whoDidWhat(env, x[1])); }
    if (path === '/api/v1/search' && m === 'GET') { need('read'); return Response.json(await D.search(env, new URL(req.url).searchParams.get('q') || '')); }
    if (path === '/api/v1/vocabulary' && m === 'GET') { need('read'); return Response.json(await D.getVocab(env)); }
    return Response.json({ error: 'Not found' }, { status: 404 });
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: e.status || 400 });
  }
}

export async function createKey(env: Env, label: string, scope: string) {
  const raw = 'ed_' + [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('INSERT INTO api_keys (key_hash,label,scope) VALUES (?,?,?)').bind(await sha(raw), label, scope).run();
  return raw;
}
