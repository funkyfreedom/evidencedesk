import * as D from './db';
import type { Env } from './db';

const ev = { type: 'array', items: { type: 'object', required: ['quote'], properties: {
  quote: { type: 'string', description: 'Exact words copied from the source. Must appear verbatim in the source text.' },
  locator: { type: 'string', description: 'Page, paragraph or timestamp' },
  evidence_kind: { type: 'string', enum: ['eyewitness', 'victim', 'relative', 'medical', 'video', 'photo', 'document', 'secondary'] },
} } };

export const TOOLS = [
  {
    name: 'suggest_cases',
    description: 'Propose how to group events into cases. Each group either joins an existing case (case_id) or is a new case (title). A person reviews the proposal before anything changes.',
    inputSchema: { type: 'object', required: ['groups'], properties: {
      groups: { type: 'array', items: { type: 'object', required: ['title', 'event_ids', 'reason'], properties: {
        case_id: { type: 'string', description: 'Id of an existing case these events belong in. Leave out for a new case.' },
        title: { type: 'string', description: 'Case name: place and period or the subject, e.g. "Goma, February 2025" or "Detention in El Fasher, 2024"' },
        description: { type: 'string', description: 'One line on what the case covers' },
        country: { type: 'string' }, period: { type: 'string' },
        event_ids: { type: 'array', items: { type: 'string' } },
        reason: { type: 'string', description: 'One or two sentences: what ties these events together (place, period, perpetrators, victims, pattern)' },
      } } },
      left_out: { type: 'array', items: { type: 'object', properties: { event_id: { type: 'string' }, reason: { type: 'string' } } }, description: 'Events that fit no group, with why' },
    } },
  },
  { name: 'get_vocabulary', description: 'List the act types and roles to use when coding. Call before ingest_batch.', inputSchema: { type: 'object', properties: {} } },
  { name: 'search', description: 'Full-text search across events, acts, actors and sources.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } } },
  { name: 'find_actor', description: 'Find existing actors that may match a name, to avoid duplicates. Use existing_id in ingest_batch for a match.', inputSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } } },
  {
    name: 'ingest_batch',
    description: 'Store a whole coded source in one atomic call: the source, places, actors, events, acts with participants and evidence passages, and responses. Everything lands as a draft batch for human review. Use local "ref" strings to link items inside the batch.',
    inputSchema: {
      type: 'object', required: ['source', 'events', 'acts'],
      properties: {
        source: { type: 'object', required: ['title'], properties: {
          title: { type: 'string' }, kind: { type: 'string', enum: ['report', 'written_testimony', 'oral_testimony', 'document', 'media'] },
          author_org: { type: 'string' }, published: { type: 'string' }, url: { type: 'string' },
          text: { type: 'string', description: 'Full text of the source, used to verify quotes and show passages' },
          notes: { type: 'string', description: 'Methodology, e.g. "HRW interviewed 22 people by phone"' },
          existing_id: { type: 'string' } } },
        summary: { type: 'string', description: 'One paragraph on what this source documents' },
        flags: { type: 'array', items: { type: 'string' }, description: 'Uncertainties for the reviewer' },
        places: { type: 'array', items: { type: 'object', required: ['ref', 'name'], properties: { ref: { type: 'string' }, name: { type: 'string' }, parent_ref: { type: 'string' }, kind: { type: 'string' }, existing_id: { type: 'string' } } } },
        actors: { type: 'array', items: { type: 'object', required: ['ref', 'name'], properties: {
          ref: { type: 'string' }, existing_id: { type: 'string' },
          kind: { type: 'string', enum: ['person', 'group', 'institution', 'armed_group', 'state_force', 'unknown'] },
          name: { type: 'string' }, pseudonym: { type: 'string' }, description: { type: 'string' },
          count_min: { type: 'integer' }, count_max: { type: 'integer' }, identified_count: { type: 'integer' }, sensitive: { type: 'boolean' } } } },
        events: { type: 'array', items: { type: 'object', required: ['ref', 'title'], properties: {
          ref: { type: 'string' }, existing_id: { type: 'string', description: 'Id of an existing event this source also describes. Its acts and evidence are added to that event.' }, title: { type: 'string' }, summary: { type: 'string' },
          date_start: { type: 'string', description: 'ISO date, partial allowed (2025-02)' }, date_end: { type: 'string' },
          date_precision: { type: 'string', enum: ['day', 'month', 'year', 'approx', 'unknown'] }, date_text: { type: 'string', description: 'Date as worded in the source' },
          place_ref: { type: 'string' }, evidence: ev } } },
        acts: { type: 'array', items: { type: 'object', required: ['event_ref', 'act_type'], properties: {
          ref: { type: 'string' }, existing_id: { type: 'string', description: 'Id of an existing act this source corroborates. Only new participants and evidence are added.' }, event_ref: { type: 'string' }, act_type: { type: 'string' }, description: { type: 'string' },
          date_start: { type: 'string' }, date_end: { type: 'string' }, date_precision: { type: 'string', enum: ['day', 'month', 'year', 'approx', 'unknown'] }, date_text: { type: 'string' },
          place_ref: { type: 'string' }, victim_count_min: { type: 'integer' }, victim_count_max: { type: 'integer' },
          confidence: { type: 'string', enum: ['confirmed', 'credible', 'alleged'] },
          participants: { type: 'array', items: { type: 'object', required: ['actor_ref', 'role'], properties: { actor_ref: { type: 'string' }, role: { type: 'string' }, role_detail: { type: 'string' }, confidence: { type: 'string', enum: ['confirmed', 'credible', 'alleged'] } } } },
          evidence: ev } } },
        responses: { type: 'array', items: { type: 'object', required: ['event_ref', 'action'], properties: { event_ref: { type: 'string' }, actor_ref: { type: 'string' }, action: { type: 'string' }, date_text: { type: 'string' }, result: { type: 'string' } } } },
        decision: { type: 'object', description: 'Only for legal sources (a decision of a court or treaty body). Its findings become precedents.', required: ['body', 'title'], properties: {
          body: { type: 'string' }, reference: { type: 'string' }, title: { type: 'string' }, complainant: { type: 'string' }, respondent: { type: 'string' },
          decision_date: { type: 'string' }, stage: { type: 'string', enum: ['admissibility', 'merits', 'provisional_measures', 'other'] },
          outcome: { type: 'string', enum: ['violation_found', 'no_violation', 'inadmissible', 'struck_out', 'mixed'] }, summary: { type: 'string' },
          remedies: { type: 'array', items: { type: 'string' } },
          findings: { type: 'array', items: { type: 'object', required: ['instrument', 'provision', 'finding'], properties: {
            instrument: { type: 'string' }, provision: { type: 'string', description: 'e.g. Article 4' }, topic: { type: 'string' },
            finding: { type: 'string', enum: ['violated', 'not_violated', 'not_examined', 'applied'] },
            reasoning_quote: { type: 'string', description: 'Exact words from the decision' }, locator: { type: 'string', description: 'Paragraph number' } } } },
        } },
      },
    },
  },
  { name: 'list_batches', description: 'List ingested batches, optionally by status.', inputSchema: { type: 'object', properties: { status: { type: 'string', enum: ['draft', 'approved', 'rejected'] } } } },
  { name: 'get_batch', description: 'Read a batch with all its events, acts, actors and automatic checks.', inputSchema: { type: 'object', required: ['batch_id'], properties: { batch_id: { type: 'string' } } } },
  { name: 'decide_batch', description: 'Approve or reject a draft batch. Reviewer role only.', inputSchema: { type: 'object', required: ['batch_id', 'decision'], properties: { batch_id: { type: 'string' }, decision: { type: 'string', enum: ['approve', 'reject'] } } } },
  { name: 'list_events', description: 'List events with act counts and latest case-readiness rating.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_case_file', description: 'Full case file for an event: acts, participants, evidence passages, responses, automatic gap checks and the latest case review. Use it before save_case_review.', inputSchema: { type: 'object', required: ['event_id'], properties: { event_id: { type: 'string' } } } },
  {
    name: 'save_case_review',
    description: 'Save a legal readiness review for an event: rating, the missing facts, follow-up questions for witnesses, and guidance for activists collecting future testimonies.',
    inputSchema: { type: 'object', required: ['event_id', 'readiness', 'summary'], properties: {
      event_id: { type: 'string' }, readiness: { type: 'string', enum: ['strong', 'partial', 'weak'] },
      forum: { type: 'string', description: 'The forum assessed, e.g. national military court, ICC, UN special procedure, African Commission' },
      summary: { type: 'string' },
      missing: { type: 'array', items: { type: 'object', required: ['fact', 'why'], properties: { fact: { type: 'string' }, why: { type: 'string' }, priority: { type: 'string', enum: ['high', 'medium', 'low'] } } } },
      follow_up: { type: 'array', items: { type: 'object', required: ['question'], properties: { to: { type: 'string' }, question: { type: 'string' } } } },
      guidance: { type: 'array', items: { type: 'string' } },
    } },
  },
  {
    name: 'save_legal_analysis',
    description: 'Save the legal analysis of a case: facts summary, legal qualification of each act with its elements, responsibility, forums with jurisdiction and admissibility tests, precedents, gaps. A draft for a lawyer, never a final opinion.',
    inputSchema: { type: 'object', required: ['event_id', 'facts_summary', 'qualifications', 'forums'], properties: {
      event_id: { type: 'string' },
      facts_summary: { type: 'string', description: 'The established facts in 4-6 neutral sentences' },
      context: { type: 'string', description: 'Armed conflict classification, occupation, pattern: the context elements a qualification depends on' },
      qualifications: { type: 'array', items: { type: 'object', required: ['acts', 'instrument', 'provision', 'qualification', 'elements'], properties: {
        acts: { type: 'string', description: 'Which acts, in words' }, instrument: { type: 'string' }, provision: { type: 'string' }, qualification: { type: 'string', description: 'e.g. Murder as a war crime' },
        elements: { type: 'array', items: { type: 'object', required: ['element', 'status'], properties: { element: { type: 'string' }, status: { type: 'string', enum: ['met', 'partly', 'missing'] }, basis: { type: 'string' } } } } } } },
      responsibility: { type: 'array', items: { type: 'object', required: ['subject', 'type', 'status'], properties: {
        subject: { type: 'string' }, type: { type: 'string', enum: ['state', 'armed_group', 'individual', 'command', 'complicity'] }, basis: { type: 'string' }, status: { type: 'string', enum: ['arguable', 'weak', 'not_yet'] } } } },
      forums: { type: 'array', items: { type: 'object', required: ['forum', 'verdict'], properties: {
        forum: { type: 'string' }, verdict: { type: 'string', enum: ['viable', 'possible', 'not_yet', 'unavailable'] },
        jurisdiction: { type: 'string' }, admissibility: { type: 'array', items: { type: 'object', required: ['test', 'status'], properties: { test: { type: 'string' }, status: { type: 'string', enum: ['met', 'unclear', 'not_met', 'not_applicable'] }, note: { type: 'string' } } } },
        next_step: { type: 'string' } } } },
      precedents: { type: 'array', items: { type: 'object', required: ['title', 'relevance'], properties: { decision_id: { type: 'string' }, title: { type: 'string' }, relevance: { type: 'string' }, distinguish: { type: 'string', description: 'How this case differs' } } } },
      law_cited: { type: 'array', description: 'Treaty articles from the law library that the analysis relies on', items: { type: 'object', required: ['instrument_id', 'article'], properties: { instrument_id: { type: 'string' }, article: { type: 'string', description: 'The article number only' }, quote: { type: 'string', description: 'Exact words of the article, copied word for word' }, used_for: { type: 'string' } } } },
      gaps: { type: 'array', items: { type: 'string' } },
    } },
  },
  { name: 'list_upload_queue', description: 'Sources handed in on the website and waiting to be coded.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_queued_source', description: 'Fetch a queued source: its URL, pasted text, or the uploaded file (PDF returned as an embedded resource). Then code it and call ingest_batch with source.existing_id set to this id.', inputSchema: { type: 'object', required: ['source_id'], properties: { source_id: { type: 'string' } } } },
  {
    name: 'save_narrative',
    description: 'Save a chronological narrative of a case. Every factual sentence must carry a footnote [^n] pointing to an evidence passage from get_case_file. Shown on the case page and printable.',
    inputSchema: { type: 'object', required: ['event_id', 'body', 'footnotes'], properties: {
      event_id: { type: 'string' }, title: { type: 'string' }, audience: { type: 'string', enum: ['court', 'public', 'internal'] },
      body: { type: 'string', description: 'Paragraphs separated by blank lines, footnote markers like [^1]' },
      footnotes: { type: 'array', items: { type: 'object', required: ['n', 'quote'], properties: { n: { type: 'integer' }, quote: { type: 'string' }, source_title: { type: 'string' }, locator: { type: 'string' } } } },
    } },
  },
  { name: 'who_did_what', description: 'For an actor, list every act they are linked to, with role, event, place, date, other participants and evidence count.', inputSchema: { type: 'object', required: ['actor_id'], properties: { actor_id: { type: 'string' } } } },
];

