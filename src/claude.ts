import * as D from './db';
import type { Env } from './db';
import { TOOLS } from './mcp';
import { CODING_RULES } from './prompts/coding_rules';
import { REVIEW_RULES } from './prompts/review_rules';
import { LEGAL_RULES } from './prompts/legal_rules';

// Calls the Claude API with one tool and asks for the answer through it, so it is always structured.
// (Newer models refuse a forced tool_choice, so the instruction goes in the system prompt.)
// The key lives in a Cloudflare secret (ANTHROPIC_API_KEY); the model is a variable.
export interface ClaudeEnv extends Env { ANTHROPIC_API_KEY?: string; CODER_MODEL?: string; JOBS?: Queue<any> }

const tool = (name: string) => { const t = TOOLS.find(t => t.name === name)!; return { name: t.name, description: t.description, input_schema: t.inputSchema }; };

async function callClaude(env: ClaudeEnv, system: string, content: any[], toolName: string, maxTokens = 32000) {
  if (!env.ANTHROPIC_API_KEY) throw new Error('No Claude API key set. Add ANTHROPIC_API_KEY as a Cloudflare secret.');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: env.CODER_MODEL || 'claude-opus-5-5',
      max_tokens: maxTokens,
      system: `${system}\n\nAnswer only by calling the ${toolName} tool, once, with the complete result. Do not reply in plain text.`,
      tools: [tool(toolName)],
      tool_choice: { type: 'auto' },
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) { const msg = `Claude API ${res.status}: ${(await res.text()).slice(0, 300)}`; throw (res.status >= 400 && res.status < 500 && res.status !== 429) ? new PermanentError(msg) : new Error(msg); }
  const data: any = await res.json();
  const use = data.content.find((c: any) => c.type === 'tool_use');
  if (!use) throw new PermanentError('Claude answered without the structured result. Try again, or hand in a shorter source.');
  return { input: use.input, usage: data.usage };
}

export const MAX_PDF_MB = 24;

// An error that retrying won't fix (bad file, rejected request): the queue drops it at once.
export class PermanentError extends Error {}

const b64 = (buf: Uint8Array) => { let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(bin); };

// Reads the text of a .docx: it is a zip, and the text sits in word/document.xml.
export async function docxText(zip: Uint8Array): Promise<string> {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This Word file looks damaged (not a valid .docx).');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  for (let n = 0; n < count; n++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const fname = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (fname !== 'word/document.xml') continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = zip.subarray(start, start + csize);
    const xml = method === 0 ? new TextDecoder().decode(data)
      : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    return xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n\n')
      .replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n').trim();
  }
  throw new Error('No document text found in this Word file.');
}

