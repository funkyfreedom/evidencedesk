import type { Host, Statement } from './platform';
export interface Env extends Host {
  ORG_NAME?: string;
  DEV_USER?: string;
  DEV_MODE?: string;
  DEMO_MODE?: string;
  MCP_ENABLED?: string;
  AUTO_CODE?: string;
  ADMIN_EMAILS?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  SECOND_REVIEWER?: string;     // "true": the person who handed a source in can't approve its draft
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;

const norm = (s: string) =>
  (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
// Text read out of a PDF breaks lines, hyphenates and spaces words in its own way, so quotes are compared on letters and digits only.
const loose = (s: string) => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
// The text a quote can be checked against: the stored text, or the text read out of the PDF.
export async function sourceTextFor(env: Env, s: any): Promise<{ text: string; pdf: boolean }> {
  if (s?.text) return { text: String(s.text), pdf: false };
  if (s?.text_key && String(s.text_key).startsWith('text/')) { const o = await env.FILES.get(s.text_key); if (o) return { text: await o.text(), pdf: true }; }
  return { text: '', pdf: false };
}
// 1 found word for word, 0 not found, null can't be checked (no text, or too short to mean anything)
export function quoteChecker(text: string, pdf: boolean) {
  const n = norm(text), l = pdf ? loose(text) : '';
  return (q: string): number | null => {
    const nq = norm(q || '');
    if (!n || nq.length < 8) return null;
    if (n.includes(nq)) return 1;
    return pdf && l.includes(loose(q)) ? 1 : 0;
  };
}
// Check every quote of a source again, for example once the text of its PDF has been read.
export async function recheckQuotes(env: Env, sourceId: string, who: string) {
  const s = await env.DB.prepare('SELECT id, text, text_key FROM sources WHERE id=?').bind(sourceId).first<any>();
  if (!s) return null;
  const { text, pdf } = await sourceTextFor(env, s);
  if (!text) return { checked: 0, found: 0, missing: 0 };
  const check = quoteChecker(text, pdf);
  const rows = (await env.DB.prepare('SELECT id, quote FROM evidence WHERE source_id=?').bind(sourceId).all<any>()).results;
  let found = 0, missing = 0; const st: Statement[] = [];
  for (const r of rows) { const v = check(r.quote); if (v === 1) found++; else if (v === 0) missing++; st.push(env.DB.prepare('UPDATE evidence SET verified=? WHERE id=?').bind(v, r.id)); }
  st.push(env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'recheck_quotes', 'source', sourceId, `${rows.length} quotes: ${found} match the source, ${missing} not found`));
  for (let i = 0; i < st.length; i += 50) await env.DB.batch(st.slice(i, i + 50));
  return { checked: rows.length, found, missing };
}

// ---------- vocabulary ----------
export async function getVocab(env: Env) {
  const { results } = await env.DB.prepare('SELECT kind, code, label, parent FROM vocab ORDER BY kind, code').all();
  return results;
}

// ---------- search ----------
export async function search(env: Env, q: string, limit = 30) {
  const terms = norm(q).split(' ').filter(Boolean).map(t => `"${t}"*`).join(' ');
  if (!terms) return [];
  const { results } = await env.DB.prepare(
    `SELECT entity, id, title, snippet(search_index, 3, '<mark>', '</mark>', '…', 16) AS snip
     FROM search_index WHERE search_index MATCH ?
       AND ((entity='event' AND id IN (SELECT id FROM events WHERE status='approved')) OR (entity='actor' AND id IN (SELECT id FROM actors WHERE status='approved'))
         OR (entity='act' AND id IN (SELECT id FROM acts WHERE status='approved')) OR (entity='decision' AND id IN (SELECT id FROM decisions WHERE status='approved')) OR entity NOT IN ('event','actor','act','decision'))
       ORDER BY rank LIMIT ?`
  ).bind(terms, limit).all();
  return results;
}

// ---------- actor matching (duplicate check) ----------
function similarity(a: string, b: string) {
  const A = new Set(norm(a).split(' ')), B = new Set(norm(b).split(' '));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach(t => { if (B.has(t) || [...B].some(u => u.length > 1 && t.length > 1 && (u[0] === t[0]) && (u.length === 1 || t.length === 1 || u.startsWith(t) || t.startsWith(u)))) inter++; });
  return inter / Math.max(A.size, B.size);
}

export async function findActor(env: Env, name: string) {
  const { results } = await env.DB.prepare('SELECT id, kind, name, description, status FROM actors').all<any>();
  return results
    .map(r => ({ ...r, score: Math.round(similarity(name, r.name) * 100) / 100 }))
    .filter(r => r.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

// ---------- ingest ----------
export interface IngestInput {
  source: { title: string; kind?: string; author_org?: string; published?: string; url?: string; text?: string; notes?: string; existing_id?: string };
  summary?: string;
  flags?: string[];
  places?: { ref: string; name: string; parent_ref?: string; kind?: string; existing_id?: string }[];
  actors?: { ref: string; existing_id?: string; kind?: string; name: string; pseudonym?: string; description?: string; count_min?: number; count_max?: number; identified_count?: number; sensitive?: boolean }[];
  events?: { ref: string; existing_id?: string; title: string; summary?: string; date_start?: string; date_end?: string; date_precision?: string; date_text?: string; place_ref?: string; evidence?: Ev[] }[];
  acts?: {
    ref?: string; existing_id?: string; event_ref: string; act_type: string; description?: string; date_start?: string; date_end?: string; date_precision?: string; date_text?: string;
    place_ref?: string; victim_count_min?: number; victim_count_max?: number; confidence?: string;
    participants?: { actor_ref: string; role: string; role_detail?: string; confidence?: string }[];
    evidence?: Ev[];
  }[];
  responses?: { event_ref: string; actor_ref?: string; action: string; date_text?: string; result?: string }[];
  decision?: DecisionInput;
}
interface Ev { quote: string; locator?: string; evidence_kind?: string }

export async function ingestBatch(env: Env, input: IngestInput, who: string, via: string) {
  const db = env.DB;
  const stmts: Statement[] = [];
  const warnings: string[] = [];
  const batchId = newId('bat');
  const vocab = await getVocab(env) as any[];
  const actTypes = new Set(vocab.filter(v => v.kind === 'act_type').map(v => v.code));
  const roles = new Set(vocab.filter(v => v.kind === 'role').map(v => v.code));

  // source
  let sourceId = input.source.existing_id;
  let sourceText = input.source.text || '';
  let fromPdf = false;
  if (sourceId) {
    const s = await db.prepare('SELECT text, text_key FROM sources WHERE id = ?').bind(sourceId).first<any>();
    if (!s) throw new Error(`Source ${sourceId} not found`);
    if (!sourceText) { const t = await sourceTextFor(env, s); sourceText = t.text; fromPdf = t.pdf; }
  } else {
    sourceId = newId('src');
    const s = input.source;
    stmts.push(db.prepare('INSERT INTO sources (id,title,kind,author_org,published,url,text,notes,created_by) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(sourceId, s.title, s.kind || 'report', s.author_org ?? null, s.published ?? null, s.url ?? null, s.text ?? null, s.notes ?? null, who));
    stmts.push(db.prepare('INSERT INTO search_index (entity,id,title,body) VALUES (?,?,?,?)').bind('source', sourceId, s.title, [s.author_org, s.notes, (s.text || '').slice(0, 20000)].filter(Boolean).join(' ')));
  }

  const checker = quoteChecker(sourceText, fromPdf);
  let unchecked = 0;
  const checkQuote = (q: string, where: string): number | null => {
    const v = checker(q);
    if (v === null) { unchecked++; return null; }
    if (v === 1) return 1;
    warnings.push(`Quote not found word for word in the source (${where}): "${String(q).slice(0, 80)}…"`);
    return 0;
  };

  const all = [...(input.flags || [])];
  stmts.push(db.prepare('INSERT INTO batches (id,source_id,summary,created_by,via,flags) VALUES (?,?,?,?,?,?)')
    .bind(batchId, sourceId, input.summary ?? null, who, via, '[]'));

  // places
  const placeMap: Record<string, string> = {};
  for (const p of input.places || []) {
    if (p.existing_id) { placeMap[p.ref] = p.existing_id; continue; }
    const existing = await db.prepare('SELECT id FROM places WHERE lower(name) = lower(?)').bind(p.name).first<any>();
    if (existing) { placeMap[p.ref] = existing.id; continue; }
    placeMap[p.ref] = newId('plc');
  }
  for (const p of input.places || []) {
    const id = placeMap[p.ref];
    if (p.existing_id) continue;
    const existing = await db.prepare('SELECT id FROM places WHERE id = ?').bind(id).first();
    if (existing) continue;
    stmts.push(db.prepare('INSERT INTO places (id,name,parent_id,kind,batch_id) VALUES (?,?,?,?,?)')
      .bind(id, p.name, p.parent_ref ? placeMap[p.parent_ref] ?? null : null, p.kind ?? null, batchId));
  }
  const place = (ref?: string) => (ref ? placeMap[ref] ?? (warnings.push(`Unknown place ref ${ref}`), null) : null);

  // actors
  const actorMap: Record<string, string> = {};
  for (const a of input.actors || []) {
    if (a.existing_id) {
      const ok = await db.prepare('SELECT id FROM actors WHERE id = ?').bind(a.existing_id).first();
      if (!ok) throw new Error(`Actor ${a.existing_id} not found`);
      actorMap[a.ref] = a.existing_id; continue;
    }
    const id = newId('act');
    actorMap[a.ref] = id;
    const dupes = await findActor(env, a.name);
    if (dupes.length && dupes[0].score >= 0.8) warnings.push(`"${a.name}" looks like existing actor "${dupes[0].name}" (${dupes[0].id}). Check for a duplicate.`);
    stmts.push(db.prepare('INSERT INTO actors (id,kind,name,pseudonym,description,count_min,count_max,identified_count,sensitive,batch_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(id, a.kind || 'person', a.name, a.pseudonym ?? null, a.description ?? null, a.count_min ?? null, a.count_max ?? null, a.identified_count ?? null, a.sensitive ? 1 : 0, batchId));
    stmts.push(db.prepare('INSERT INTO search_index (entity,id,title,body) VALUES (?,?,?,?)').bind('actor', id, a.name, a.description || ''));
  }
  const actor = (ref: string) => actorMap[ref] ?? (warnings.push(`Unknown actor ref ${ref}`), null);

  const addEvidence = (evs: Ev[] | undefined, type: string, target: string, where: string) => {
    for (const e of evs || []) {
      const v = checkQuote(e.quote, where);
      stmts.push(db.prepare('INSERT INTO evidence (id,source_id,target_type,target_id,quote,locator,evidence_kind,batch_id,verified) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(newId('evd'), sourceId, type, target, e.quote, e.locator ?? null, e.evidence_kind ?? null, batchId, v));
    }
  };

  // events
  const eventMap: Record<string, string> = {};
  const reused = new Set<string>();
  for (const e of input.events || []) {
    if (e.existing_id) {
      const ok = await db.prepare('SELECT id FROM events WHERE id = ?').bind(e.existing_id).first();
      if (ok) { eventMap[e.ref] = e.existing_id; reused.add(e.existing_id); addEvidence(e.evidence, 'event', e.existing_id, `event ${e.ref}`); continue; }
      warnings.push(`Event ${e.existing_id} not found; created a new event instead`);
    }
    const id = newId('evt');
    eventMap[e.ref] = id;
    stmts.push(db.prepare('INSERT INTO events (id,title,summary,date_start,date_end,date_precision,date_text,place_id,batch_id) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(id, e.title, e.summary ?? null, e.date_start ?? null, e.date_end ?? null, e.date_precision || 'unknown', e.date_text ?? null, place(e.place_ref), batchId));
    stmts.push(db.prepare('INSERT INTO search_index (entity,id,title,body) VALUES (?,?,?,?)').bind('event', id, e.title, [e.summary, e.date_text].filter(Boolean).join(' ')));
    addEvidence(e.evidence, 'event', id, `event ${e.ref}`);
  }

  // acts
  let actCount = 0, partCount = 0, evCount = 0;
  for (const a of input.acts || []) {
    const eventId = eventMap[a.event_ref];
    if (!eventId) { warnings.push(`Act refers to unknown event ${a.event_ref}; skipped`); continue; }
    let type = a.act_type;
    if (!actTypes.has(type)) { warnings.push(`Act type "${type}" is not in the vocabulary; stored as "other"`); type = 'other'; }
    let id = newId('a');
    const same = a.existing_id ? await db.prepare('SELECT id FROM acts WHERE id = ?').bind(a.existing_id).first<any>() : null;
    if (a.existing_id && !same) warnings.push(`Act ${a.existing_id} not found; created a new act instead`);
    if (same) id = same.id; else {
    actCount++;
    stmts.push(db.prepare('INSERT INTO acts (id,event_id,act_type,description,date_start,date_end,date_precision,date_text,place_id,victim_count_min,victim_count_max,confidence,batch_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, eventId, type, a.description ?? null, a.date_start ?? null, a.date_end ?? null, a.date_precision || 'unknown', a.date_text ?? null, place(a.place_ref), a.victim_count_min ?? null, a.victim_count_max ?? null, a.confidence || 'alleged', batchId));
    stmts.push(db.prepare('INSERT INTO search_index (entity,id,title,body) VALUES (?,?,?,?)').bind('act', id, type.replace(/_/g, ' '), [a.description, a.date_text].filter(Boolean).join(' ')));
    }
    for (const p of a.participants || []) {
      const actorId = actor(p.actor_ref); if (!actorId) continue;
      let role = p.role; if (!roles.has(role)) { warnings.push(`Role "${role}" unknown; stored as "source"`); role = 'source'; }
      partCount++;
      stmts.push(db.prepare('INSERT INTO participations (id,act_id,actor_id,role,role_detail,confidence,batch_id) VALUES (?,?,?,?,?,?,?)')
        .bind(newId('p'), id, actorId, role, p.role_detail ?? null, p.confidence || a.confidence || 'alleged', batchId));
    }
    evCount += (a.evidence || []).length;
    addEvidence(a.evidence, 'act', id, `act ${a.ref || a.act_type}`);
  }

  for (const r of input.responses || []) {
    const eventId = eventMap[r.event_ref]; if (!eventId) continue;
    stmts.push(db.prepare('INSERT INTO responses (id,event_id,actor_id,action,date_text,result,batch_id) VALUES (?,?,?,?,?,?,?)')
      .bind(newId('rsp'), eventId, r.actor_ref ? actor(r.actor_ref) : null, r.action, r.date_text ?? null, r.result ?? null, batchId));
  }

  let decisionId: string | null = null;
  if (input.decision) {
    const d = decisionStatements(env, input.decision, sourceId!, batchId);
    decisionId = d.id; stmts.push(...d.st);
    for (const f of input.decision.findings || []) if (f.reasoning_quote) checkQuote(f.reasoning_quote, `finding ${f.provision}`);
  }
  if (unchecked) warnings.push(`${unchecked} quote${unchecked > 1 ? 's' : ''} could not be checked automatically, because this source has no readable text (a scanned PDF or an image) or the quote is too short. Check them against the original.`);
  all.push(...warnings);
  stmts.push(db.prepare('UPDATE batches SET flags = ? WHERE id = ?').bind(JSON.stringify(all), batchId));
  stmts.push(db.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)')
    .bind(who, via, 'ingest', 'batch', batchId, `${Object.keys(eventMap).length - reused.size} new events, ${reused.size} existing events, ${actCount} new acts, ${Object.keys(actorMap).length} actors`));

  const caseRow = await db.prepare('SELECT case_id FROM sources WHERE id = ?').bind(sourceId).first<any>().catch(() => null);
  if (caseRow?.case_id) for (const evId of new Set(Object.values(eventMap)))
    stmts.push(db.prepare('INSERT OR IGNORE INTO case_events (case_id, event_id) VALUES (?, ?)').bind(caseRow.case_id, evId));
  if (input.source.existing_id) stmts.push(db.prepare("UPDATE sources SET queue_status='coded' WHERE id=? AND queue_status IN ('waiting','coding','failed')").bind(sourceId));
  await db.batch(stmts); // atomic: all or nothing
  return {
    batch_id: batchId, source_id: sourceId, status: 'draft',
    counts: { events: Object.keys(eventMap).length, acts: actCount, actors: Object.keys(actorMap).length, participations: partCount, evidence: evCount },
    event_ids: eventMap, decision_id: decisionId, warnings,
  };
}

// ---------- batches ----------
export async function listBatches(env: Env, status?: string) {
  const q = status
    ? env.DB.prepare('SELECT b.*, s.title AS source_title FROM batches b LEFT JOIN sources s ON s.id=b.source_id WHERE b.status=? ORDER BY b.created_at DESC').bind(status)
    : env.DB.prepare('SELECT b.*, s.title AS source_title FROM batches b LEFT JOIN sources s ON s.id=b.source_id ORDER BY b.created_at DESC');
  return (await q.all()).results;
}

export async function getBatch(env: Env, id: string) {
  const batch = await env.DB.prepare('SELECT b.*, s.title AS source_title, s.url AS source_url, s.author_org, s.sha256 AS source_sha, s.precheck AS precheck, s.created_by AS source_by, s.created_at AS source_at, s.consent AS source_consent, s.provenance AS source_provenance FROM batches b LEFT JOIN sources s ON s.id=b.source_id WHERE b.id=?').bind(id).first<any>();
  if (!batch) return null;
  const { results: events } = await env.DB.prepare(`SELECT id FROM events WHERE batch_id=?1
    OR id IN (SELECT event_id FROM acts WHERE batch_id=?1)
    OR id IN (SELECT a.event_id FROM acts a JOIN participations p ON p.act_id=a.id WHERE p.batch_id=?1)
    OR id IN (SELECT target_id FROM evidence WHERE batch_id=?1 AND target_type='event')
    OR id IN (SELECT a.event_id FROM acts a JOIN evidence ev ON ev.target_type='act' AND ev.target_id=a.id WHERE ev.batch_id=?1)
    ORDER BY date_start, created_at`).bind(id).all<any>();
  const files: any[] = [];
  for (const e of events) files.push(await getCaseFile(env, e.id, { all: true }));
  const { results: actors } = await env.DB.prepare('SELECT * FROM actors WHERE batch_id=? ORDER BY kind, name').bind(id).all();
  return { batch: { ...batch, flags: JSON.parse(batch.flags || '[]') }, events: files, actors };
}

// Two-person rule (optional): the person who handed a source in can't approve what was coded from it.
export async function ownHandIn(env: Env, batchId: string, who: string) {
  if (env.SECOND_REVIEWER !== 'true') return false;
  const r = await env.DB.prepare('SELECT s.created_by FROM batches b JOIN sources s ON s.id=b.source_id WHERE b.id=?').bind(batchId).first<any>();
  return !!r && String(r.created_by || '').toLowerCase() === String(who || '').toLowerCase();
}
const TWO_PERSON = 'You handed this source in, and your organisation asks for a second person to approve it. Ask a colleague who is an administrator to review this draft.';
export async function decideBatch(env: Env, id: string, decision: 'approve' | 'reject', who: string, via: string) {
  if (decision === 'approve' && await ownHandIn(env, id, who)) throw new Error(TWO_PERSON);
  const status = decision === 'approve' ? 'approved' : 'rejected';
  const tables = ['events', 'acts', 'actors', 'places', 'decisions'];
  await env.DB.batch([
    env.DB.prepare('UPDATE batches SET status=?, reviewed_by=?, reviewed_at=datetime(\'now\') WHERE id=?').bind(status, who, id),
    ...tables.map(t => env.DB.prepare(`UPDATE ${t} SET status=? WHERE batch_id=?`).bind(status, id)),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, via, decision, 'batch', id),
  ]);
  if (decision === 'approve') await foldSameNames(env, id, who);
  return { batch_id: id, status };
}
// Two drafts waiting at the same time can each name the same person or group, because neither knew of the other.
// When the second one is approved, an entry with exactly the same name and kind is joined to the one already in
// the record. It shows on that person's page and can be undone there, like any merge.
export async function foldSameNames(env: Env, batchId: string, who: string) {
  const twins = (await env.DB.prepare(`SELECT a.id AS dup, (SELECT o.id FROM actors o WHERE o.status='approved' AND o.id<>a.id AND o.kind=a.kind AND lower(trim(o.name))=lower(trim(a.name)) AND o.rowid<a.rowid ORDER BY o.rowid LIMIT 1) AS keep
    FROM actors a WHERE a.batch_id=? AND a.status='approved'`).bind(batchId).all<any>()).results.filter(r => r.keep);
  for (const t of twins) await mergeActors(env, t.dup, t.keep, 'Same name and kind in two drafts: joined automatically when the second draft was approved.', who).catch(() => {});
  return twins.length;
}

// Records that are out of the record: rejected with their batch, dropped at review, or withdrawn later.
// They stay in the database as history, but no map, timeline, check or analysis uses them.
export const OUT = "('rejected','dropped','withdrawn','merged')";
// The record: only approved items count, and only what an approved batch contributed to them.
// Drafts are visible on their review page and nowhere else.
const LIVE_B = "(SELECT id FROM batches WHERE status='approved')";
const liveRow = (alias: string) => `(${alias}.batch_id IS NULL OR ${alias}.batch_id IN ${LIVE_B})`;
// People at risk are shown under their pseudonym everywhere, including in what is sent to the AI.
export const NAME = (a = 'ac') => `CASE WHEN ${a}.sensitive=1 AND coalesce(${a}.pseudonym,'')<>'' THEN ${a}.pseudonym ELSE ${a}.name END`;
export const sha256hex = async (data: ArrayBuffer | string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data))].map(b => b.toString(16).padStart(2, '0')).join('');

// ---------- case file + automatic gap checks ----------
const GRAVE = new Set(['killing', 'summary_execution', 'killing_indiscriminate', 'torture', 'beating', 'sexual_violence', 'rape', 'mass_grave']);
const DIRECT = new Set(['eyewitness', 'victim', 'video', 'photo', 'medical']);

// mode 'record' (default): approved only. 'preview': everything not taken out, drafts included. all: everything, for the review page.
export async function getCaseFile(env: Env, eventId: string, opts: { all?: boolean; preview?: boolean } = {}) {
  const actF = opts.all ? '' : opts.preview ? `AND a.status NOT IN ${OUT} ` : `AND a.status='approved' `;
  const rowF = (al: string) => opts.all ? '' : opts.preview ? ` AND (${al}.batch_id IS NULL OR ${al}.batch_id NOT IN (SELECT id FROM batches WHERE status='rejected'))` : ` AND ${liveRow(al)}`;
  const db = env.DB;
  const event = await db.prepare('SELECT e.*, p.name AS place_name FROM events e LEFT JOIN places p ON p.id=e.place_id WHERE e.id=?').bind(eventId).first<any>();
  if (!event) return null;
  const { results: acts } = await db.prepare(
    'SELECT a.*, p.name AS place_name, v.label AS act_label FROM acts a LEFT JOIN places p ON p.id=a.place_id LEFT JOIN vocab v ON v.kind=\'act_type\' AND v.code=a.act_type WHERE a.event_id=? ' + actF + 'ORDER BY a.date_start IS NULL, a.date_precision IN (\'approx\',\'unknown\',\'month\',\'year\'), a.date_start, a.created_at'
  ).bind(eventId).all<any>();
  for (const a of acts) {
    a.participants = (await db.prepare('SELECT pa.role, pa.role_detail, pa.confidence, ac.id AS actor_id, ' + NAME() + ' AS name, ac.kind, ac.count_min, ac.count_max, ac.identified_count FROM participations pa JOIN actors ac ON ac.id=pa.actor_id WHERE pa.act_id=?' + rowF('pa')).bind(a.id).all()).results;
    a.evidence = (await db.prepare('SELECT ev.quote, ev.locator, ev.evidence_kind, ev.verified, s.title AS source_title, s.id AS source_id FROM evidence ev JOIN sources s ON s.id=ev.source_id WHERE ev.target_type=\'act\' AND ev.target_id=?' + rowF('ev')).bind(a.id).all()).results;
  }
  const { results: responses } = await db.prepare('SELECT r.*, ' + NAME() + ' AS actor_name FROM responses r LEFT JOIN actors ac ON ac.id=r.actor_id WHERE r.event_id=?').bind(eventId).all();
  const review = await db.prepare('SELECT * FROM case_reviews WHERE event_id=? ORDER BY created_at DESC LIMIT 1').bind(eventId).first<any>();
  return {
    event, acts, responses,
    checks: runChecks(event, acts),
    latest_review: review ? { ...review, missing: JSON.parse(review.missing || '[]'), follow_up: JSON.parse(review.follow_up || '[]'), guidance: JSON.parse(review.guidance || '[]') } : null,
  };
}

export function runChecks(event: any, acts: any[]) {
  const out: { level: 'high' | 'medium' | 'low'; act_id?: string; act?: string; check: string }[] = [];
  if (!event.place_id) out.push({ level: 'medium', check: 'Event has no place' });
  if (event.date_precision !== 'day') out.push({ level: 'low', check: `Event date only known as "${event.date_text || event.date_precision}"` });
  if (!acts.length) out.push({ level: 'high', check: 'Event has no acts recorded' });
  for (const a of acts) {
    const label = `${a.act_label || a.act_type}${a.place_name ? ', ' + a.place_name : ''}`;
    const add = (level: 'high' | 'medium' | 'low', check: string) => out.push({ level, act_id: a.id, act: label, check });
    const perps = a.participants.filter((p: any) => p.role === 'perpetrator' || p.role === 'commander');
    const victims = a.participants.filter((p: any) => p.role === 'victim');
    if (!perps.length) add('high', 'No perpetrator identified');
    else if (!perps.some((p: any) => p.kind === 'person')) add('medium', 'Perpetrator known only as a group or force: no individual fighter or commander named');
    if (!a.participants.some((p: any) => p.role === 'commander')) add('medium', 'No commander or person who gave orders identified');
    if (!victims.length) add('high', 'No victim recorded');
    for (const v of victims) {
      if (v.kind !== 'person') {
        const n = v.count_min ?? v.count_max;
        add('medium', `Victims not individually identified: "${v.name}"${n ? ` (${v.identified_count ?? 0} of at least ${n} identified)` : ''}`);
      }
    }
    if (!a.place_id) add('medium', 'No precise place');
    if (a.date_precision !== 'day') add('low', `Date not exact: "${a.date_text || a.date_precision}"`);
    if (!a.evidence.length) add('high', 'No evidence passage linked');
    const sources = new Set(a.evidence.map((e: any) => e.source_id));
    if (a.evidence.length && sources.size < 2) add('medium', 'Single source only: no corroboration from a second source');
    if (a.evidence.length && !a.evidence.some((e: any) => DIRECT.has(e.evidence_kind))) add('medium', 'No direct evidence (eyewitness, victim, medical, photo or video)');
    if (GRAVE.has(a.act_type) && !a.evidence.some((e: any) => e.evidence_kind === 'medical')) add('medium', 'No medical or forensic evidence for a grave act');
    if (a.confidence === 'alleged') add('low', 'Only alleged: not confirmed by the source');
  }
  return out;
}

export async function saveCaseReview(env: Env, r: any, who: string, via: string) {
  const id = newId('rev');
  await env.DB.batch([
    env.DB.prepare('INSERT INTO case_reviews (id,event_id,readiness,forum,summary,missing,follow_up,guidance,created_by,via) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(id, r.event_id, r.readiness, r.forum ?? null, r.summary ?? null, JSON.stringify(r.missing || []), JSON.stringify(r.follow_up || []), JSON.stringify(r.guidance || []), who, via),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, via, 'case_review', 'event', r.event_id),
  ]);
  return { review_id: id };
}

// ---------- browse ----------
// Sources that back an event: quotes on the event itself, on its acts, or on the people in its acts.
const EVENT_SOURCES = `SELECT DISTINCT s.id, s.title FROM evidence ev JOIN sources s ON s.id=ev.source_id
  WHERE ${liveRow('ev')} AND ((ev.target_type='event' AND ev.target_id=e.id)
     OR (ev.target_type='act' AND ev.target_id IN (SELECT id FROM acts WHERE event_id=e.id AND status='approved'))
     OR (ev.target_type='participation' AND ev.target_id IN (SELECT p.id FROM participations p JOIN acts a ON a.id=p.act_id WHERE a.event_id=e.id)))`;

export async function listEvents(env: Env, caseId?: string | null) {
  const rows = (await env.DB.prepare(
    `SELECT e.id, e.title, e.date_text, e.date_start, e.status, p.name AS place_name,
       (SELECT count(*) FROM acts a WHERE a.event_id=e.id AND a.status='approved') AS acts,
       (SELECT readiness FROM case_reviews r WHERE r.event_id=e.id ORDER BY created_at DESC LIMIT 1) AS readiness,
       (SELECT json_group_array(json_object('id', x.id, 'title', x.title)) FROM (${EVENT_SOURCES}) x) AS sources,
       (SELECT json_group_array(json_object('id', c.id, 'title', c.title)) FROM case_events ce JOIN cases c ON c.id=ce.case_id WHERE ce.event_id=e.id) AS cases
     FROM events e LEFT JOIN places p ON p.id=e.place_id
     WHERE e.status='approved' AND (?1 IS NULL OR (?1 = 'none' AND e.id NOT IN (SELECT event_id FROM case_events)) OR e.id IN (SELECT event_id FROM case_events WHERE case_id=?1))
     ORDER BY e.date_start DESC, e.created_at DESC`
  ).bind(caseId || null).all()).results as any[];
  for (const r of rows) { r.sources = JSON.parse(r.sources || '[]'); r.cases = JSON.parse(r.cases || '[]'); }
  return rows;
}

export async function eventSources(env: Env, eventId: string) {
  return (await env.DB.prepare(`SELECT x.id, x.title, s.kind, s.author_org, s.url, s.file_key FROM (${EVENT_SOURCES.replace(/e\.id/g, '?1')}) x JOIN sources s ON s.id=x.id`).bind(eventId).all()).results as any[];
}

// Cases: groups of events
export async function listCases(env: Env) {
  return (await env.DB.prepare(`SELECT c.*, (SELECT count(*) FROM case_events ce WHERE ce.case_id=c.id) AS events,
     (SELECT count(*) FROM sources s WHERE s.case_id=c.id OR s.id IN (SELECT ev.source_id FROM evidence ev WHERE (ev.target_type='event' AND ev.target_id IN (SELECT event_id FROM case_events WHERE case_id=c.id))
        OR (ev.target_type='act' AND ev.target_id IN (SELECT a.id FROM acts a JOIN case_events ce ON ce.event_id=a.event_id WHERE ce.case_id=c.id)))) AS sources,
     (SELECT min(e.date_start) FROM events e JOIN case_events ce ON ce.event_id=e.id WHERE ce.case_id=c.id) AS first_date,
     (SELECT max(coalesce(e.date_end, e.date_start)) FROM events e JOIN case_events ce ON ce.event_id=e.id WHERE ce.case_id=c.id) AS last_date
     FROM cases c ORDER BY c.created_at DESC`).all()).results as any[];
}
export async function getCase(env: Env, id: string) {
  const c = await env.DB.prepare('SELECT * FROM cases WHERE id=?').bind(id).first<any>();
  if (!c) return null;
  const events = await listEvents(env, id);
  const sources = (await env.DB.prepare(`SELECT id, title, kind, queue_status, created_at, sha256, precheck, ai_mode,
       (SELECT b.id FROM batches b WHERE b.source_id=sources.id AND b.status='draft' LIMIT 1) AS draft_batch FROM sources WHERE case_id=?1
     OR id IN (SELECT ev.source_id FROM evidence ev WHERE (ev.target_type='event' AND ev.target_id IN (SELECT event_id FROM case_events WHERE case_id=?1))
       OR (ev.target_type='act' AND ev.target_id IN (SELECT a.id FROM acts a JOIN case_events ce ON ce.event_id=a.event_id WHERE ce.case_id=?1)))
     ORDER BY created_at`).bind(id).all()).results as any[];
  const people = (await env.DB.prepare(`SELECT ac.id, ${NAME()} AS name, ac.kind, group_concat(DISTINCT p.role) AS roles FROM participations p
     JOIN actors ac ON ac.id=p.actor_id JOIN acts a ON a.id=p.act_id JOIN case_events ce ON ce.event_id=a.event_id
     WHERE ce.case_id=? AND a.status='approved' AND ${liveRow('p')} AND a.event_id IN (SELECT id FROM events WHERE status='approved') GROUP BY ac.id ORDER BY 2`).bind(id).all()).results as any[];
  return { case: c, events, sources, people };
}
export async function createCase(env: Env, title: string, description: string, who: string, extra: { country?: string; period?: string } = {}) {
  const id = newId('case');
  await env.DB.batch([
    env.DB.prepare('INSERT INTO cases (id,title,description,created_by,country,period) VALUES (?,?,?,?,?,?)').bind(id, title, description || null, who, extra.country || null, extra.period || null),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'create', 'case', id, title),
  ]);
  return id;
}
export async function updateCase(env: Env, id: string, f: { title: string; description?: string; country?: string; period?: string }, who: string) {
  await env.DB.batch([
    env.DB.prepare('UPDATE cases SET title=?, description=?, country=?, period=? WHERE id=?').bind(f.title, f.description || null, f.country || null, f.period || null, id),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, 'web', 'update', 'case', id),
  ]);
}
// Files a source under a case: the source and every event coded from it join the case
export async function fileSource(env: Env, sourceId: string, caseId: string, who: string) {
  await env.DB.batch([
    env.DB.prepare('UPDATE sources SET case_id=? WHERE id=?').bind(caseId, sourceId),
    env.DB.prepare(`INSERT OR IGNORE INTO case_events (case_id, event_id) SELECT ?1, id FROM events WHERE batch_id IN (SELECT id FROM batches WHERE source_id=?2)
      UNION SELECT ?1, event_id FROM acts WHERE batch_id IN (SELECT id FROM batches WHERE source_id=?2)`).bind(caseId, sourceId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'file', 'source', sourceId, caseId),
  ]);
}
export async function unsortedSources(env: Env) {
  return (await env.DB.prepare("SELECT id, title, kind, queue_status, created_at FROM sources WHERE case_id IS NULL ORDER BY created_at DESC").all()).results as any[];
}
export async function saveCaseNarrative(env: Env, caseId: string, n: any, who: string, via: string) {
  if (!n?.body) throw new Error('The AI returned no narrative text.');
  const id = newId('nar');
  await env.DB.prepare('INSERT INTO case_narratives (id,case_id,title,body,footnotes,created_by,via) VALUES (?,?,?,?,?,?,?)')
    .bind(id, caseId, n.title ?? null, n.body, JSON.stringify(n.footnotes || []), who, via).run();
  return { narrative_id: id };
}
export async function latestCaseNarrative(env: Env, caseId: string) {
  const r = await env.DB.prepare('SELECT * FROM case_narratives WHERE case_id=? ORDER BY created_at DESC LIMIT 1').bind(caseId).first<any>();
  return r ? { ...r, footnotes: JSON.parse(r.footnotes || '[]') } : null;
}
export async function caseFiles(env: Env, caseId: string, limit = 60) {
  const ids = (await env.DB.prepare(`SELECT e.id FROM events e JOIN case_events ce ON ce.event_id=e.id WHERE ce.case_id=? AND e.status='approved' ORDER BY e.date_start, e.created_at LIMIT ?`).bind(caseId, limit).all<any>()).results;
  const out: any[] = [];
  for (const r of ids) { const cf = await getCaseFile(env, r.id); if (cf) out.push(cf); }
  return out;
}
export async function setCaseEvent(env: Env, caseId: string, eventId: string, add: boolean, who: string) {
  await env.DB.batch([
    add ? env.DB.prepare('INSERT OR IGNORE INTO case_events (case_id,event_id) VALUES (?,?)').bind(caseId, eventId)
        : env.DB.prepare('DELETE FROM case_events WHERE case_id=? AND event_id=?').bind(caseId, eventId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', add ? 'case_add_event' : 'case_remove_event', 'case', caseId, eventId),
  ]);
}
export async function deleteCase(env: Env, caseId: string, who: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM case_events WHERE case_id=?').bind(caseId),
    env.DB.prepare('DELETE FROM case_law WHERE case_id=?').bind(caseId),
    env.DB.prepare('DELETE FROM case_legal_analyses WHERE case_id=?').bind(caseId),
    env.DB.prepare('DELETE FROM submissions WHERE case_id=?').bind(caseId),
    env.DB.prepare('DELETE FROM case_narratives WHERE case_id=?').bind(caseId),
    env.DB.prepare('UPDATE sources SET case_id=NULL WHERE case_id=?').bind(caseId),
    env.DB.prepare('DELETE FROM cases WHERE id=?').bind(caseId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, 'web', 'delete', 'case', caseId),
  ]);
}

export async function listActors(env: Env) {
  return (await env.DB.prepare(
    `SELECT ac.id, ${NAME()} AS name, ac.kind, ac.status, ac.count_min,
       (SELECT count(*) FROM participations p JOIN acts a ON a.id=p.act_id WHERE p.actor_id=ac.id AND a.status='approved' AND ${liveRow('p')} AND p.role IN ('perpetrator','commander')) AS as_perp,
       (SELECT count(*) FROM participations p JOIN acts a ON a.id=p.act_id WHERE p.actor_id=ac.id AND a.status='approved' AND ${liveRow('p')} AND p.role='victim') AS as_victim
     FROM actors ac WHERE ac.status='approved' ORDER BY ac.kind, 2`
  ).all()).results;
}

export async function whoDidWhat(env: Env, actorId: string) {
  const actor = await env.DB.prepare('SELECT * FROM actors WHERE id=?').bind(actorId).first();
  if (!actor) return null;
  const { results } = await env.DB.prepare(
    `SELECT pa.role, pa.role_detail, a.id AS act_id, a.act_type, v.label AS act_label, a.description, a.date_text, a.confidence,
       e.id AS event_id, e.title AS event_title, pl.name AS place_name,
       (SELECT group_concat(${NAME('ac2')} || ' (' || p2.role || ')', '; ') FROM participations p2 JOIN actors ac2 ON ac2.id=p2.actor_id WHERE p2.act_id=a.id AND p2.actor_id<>pa.actor_id AND ${liveRow('p2')}) AS others,
       (SELECT count(*) FROM evidence ev WHERE ev.target_type='act' AND ev.target_id=a.id) AS evidence_count
     FROM participations pa JOIN acts a ON a.id=pa.act_id JOIN events e ON e.id=a.event_id
     LEFT JOIN places pl ON pl.id=a.place_id LEFT JOIN vocab v ON v.kind='act_type' AND v.code=a.act_type
     WHERE pa.actor_id=? AND a.status='approved' AND e.status='approved' AND ${liveRow('pa')} ORDER BY a.date_start`
  ).bind(actorId).all();
  const mergedIn = (await env.DB.prepare(`SELECT id, ${NAME('actors')} AS name FROM actors WHERE merged_into=? AND status='merged'`).bind(actorId).all<any>()).results;
  return { actor, acts: results, mergedIn };
}

// ---------- merging duplicate people and groups ----------
// Two entries for the same person or group become one. Nothing is erased: the duplicate stays as history,
// its name is kept as "also recorded as", every role it had moves across, and the merge can be undone.
const STALE_FOR_ACTOR = (env: Env, actorId: string) => {
  const ev = '(SELECT a.event_id FROM participations p JOIN acts a ON a.id=p.act_id WHERE p.actor_id=?1)';
  return [
    env.DB.prepare(`UPDATE narratives SET stale=1 WHERE event_id IN ${ev}`).bind(actorId),
    env.DB.prepare(`UPDATE legal_analyses SET stale=1 WHERE event_id IN ${ev}`).bind(actorId),
    env.DB.prepare(`UPDATE case_narratives SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id IN ${ev})`).bind(actorId),
    env.DB.prepare(`UPDATE case_legal_analyses SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id IN ${ev})`).bind(actorId),
    env.DB.prepare(`UPDATE submissions SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id IN ${ev})`).bind(actorId),
  ];
};
const aliasList = (a: any): string[] => { try { const v = JSON.parse(a?.aliases || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
export async function mergeActors(env: Env, fromId: string, intoId: string, note: string, who: string) {
  if (!fromId || !intoId || fromId === intoId) throw new Error('Choose a different entry to merge into.');
  if (!String(note || '').trim()) throw new Error('Say in a few words how you know these are the same person or group.');
  const a = await env.DB.prepare("SELECT * FROM actors WHERE id=? AND status='approved'").bind(fromId).first<any>();
  const b = await env.DB.prepare("SELECT * FROM actors WHERE id=? AND status='approved'").bind(intoId).first<any>();
  if (!a || !b) throw new Error('Both entries must be approved records.');
  const hidden = a.sensitive && a.pseudonym; // a protected name never becomes a visible alias
  const aliases = [...new Set([...aliasList(b), hidden ? a.pseudonym : a.name, ...aliasList(a)])].filter(x => x && x !== b.name && x !== b.pseudonym);
  await env.DB.batch([
    ...STALE_FOR_ACTOR(env, fromId),
    env.DB.prepare('UPDATE participations SET merged_from=coalesce(merged_from, actor_id), actor_id=?1 WHERE actor_id=?2').bind(intoId, fromId),
    env.DB.prepare('UPDATE responses SET merged_from=coalesce(merged_from, actor_id), actor_id=?1 WHERE actor_id=?2').bind(intoId, fromId),
    env.DB.prepare("UPDATE actors SET status='merged', merged_into=? WHERE id=?").bind(intoId, fromId),
    env.DB.prepare('UPDATE actors SET aliases=?, sensitive=max(sensitive, ?), pseudonym=coalesce(nullif(pseudonym,\'\'), ?) WHERE id=?').bind(JSON.stringify(aliases), a.sensitive ? 1 : 0, hidden ? a.pseudonym : null, intoId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'merge', 'actor', intoId, `${hidden ? a.pseudonym : a.name} (${fromId}) merged into ${b.sensitive && b.pseudonym ? b.pseudonym : b.name}. Reason: ${String(note).slice(0, 500)}`),
  ]);
  return { into: intoId };
}
export async function unmergeActor(env: Env, fromId: string, who: string) {
  const a = await env.DB.prepare("SELECT * FROM actors WHERE id=? AND status='merged'").bind(fromId).first<any>();
  if (!a) return null;
  const b = await env.DB.prepare('SELECT * FROM actors WHERE id=?').bind(a.merged_into).first<any>();
  const gone = new Set([a.name, a.pseudonym, ...aliasList(a)]);
  await env.DB.batch([
    env.DB.prepare('UPDATE participations SET actor_id=merged_from, merged_from=NULL WHERE merged_from=?').bind(fromId),
    env.DB.prepare('UPDATE responses SET actor_id=merged_from, merged_from=NULL WHERE merged_from=?').bind(fromId),
    env.DB.prepare("UPDATE actors SET status='approved', merged_into=NULL WHERE id=?").bind(fromId),
    ...(b ? [env.DB.prepare('UPDATE actors SET aliases=? WHERE id=?').bind(JSON.stringify(aliasList(b).filter(x => !gone.has(x))), b.id)] : []),
    ...STALE_FOR_ACTOR(env, fromId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'unmerge', 'actor', fromId, `Separated again from ${a.merged_into}`),
  ]);
  return { id: fromId };
}

export async function stats(env: Env) {
  const one = async (sql: string) => ((await env.DB.prepare(sql).first<any>())?.n ?? 0);
  return {
    events: await one("SELECT count(*) n FROM events WHERE status='approved'"),
    acts: await one("SELECT count(*) n FROM acts WHERE status='approved' AND event_id IN (SELECT id FROM events WHERE status='approved')"),
    actors: await one("SELECT count(*) n FROM actors WHERE status='approved'"),
    out: await one(`SELECT count(*) n FROM events WHERE status IN ('dropped','withdrawn')`),
    sources: await one('SELECT count(*) n FROM sources'),
    drafts: await one("SELECT count(*) n FROM batches WHERE status='draft'"),
  };
}

// ---------- upload queue ----------
export const CONSENT: Record<string, string> = {
  public: 'Public material (published report, press release, court decision)',
  legal: 'The person agreed to its use for documentation and legal action',
  internal: 'The person agreed to internal use only',
  none: 'Consent not obtained or not known yet',
};
export async function queueSource(env: Env, s: { title: string; url?: string; kind?: string; author_org?: string; text?: string; file?: File; case_id?: string | null; consent?: string; provenance?: string; ai_mode?: string }, who: string) {
  const id = newId('src');
  if (s.url && !/^https?:\/\//i.test(String(s.url).trim())) throw new Error('The link must start with http:// or https://');
  if (!String(s.title || '').trim()) throw new Error('A source needs a title.');
  let fileKey: string | null = null, ctype: string | null = null, sha: string | null = null, bytes: number | null = null;
  if (s.file && s.file.size) {
    fileKey = `sources/${id}/${s.file.name.replace(/[^\w.\- ]/g, '_')}`;
    ctype = s.file.type || 'application/octet-stream';
    const buf = await s.file.arrayBuffer();
    sha = await sha256hex(buf); bytes = buf.byteLength; // fingerprint of the original, taken at hand-in
    await env.FILES.put(fileKey, buf, { httpMetadata: { contentType: ctype } });
  } else if (s.text) { sha = await sha256hex(String(s.text)); bytes = new TextEncoder().encode(String(s.text)).length; }
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sources (id,title,kind,author_org,url,text,file_key,content_type,queue_status,created_by,case_id,sha256,bytes,consent,provenance,ai_mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, String(s.title).slice(0, 300), String(s.kind || 'report').slice(0, 40), s.author_org ? String(s.author_org).slice(0, 200) : null, s.url ? String(s.url).trim().slice(0, 2000) : null, s.text ? String(s.text) : null, fileKey, ctype, 'waiting', who, typeof s.case_id === 'string' ? s.case_id : null, sha, bytes, CONSENT[String(s.consent)] ? String(s.consent) : null, s.provenance ? String(s.provenance).slice(0, 1000) : null, s.ai_mode === 'powerful' ? 'powerful' : 'secure'),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, who.startsWith('api:') ? 'api' : 'web', 'upload', 'source', id, `${String(s.title).slice(0, 120)}${sha ? ' · sha256 ' + sha : ''} · ${s.ai_mode === 'powerful' ? 'powerful AI (public or training material)' : 'secure AI'}`),
  ]);
  return { source_id: id };
}

export async function listQueue(env: Env) {
  return (await env.DB.prepare("SELECT id,title,kind,author_org,url,file_key,content_type,created_by,created_at FROM sources WHERE queue_status='waiting' ORDER BY created_at").all()).results;
}

export async function markCoded(env: Env, sourceId: string) {
  await env.DB.prepare("UPDATE sources SET queue_status='coded' WHERE id=? AND queue_status IN ('waiting','coding','failed')").bind(sourceId).run();
}

// ---------- narratives ----------
export async function saveNarrative(env: Env, n: any, who: string, via: string) {
  const id = newId('nar');
  await env.DB.prepare('INSERT INTO narratives (id,event_id,title,body,footnotes,audience,created_by,via) VALUES (?,?,?,?,?,?,?,?)')
    .bind(id, n.event_id, n.title ?? null, n.body, JSON.stringify(n.footnotes || []), n.audience || 'court', who, via).run();
  return { narrative_id: id };
}

export async function latestNarrative(env: Env, eventId: string) {
  const r = await env.DB.prepare('SELECT * FROM narratives WHERE event_id=? ORDER BY created_at DESC LIMIT 1').bind(eventId).first<any>();
  return r ? { ...r, footnotes: JSON.parse(r.footnotes || '[]') } : null;
}

// ---------- decisions (legal sources) and precedents ----------
export interface DecisionInput {
  body: string; reference?: string; title: string; complainant?: string; respondent?: string; decision_date?: string;
  stage?: string; outcome?: string; summary?: string; remedies?: string[];
  findings?: { instrument: string; provision: string; topic?: string; finding: string; reasoning_quote?: string; locator?: string }[];
}

export function decisionStatements(env: Env, d: DecisionInput, sourceId: string, batchId: string) {
  const db = env.DB, id = newId('dec');
  const st: Statement[] = [
    db.prepare('INSERT INTO decisions (id,source_id,body,reference,title,complainant,respondent,decision_date,stage,outcome,summary,remedies,batch_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, sourceId, d.body, d.reference ?? null, d.title, d.complainant ?? null, d.respondent ?? null, d.decision_date ?? null, d.stage ?? null, d.outcome ?? null, d.summary ?? null, JSON.stringify(d.remedies || []), batchId),
    db.prepare('INSERT INTO search_index (entity,id,title,body) VALUES (?,?,?,?)').bind('decision', id, `${d.reference || ''} ${d.title}`, [d.body, d.respondent, d.summary, ...(d.findings || []).map(f => `${f.instrument} ${f.provision} ${f.topic || ''}`)].filter(Boolean).join(' ')),
  ];
  for (const f of d.findings || [])
    st.push(db.prepare('INSERT INTO decision_findings (id,decision_id,instrument,provision,topic,finding,reasoning_quote,locator,batch_id) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(newId('fnd'), id, f.instrument, f.provision, f.topic ?? null, f.finding, f.reasoning_quote ?? null, f.locator ?? null, batchId));
  return { id, st };
}

export async function listDecisions(env: Env) {
  return (await env.DB.prepare(`SELECT d.*, (SELECT count(*) FROM decision_findings f WHERE f.decision_id=d.id AND f.finding='violated') AS violations FROM decisions d WHERE d.status='approved' ORDER BY d.decision_date DESC`).all()).results;
}

export async function getDecision(env: Env, id: string) {
  const d = await env.DB.prepare('SELECT d.*, s.url AS source_url, s.title AS source_title FROM decisions d LEFT JOIN sources s ON s.id=d.source_id WHERE d.id=?').bind(id).first<any>();
  if (!d) return null;
  const { results: findings } = await env.DB.prepare('SELECT * FROM decision_findings WHERE decision_id=? ORDER BY instrument, CAST(replace(replace(provision,\'Article \',\'\'),\'(\',\'.\') AS REAL)').bind(id).all();
  const { results: events } = await env.DB.prepare('SELECT id, title, date_text FROM events WHERE batch_id=?').bind(d.batch_id).all();
  const num = (f: any) => parseFloat((String(f.provision).match(/\d+(\.\d+)?/) || ['999'])[0]);
  const rank = (f: any) => (f.instrument === 'African Charter' ? 0 : 1);
  findings.sort((a: any, b: any) => rank(a) - rank(b) || String(a.instrument).localeCompare(String(b.instrument)) || num(a) - num(b));
  return { ...d, remedies: JSON.parse(d.remedies || '[]'), findings, events };
}

// Precedents for the AI: every decision with its findings (compact). Fine for hundreds; add FTS ranking beyond that.
export async function precedentDigest(env: Env, limit = 60) {
  const { results } = await env.DB.prepare(
    `SELECT d.id, d.body, d.reference, d.title, d.respondent, d.decision_date, d.outcome, d.summary,
       (SELECT group_concat(f.instrument || ' ' || f.provision || ' (' || coalesce(f.topic,'') || '): ' || f.finding, '; ') FROM decision_findings f WHERE f.decision_id=d.id) AS findings
     FROM decisions d WHERE d.status='approved' ORDER BY d.decision_date DESC LIMIT ?`).bind(limit).all();
  return results;
}

export async function saveLegalAnalysis(env: Env, a: any, who: string, via: string) {
  const id = newId('law');
  const { event_id, ...analysis } = a;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO legal_analyses (id,event_id,analysis,created_by,via) VALUES (?,?,?,?,?)').bind(id, event_id, JSON.stringify(analysis), who, via),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, via, 'legal_analysis', 'event', event_id),
  ]);
  return { analysis_id: id };
}

export async function saveCaseLegalAnalysis(env: Env, caseId: string, a: any, who: string, via: string) {
  const id = newId('law');
  const { event_id, ...analysis } = a;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO case_legal_analyses (id,case_id,analysis,created_by,via) VALUES (?,?,?,?,?)').bind(id, caseId, JSON.stringify(analysis), who, via),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, via, 'legal_analysis', 'case', caseId),
  ]);
  return { analysis_id: id };
}
export async function latestCaseLegalAnalysis(env: Env, caseId: string) {
  const r = await env.DB.prepare('SELECT * FROM case_legal_analyses WHERE case_id=? ORDER BY created_at DESC LIMIT 1').bind(caseId).first<any>();
  return r ? { ...r, analysis: JSON.parse(r.analysis) } : null;
}

export async function latestLegalAnalysis(env: Env, eventId: string) {
  const r = await env.DB.prepare('SELECT * FROM legal_analyses WHERE event_id=? ORDER BY created_at DESC LIMIT 1').bind(eventId).first<any>();
  return r ? { ...r, analysis: JSON.parse(r.analysis) } : null;
}


// Deletes a source, its file, and everything coded from it (its batches and their records).
// People, groups and places that other sources also use are kept.
export async function deleteSource(env: Env, sourceId: string, who: string) {
  const db = env.DB;
  const src = await db.prepare('SELECT id, title, file_key, text_key, sha256 FROM sources WHERE id=?').bind(sourceId).first<any>();
  if (!src) return null;
  const B = `(SELECT id FROM batches WHERE source_id=?1)`;
  const EV = `(SELECT id FROM events WHERE batch_id IN ${B})`;
  const ACT = `(SELECT id FROM acts WHERE batch_id IN ${B} OR event_id IN ${EV})`;
  const DEC = `(SELECT id FROM decisions WHERE source_id=?1 OR batch_id IN ${B})`;
  const q = (sql: string) => db.prepare(sql).bind(sourceId);
  // Events this source touched, for marking AI write-ups out of date (worked out before anything is deleted)
  const touched = (await db.prepare(`SELECT DISTINCT e FROM (
      SELECT target_id AS e FROM evidence WHERE source_id=?1 AND target_type='event'
      UNION SELECT a.event_id FROM evidence ev JOIN acts a ON a.id=ev.target_id WHERE ev.source_id=?1 AND ev.target_type='act'
      UNION SELECT event_id FROM acts WHERE batch_id IN ${B}
      UNION SELECT a.event_id FROM participations p JOIN acts a ON a.id=p.act_id WHERE p.batch_id IN ${B})`).bind(sourceId).all<any>()).results.map((r: any) => r.e);
  const T = touched.length ? `(${touched.map(() => '?').join(',')})` : "('')";
  const stmts = [
    // An act another source also backs (its own people or quotes) stays, handed over to that source's batch
    q(`UPDATE acts SET batch_id=coalesce(
         (SELECT p.batch_id FROM participations p WHERE p.act_id=acts.id AND p.batch_id NOT IN ${B} LIMIT 1),
         (SELECT ev.batch_id FROM evidence ev WHERE ev.target_type='act' AND ev.target_id=acts.id AND ev.source_id<>?1 LIMIT 1))
       WHERE batch_id IN ${B} AND (EXISTS (SELECT 1 FROM participations p WHERE p.act_id=acts.id AND p.batch_id NOT IN ${B})
         OR EXISTS (SELECT 1 FROM evidence ev WHERE ev.target_type='act' AND ev.target_id=acts.id AND ev.source_id<>?1))`),
    // An event another source also backs (its own acts or quotes) stays
    q(`UPDATE events SET batch_id=coalesce(
         (SELECT a.batch_id FROM acts a WHERE a.event_id=events.id AND a.batch_id NOT IN ${B} LIMIT 1),
         (SELECT ev.batch_id FROM evidence ev WHERE ev.target_type='event' AND ev.target_id=events.id AND ev.source_id<>?1 LIMIT 1))
       WHERE batch_id IN ${B} AND (EXISTS (SELECT 1 FROM acts a WHERE a.event_id=events.id AND a.batch_id NOT IN ${B})
         OR EXISTS (SELECT 1 FROM evidence ev WHERE ev.target_type='event' AND ev.target_id=events.id AND ev.source_id<>?1))`),
    // AI write-ups that drew on this source are now out of date
    db.prepare(`UPDATE narratives SET stale=1 WHERE event_id IN ${T}`).bind(...touched),
    db.prepare(`UPDATE legal_analyses SET stale=1 WHERE event_id IN ${T}`).bind(...touched),
    db.prepare(`UPDATE case_reviews SET stale=1 WHERE event_id IN ${T}`).bind(...touched),
    db.prepare(`UPDATE case_narratives SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id IN ${T})`).bind(...touched),
    db.prepare(`UPDATE case_legal_analyses SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id IN ${T})`).bind(...touched),
    db.prepare(`UPDATE submissions SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id IN ${T})`).bind(...touched),
    q(`DELETE FROM search_index WHERE (entity='event' AND id IN ${EV}) OR (entity='source' AND id=?1)`),
    q(`DELETE FROM case_events WHERE event_id IN ${EV}`),
    q(`DELETE FROM evidence WHERE source_id=?1 OR batch_id IN ${B} OR (target_type='act' AND target_id IN ${ACT}) OR (target_type='event' AND target_id IN ${EV}) OR (target_type='participation' AND target_id IN (SELECT id FROM participations WHERE batch_id IN ${B} OR act_id IN ${ACT}))`),
    q(`DELETE FROM participations WHERE batch_id IN ${B} OR act_id IN ${ACT}`),
    q(`DELETE FROM responses WHERE batch_id IN ${B} OR event_id IN ${EV}`),
    q(`DELETE FROM case_reviews WHERE event_id IN ${EV}`),
    q(`DELETE FROM narratives WHERE event_id IN ${EV}`),
    q(`DELETE FROM legal_analyses WHERE event_id IN ${EV}`),
    q(`DELETE FROM acts WHERE id IN ${ACT}`),
    q(`DELETE FROM events WHERE id IN ${EV}`),
    q(`DELETE FROM decision_findings WHERE decision_id IN ${DEC} OR batch_id IN ${B}`),
    q(`DELETE FROM decisions WHERE id IN ${DEC}`),
    // People and places from these batches, unless something else still points at them
    q(`DELETE FROM search_index WHERE entity='actor' AND id IN (SELECT id FROM actors WHERE batch_id IN ${B} AND id NOT IN (SELECT actor_id FROM participations) AND id NOT IN (SELECT actor_id FROM responses WHERE actor_id IS NOT NULL))`),
    q(`DELETE FROM actors WHERE batch_id IN ${B} AND id NOT IN (SELECT actor_id FROM participations) AND id NOT IN (SELECT actor_id FROM responses WHERE actor_id IS NOT NULL)`),
    q(`UPDATE actors SET batch_id=NULL WHERE batch_id IN ${B}`),
    // A person who had been merged into an entry that is now gone stands on their own again
    db.prepare("UPDATE actors SET status='approved', merged_into=NULL WHERE status='merged' AND merged_into NOT IN (SELECT id FROM actors)"),
    q(`DELETE FROM places WHERE batch_id IN ${B} AND id NOT IN (SELECT place_id FROM events WHERE place_id IS NOT NULL) AND id NOT IN (SELECT place_id FROM acts WHERE place_id IS NOT NULL) AND id NOT IN (SELECT parent_id FROM places WHERE parent_id IS NOT NULL)`),
    q(`UPDATE places SET batch_id=NULL WHERE batch_id IN ${B}`),
    q(`DELETE FROM batches WHERE source_id=?1`),
    q(`DELETE FROM sources WHERE id=?1`),
    db.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'delete', 'source', sourceId, `${src.title}${src.sha256 ? ' · sha256 ' + src.sha256 : ''}`),
  ];
  await db.batch(stmts);
  if (src.file_key) await env.FILES.delete(src.file_key);
  // the text read out of its PDF goes too
  if (String(src.text_key || '').startsWith('text/')) await env.FILES.delete(src.text_key);
  return src;
}

// Stops a coding job: it won't be retried, and if the AI is still answering, the answer is thrown away.
export async function stopCoding(env: Env, sourceId: string, who: string) {
  await env.DB.batch([
    env.DB.prepare("UPDATE sources SET queue_status='stopped', notes=coalesce(notes,'') || ? WHERE id=? AND queue_status IN ('waiting','coding')").bind(`\nStopped by ${who}.`, sourceId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id) VALUES (?,?,?,?,?)').bind(who, 'web', 'stop', 'source', sourceId),
  ]);
}

// ---------- grouping events into cases ----------
export async function eventsDigest(env: Env, scope: 'unsorted' | 'all', limit = 300) {
  return (await env.DB.prepare(`SELECT e.id, e.title, e.date_text, e.date_start, p.name AS place, substr(e.summary, 1, 300) AS summary,
      (SELECT group_concat(DISTINCT a.act_type) FROM acts a WHERE a.event_id=e.id) AS acts,
      (SELECT group_concat(DISTINCT ${NAME()}) FROM participations pa JOIN acts a ON a.id=pa.act_id JOIN actors ac ON ac.id=pa.actor_id WHERE a.event_id=e.id AND pa.role IN ('perpetrator','commander')) AS perpetrators,
      (SELECT group_concat(DISTINCT substr(${NAME()},1,60)) FROM participations pa JOIN acts a ON a.id=pa.act_id JOIN actors ac ON ac.id=pa.actor_id WHERE a.event_id=e.id AND pa.role='victim') AS victims,
      (SELECT group_concat(DISTINCT s.title) FROM evidence ev JOIN sources s ON s.id=ev.source_id WHERE (ev.target_type='event' AND ev.target_id=e.id) OR (ev.target_type='act' AND ev.target_id IN (SELECT id FROM acts WHERE event_id=e.id))) AS sources,
      (SELECT group_concat(c.title, ' | ') FROM case_events ce JOIN cases c ON c.id=ce.case_id WHERE ce.event_id=e.id) AS in_cases
    FROM events e LEFT JOIN places p ON p.id=e.place_id
    WHERE e.status='approved' AND (?1 = 'all' OR e.id NOT IN (SELECT event_id FROM case_events))
    ORDER BY e.date_start, e.created_at LIMIT ?2`).bind(scope, limit).all()).results as any[];
}
export async function saveCaseSuggestion(env: Env, scope: string, payload: any, who: string, via: string) {
  const id = newId('sug');
  await env.DB.batch([
    env.DB.prepare("UPDATE case_suggestions SET status='dismissed' WHERE status='pending'"),
    env.DB.prepare('INSERT INTO case_suggestions (id,scope,payload,created_by,via) VALUES (?,?,?,?,?)').bind(id, scope, JSON.stringify(payload), who, via),
  ]);
  return { suggestion_id: id };
}
export async function pendingCaseSuggestion(env: Env) {
  const r = await env.DB.prepare("SELECT * FROM case_suggestions WHERE status='pending' ORDER BY created_at DESC LIMIT 1").first<any>();
  if (!r) return null;
  // Events can be deleted (with their source) after a proposal was made: show only the ones that still exist
  let payload: any = {}; try { payload = JSON.parse(r.payload); } catch {}
  const live = await existingEvents(env);
  payload.groups = (Array.isArray(payload.groups) ? payload.groups : []).map((g: any) => ({ ...g, event_ids: (g.event_ids || []).filter((e: string) => live.has(e)) })).filter((g: any) => g.event_ids.length);
  return { ...r, payload };
}
export async function existingEvents(env: Env): Promise<Set<string>> {
  return new Set((await env.DB.prepare(`SELECT id FROM events WHERE status NOT IN ${OUT}`).all<any>()).results.map(r => r.id));
}
export async function closeCaseSuggestion(env: Env, id: string, status: 'applied' | 'dismissed') {
  await env.DB.prepare('UPDATE case_suggestions SET status=? WHERE id=?').bind(status, id).run();
}

// ---------- review item by item, and withdrawal ----------
// Approve a draft keeping only the ticked events and acts; the rest is dropped, with the reason, and kept as history.
export async function decideBatchItems(env: Env, batchId: string, keepEvents: string[], keepActs: string[], note: string, who: string) {
  if (await ownHandIn(env, batchId, who)) throw new Error(TWO_PERSON);
  const b: any = await getBatch(env, batchId);
  if (!b || b.batch.status !== 'draft') return null;
  const stmts: Statement[] = [];
  let dropped = 0;
  for (const cf of b.events) {
    const e = cf.event, ownEvent = e.batch_id === batchId;
    const keepE = keepEvents.includes(e.id);
    if (ownEvent) {
      stmts.push(env.DB.prepare(`UPDATE events SET status=?, status_note=?, status_by=?, status_at=datetime('now') WHERE id=?`).bind(keepE ? 'approved' : 'dropped', keepE ? null : (note || null), who, e.id));
      if (!keepE) dropped++;
    }
    for (const a of cf.acts) {
      if (a.batch_id !== batchId) continue;
      const keepA = keepE && keepActs.includes(a.id);
      stmts.push(env.DB.prepare(`UPDATE acts SET status=?, status_note=?, status_by=?, status_at=datetime('now') WHERE id=?`).bind(keepA ? 'approved' : 'dropped', keepA ? null : (note || null), who, a.id));
      if (!keepA) dropped++;
    }
  }
  for (const t of ['actors', 'places', 'decisions']) stmts.push(env.DB.prepare(`UPDATE ${t} SET status='approved' WHERE batch_id=?`).bind(batchId));
  stmts.push(env.DB.prepare(`UPDATE batches SET status='approved', reviewed_by=?, reviewed_at=datetime('now') WHERE id=?`).bind(who, batchId));
  stmts.push(env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'approve_items', 'batch', batchId, `${dropped} items dropped${note ? ': ' + note : ''}`));
  await env.DB.batch(stmts);
  await foldSameNames(env, batchId, who);
  return { dropped };
}

// Withdraw an approved event or act: it leaves the record, stays in the history, and write-ups based on it go out of date.
export async function withdraw(env: Env, kind: 'event' | 'act', id: string, note: string, who: string) {
  const row: any = kind === 'event' ? await env.DB.prepare('SELECT id FROM events WHERE id=?').bind(id).first() : await env.DB.prepare('SELECT id, event_id FROM acts WHERE id=?').bind(id).first();
  if (!row) return null;
  const eventId = kind === 'event' ? id : row.event_id;
  const table = kind === 'event' ? 'events' : 'acts';
  await env.DB.batch([
    env.DB.prepare(`UPDATE ${table} SET status='withdrawn', status_note=?, status_by=?, status_at=datetime('now') WHERE id=?`).bind(note || null, who, id),
    env.DB.prepare('UPDATE narratives SET stale=1 WHERE event_id=?').bind(eventId),
    env.DB.prepare('UPDATE legal_analyses SET stale=1 WHERE event_id=?').bind(eventId),
    env.DB.prepare('UPDATE case_reviews SET stale=1 WHERE event_id=?').bind(eventId),
    env.DB.prepare('UPDATE case_narratives SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id=?)').bind(eventId),
    env.DB.prepare('UPDATE case_legal_analyses SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id=?)').bind(eventId),
    env.DB.prepare('UPDATE submissions SET stale=1 WHERE case_id IN (SELECT case_id FROM case_events WHERE event_id=?)').bind(eventId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'withdraw', kind, id, note || null),
  ]);
  return { event_id: eventId };
}

export async function withdrawnActs(env: Env, eventId: string) {
  return (await env.DB.prepare(`SELECT a.id, a.act_type, v.label AS act_label, a.date_text, a.status, a.status_note, a.status_by, a.status_at,
      (SELECT s.title FROM batches b JOIN sources s ON s.id=b.source_id WHERE b.id=a.batch_id) AS source_title
    FROM acts a LEFT JOIN vocab v ON v.kind='act_type' AND v.code=a.act_type WHERE a.event_id=? AND a.status IN ('dropped','withdrawn') ORDER BY a.status_at`).bind(eventId).all()).results as any[];
}

// Read a source again with a reviewer's note: any draft from it is set aside, and a new draft is coded.
export async function prepareRecode(env: Env, sourceId: string, note: string, who: string) {
  await env.DB.batch([
    ...['events', 'acts', 'actors', 'places', 'decisions'].map(t => env.DB.prepare(`UPDATE ${t} SET status='rejected' WHERE batch_id IN (SELECT id FROM batches WHERE source_id=? AND status='draft')`).bind(sourceId)),
    env.DB.prepare(`UPDATE batches SET status='rejected', reviewed_by=?, reviewed_at=datetime('now') WHERE source_id=? AND status='draft'`).bind(who, sourceId),
    env.DB.prepare(`UPDATE sources SET recode_note=?, queue_status='waiting' WHERE id=?`).bind(note, sourceId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'recode', 'source', sourceId, note),
  ]);
}

// Events taken out of the record, for the history list
export async function outEvents(env: Env) {
  return (await env.DB.prepare(`SELECT e.id, e.title, e.date_text, e.status, e.status_note, e.status_by, e.status_at FROM events e WHERE e.status IN ('dropped','withdrawn') ORDER BY e.status_at DESC`).all()).results as any[];
}
export async function auditLog(env: Env, limit = 300) {
  return (await env.DB.prepare("SELECT at, who, via, action, entity, entity_id, detail FROM audit WHERE action<>'usage' ORDER BY id DESC LIMIT ?").bind(limit).all()).results as any[];
}
// Recompute a stored file's fingerprint and compare it with the one taken at hand-in
export async function checkIntegrity(env: Env, sourceId: string) {
  const s = await env.DB.prepare('SELECT id, title, file_key, content_type, text, text_key, sha256, bytes, created_by, created_at, consent, provenance, (SELECT count(*) FROM evidence WHERE source_id=sources.id) AS quotes, (SELECT count(*) FROM evidence WHERE source_id=sources.id AND verified=1) AS q_ok, (SELECT count(*) FROM evidence WHERE source_id=sources.id AND verified=0) AS q_bad FROM sources WHERE id=?').bind(sourceId).first<any>();
  if (!s) return null;
  let now: string | null = null;
  if (s.file_key) { const o = await env.FILES.get(s.file_key); now = o ? await sha256hex(await o.arrayBuffer()) : null; }
  else if (s.text) now = await sha256hex(String(s.text));
  return { source: s, now, match: !!s.sha256 && now === s.sha256 };
}