async function callTool(env: Env, name: string, a: any, who: string) {
  const via = 'claude-mcp';
  switch (name) {
    case 'get_vocabulary': return D.getVocab(env);
    case 'search': return D.search(env, a.query);
    case 'find_actor': return D.findActor(env, a.name);
    case 'ingest_batch': return D.ingestBatch(env, a, who, via);
    case 'list_batches': return D.listBatches(env, a.status);
    case 'get_batch': return D.getBatch(env, a.batch_id);
    case 'decide_batch': return D.decideBatch(env, a.batch_id, a.decision, who, via);
    case 'list_events': return D.listEvents(env);
    case 'get_case_file': return D.getCaseFile(env, a.event_id);
    case 'save_case_review': return D.saveCaseReview(env, a, who, via);
    case 'save_legal_analysis': return D.saveLegalAnalysis(env, a, who, via);
    case 'list_upload_queue': return D.listQueue(env);
    case 'get_queued_source': return getQueued(env, a.source_id);
    case 'save_narrative': return D.saveNarrative(env, a, who, via);
    case 'who_did_what': return D.whoDidWhat(env, a.actor_id);
    default: throw new Error(`Unknown tool ${name}`);
  }
}

async function getQueued(env: Env, id: string) {
  const s = await env.DB.prepare('SELECT id,title,kind,author_org,url,text,file_key,content_type FROM sources WHERE id=?').bind(id).first<any>();
  if (!s) throw new Error('Source not found');
  const out: any = { meta: { ...s, text: undefined, has_text: !!s.text } };
  if (s.text) out.text = s.text;
  if (s.file_key) {
    const obj = await env.FILES.get(s.file_key);
    if (obj) {
      const buf = new Uint8Array(await obj.arrayBuffer());
      let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      out.__resource = { uri: `evidence-desk://${s.file_key}`, mimeType: s.content_type, blob: btoa(bin) };
    }
  }
  return out;
}