const htmlToText = (html: string) => html
  .replace(/<(script|style|nav|footer|header|form)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/(p|div|h\d|li|br|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"')
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();

// 1. Auto-code a queued source into a draft batch
export async function codeSource(env: ClaudeEnv, sourceId: string) {
  const s = await env.DB.prepare('SELECT * FROM sources WHERE id=?').bind(sourceId).first<any>();
  if (!s) throw new PermanentError('Source not found (it may have been deleted).');
  if (s.queue_status === 'stopped' || s.queue_status === 'coded') return null;
  await env.DB.prepare("UPDATE sources SET queue_status='coding', queue_started=datetime('now') WHERE id=?").bind(sourceId).run();
  const content: any[] = [];
  let text = s.text || '';
  const ct = String(s.content_type || '');
  const name = String(s.file_key || '').toLowerCase();
  try {
    if (s.file_key && !text) {
      const head = await env.FILES.head(s.file_key);
      if (!head) throw new Error('The uploaded file is missing from storage.');
      const mb = head.size / 1048576;
      if (ct === 'application/pdf' || name.endsWith('.pdf')) {
        // The Claude API takes requests up to 32 MB, and base64 adds a third. Big files would also
        // run the worker out of memory, so stop here with a clear message instead.
        if (mb > MAX_PDF_MB) throw new Error(`This PDF is ${mb.toFixed(0)} MB. Claude can read PDFs up to about ${MAX_PDF_MB} MB. Split it, or save only the pages you need (Print, then Save as PDF), and hand that in.`);
        const buf = new Uint8Array(await (await env.FILES.get(s.file_key))!.arrayBuffer());
        content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64(buf) } });
      } else if (name.endsWith('.docx') || ct.includes('wordprocessingml')) {
        if (mb > 20) throw new Error(`This Word file is ${mb.toFixed(0)} MB, too big to read here. Save it as a smaller PDF or paste the text.`);
        text = await docxText(new Uint8Array(await (await env.FILES.get(s.file_key))!.arrayBuffer()));
        if (!text.trim()) throw new Error('No text found in this Word file.');
        await env.DB.prepare('UPDATE sources SET text=? WHERE id=?').bind(text, sourceId).run();
      } else if (name.endsWith('.txt') || name.endsWith('.md') || ct.startsWith('text/')) {
        text = await (await env.FILES.get(s.file_key))!.text();
        await env.DB.prepare('UPDATE sources SET text=? WHERE id=?').bind(text, sourceId).run();
      } else if (/\.(jpe?g|png|webp|gif)$/.test(name) || ct.startsWith('image/')) {
        if (mb > 5) throw new Error(`This image is ${mb.toFixed(1)} MB. Claude takes images up to 5 MB.`);
        const media = ct.startsWith('image/') ? ct : name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : name.endsWith('.gif') ? 'image/gif' : 'image/jpeg';
        content.push({ type: 'image', source: { type: 'base64', media_type: media, data: b64(new Uint8Array(await (await env.FILES.get(s.file_key))!.arrayBuffer())) } });
      } else {
        throw new Error('Claude can read PDF, Word (.docx), text and image files. For an old .doc, audio or video, hand in a PDF or a transcript instead.');
      }
    } else if (!text && s.url) {
      const r = await fetch(s.url, { headers: { 'user-agent': 'EvidenceDesk/0.1' } });
      text = htmlToText(await r.text());
      await env.DB.prepare('UPDATE sources SET text=? WHERE id=?').bind(text, sourceId).run();
    }
  } catch (e: any) {
    await env.DB.prepare("UPDATE sources SET queue_status='failed', notes=coalesce(notes,'') || ? WHERE id=?").bind(`\nCoding failed: ${e.message}`, sourceId).run();
    throw new PermanentError(e.message);
  }
  if (text) content.push({ type: 'text', text: `SOURCE TEXT:\n\n${text}` });
  let caseNote = '';
  if (s.case_id) {
    const c = await env.DB.prepare('SELECT title FROM cases WHERE id=?').bind(s.case_id).first<any>();
    const evs = (await env.DB.prepare(`SELECT e.id, e.title, e.date_text, p.name AS place, substr(e.summary,1,300) AS summary FROM events e
      JOIN case_events ce ON ce.event_id=e.id LEFT JOIN places p ON p.id=e.place_id WHERE ce.case_id=? ORDER BY e.date_start LIMIT 80`).bind(s.case_id).all<any>()).results;
    if (c && evs.length) {
      const acts = (await env.DB.prepare(`SELECT a.id, a.event_id, a.act_type, a.date_text, substr(a.description,1,200) AS description,
        (SELECT group_concat(ac.name || ' (' || p.role || ')', '; ') FROM participations p JOIN actors ac ON ac.id=p.actor_id WHERE p.act_id=a.id) AS who
        FROM acts a WHERE a.event_id IN (SELECT event_id FROM case_events WHERE case_id=?) LIMIT 300`).bind(s.case_id).all<any>()).results;
      caseNote = `\n\nTHIS SOURCE WAS HANDED IN FOR THE CASE "${c.title}". Events already recorded in it, with their acts:\n${JSON.stringify(evs.map((e: any) => ({ ...e, acts: acts.filter((a: any) => a.event_id === e.id).map(({ event_id, ...a }: any) => a) })))}\n\nWhen this source describes one of these events, add an event entry with existing_id set to its id (give it a ref, so acts can point to it) instead of creating a new event. When it describes an act already recorded (same kind of act, same victims, same time and place), set existing_id on the act: then add only new participants and the evidence from this source, and leave other fields as they are. Create new events and acts only for what is new. Flag any place where this source contradicts what is recorded.`;
    }
  }
  const vocab = await D.getVocab(env);
  const known = (await env.DB.prepare("SELECT id, kind, name FROM actors WHERE status != 'rejected' ORDER BY name LIMIT 500").all()).results;
  content.push({ type: 'text', text: `Source title: ${s.title}\nType: ${s.kind}\nFrom: ${s.author_org || 'unknown'}\nLink: ${s.url || 'none'}\n\nVOCABULARY (use only these act types and roles):\n${JSON.stringify(vocab)}\n\nKNOWN ACTORS (use existing_id when clearly the same):\n${JSON.stringify(known)}${caseNote}\n\nCode this source now with one ingest_batch call. Set source.existing_id to "${sourceId}". Do not include source.text.` });
  try {
    const { input, usage } = await callClaude(env, CODING_RULES, content, 'ingest_batch', 64000);
    const now = await env.DB.prepare('SELECT queue_status FROM sources WHERE id=?').bind(sourceId).first<any>();
    if (!now || now.queue_status === 'stopped') return null; // stopped or deleted while Claude was working
    input.source = { ...(input.source || {}), title: s.title, existing_id: sourceId };
    if (text) input.source.text = undefined;
    const out = await D.ingestBatch(env, input, 'auto-coder', `claude-api:${env.CODER_MODEL || 'claude-opus-5-5'}`);
    await env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind('auto-coder', 'claude-api', 'usage', 'batch', out.batch_id, JSON.stringify(usage)).run();
    return out;
  } catch (e: any) {
    await env.DB.prepare("UPDATE sources SET queue_status='failed', notes=coalesce(notes,'') || ? WHERE id=?").bind(`\nCoding failed: ${e.message}`, sourceId).run();
    throw e;
  }
}

