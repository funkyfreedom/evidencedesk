import * as D from './db';
import type { Env } from './db';
import { TOOLS } from './mcp';
import { CODING_RULES } from './prompts/coding_rules';
import { REVIEW_RULES } from './prompts/review_rules';
import { LEGAL_RULES } from './prompts/legal_rules';

// Calls the Claude API with a forced tool, so the answer is always structured.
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
      system,
      tools: [tool(toolName)],
      tool_choice: { type: 'tool', name: toolName },
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data: any = await res.json();
  const use = data.content.find((c: any) => c.type === 'tool_use');
  if (!use) throw new Error('Claude returned no structured result');
  return { input: use.input, usage: data.usage };
}

const htmlToText = (html: string) => html
  .replace(/<(script|style|nav|footer|header|form)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/(p|div|h\d|li|br|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"')
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();

// 1. Auto-code a queued source into a draft batch
export async function codeSource(env: ClaudeEnv, sourceId: string) {
  const s = await env.DB.prepare('SELECT * FROM sources WHERE id=?').bind(sourceId).first<any>();
  if (!s) throw new Error('Source not found');
  await env.DB.prepare("UPDATE sources SET queue_status='coding' WHERE id=?").bind(sourceId).run();
  const content: any[] = [];
  let text = s.text || '';
  if (s.file_key && s.content_type === 'application/pdf') {
    const obj = await env.FILES.get(s.file_key);
    const buf = new Uint8Array(await obj!.arrayBuffer());
    let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: btoa(bin) } });
  } else if (!text && s.url) {
    const r = await fetch(s.url, { headers: { 'user-agent': 'EvidenceDesk/0.1' } });
    text = htmlToText(await r.text());
    await env.DB.prepare('UPDATE sources SET text=? WHERE id=?').bind(text, sourceId).run();
  }
  if (text) content.push({ type: 'text', text: `SOURCE TEXT:\n\n${text}` });
  const vocab = await D.getVocab(env);
  const known = (await env.DB.prepare("SELECT id, kind, name FROM actors WHERE status != 'rejected' ORDER BY name LIMIT 500").all()).results;
  content.push({ type: 'text', text: `Source title: ${s.title}\nType: ${s.kind}\nFrom: ${s.author_org || 'unknown'}\nLink: ${s.url || 'none'}\n\nVOCABULARY (use only these act types and roles):\n${JSON.stringify(vocab)}\n\nKNOWN ACTORS (use existing_id when clearly the same):\n${JSON.stringify(known)}\n\nCode this source now with one ingest_batch call. Set source.existing_id to "${sourceId}". Do not include source.text.` });
  try {
    const { input, usage } = await callClaude(env, CODING_RULES, content, 'ingest_batch', 64000);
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