// Minimal MCP over Streamable HTTP (JSON responses, stateless)
export async function handleMcp(req: Request, env: Env, who: string): Promise<Response> {
  if (req.method === 'GET') return new Response('Method not allowed', { status: 405 });
  const msg: any = await req.json();
  const handle = async (m: any) => {
    const reply = (result: any) => ({ jsonrpc: '2.0', id: m.id, result });
    const error = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    if (m.id === undefined) return null; // notification
    switch (m.method) {
      case 'initialize':
        return reply({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'evidence-desk', version: '0.1.0' },
          instructions: 'Human rights documentation database. To ingest a source: call get_vocabulary, find_actor for each named person or group, then ingest_batch once. To check a case: get_case_file then save_case_review. To write the court narrative: get_case_file then save_narrative. Check list_upload_queue for sources colleagues handed in.' });
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: TOOLS });
      case 'tools/call':
        try {
          const out: any = await callTool(env, m.params.name, m.params.arguments || {}, who);
          const content: any[] = [];
          if (out && out.__resource) { const r = out.__resource; delete out.__resource; content.push({ type: 'text', text: JSON.stringify(out, null, 1) }, { type: 'resource', resource: r }); }
          else content.push({ type: 'text', text: JSON.stringify(out, null, 1) });
          return reply({ content });
        } catch (e: any) {
          return reply({ content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
        }
      default: return error(-32601, `Method not found: ${m.method}`);
    }
  };
  if (Array.isArray(msg)) {
    const out = (await Promise.all(msg.map(handle))).filter(Boolean);
    return out.length ? Response.json(out) : new Response(null, { status: 202 });
  }
  const out = await handle(msg);
  return out ? Response.json(out) : new Response(null, { status: 202 });
}