// 2. Legal review of a case
export async function reviewCase(env: ClaudeEnv, eventId: string, forum?: string) {
  const cf = await D.getCaseFile(env, eventId);
  if (!cf) throw new Error('Case not found');
  const { input } = await callClaude(env, REVIEW_RULES, [{ type: 'text', text: `CASE FILE:\n${JSON.stringify(cf)}\n\nForum to assess: ${forum || 'the most likely one; say which'}.\nSave the review with save_case_review, event_id "${eventId}".` }], 'save_case_review', 8000);
  input.event_id = eventId;
  return D.saveCaseReview(env, input, 'case-checker', 'claude-api');
}

// 3. Court narrative with footnotes
export async function writeNarrative(env: ClaudeEnv, eventId: string) {
  const cf = await D.getCaseFile(env, eventId);
  if (!cf) throw new Error('Case not found');
  const { input } = await callClaude(env, REVIEW_RULES, [{ type: 'text', text: `CASE FILE:\n${JSON.stringify(cf)}\n\nWrite the court narrative for this case following the "Court narrative" rules, and save it with save_narrative, event_id "${eventId}", audience "court".` }], 'save_narrative', 8000);
  input.event_id = eventId;
  return D.saveNarrative(env, input, 'narrative-writer', 'claude-api');
}

// 4. Legal analysis: qualification, responsibility, forums, precedents, gaps
export async function analyseCase(env: ClaudeEnv, eventId: string, forum?: string) {
  const cf = await D.getCaseFile(env, eventId);
  if (!cf) throw new Error('Case not found');
  const precedents = await D.precedentDigest(env);
  const { input } = await callClaude(env, LEGAL_RULES, [{ type: 'text', text: `CASE FILE:\n${JSON.stringify(cf)}\n\nDECISIONS IN THE DATABASE (the only precedents you may cite):\n${JSON.stringify(precedents)}\n\n${forum ? `The user is most interested in: ${forum}.\n` : ''}Save the analysis with save_legal_analysis, event_id "${eventId}".` }], 'save_legal_analysis', 16000);
  input.event_id = eventId;
  return D.saveLegalAnalysis(env, input, 'legal-analyst', 'claude-api');
}
