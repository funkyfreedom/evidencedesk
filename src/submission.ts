// Draft submissions: the document a lawyer files, or works from. One per case and forum.
// A forum asks for facts the testimonies never contain (what was tried inside the country, who agreed
// to the filing), so each forum has a short list of questions. What is left unanswered is shown as an
// open point, never filled in by the AI.
import type { Env } from './db';
import { quoteChecker } from './db';
import { h } from './ui';
import { instrument } from './law';
import { Zip } from './export';

export type Question = { key: string; label: string; help?: string; short?: boolean };
export type Forum = {
  id: string; name: string; doc: string; kind: string; to: string; about: string;
  law: string[];            // instruments from the law library this forum rests on
  rules: string[];          // the admissibility articles, as refs like "achpr:56"
  questions: Question[];
  brief: string;            // what the AI is told about this forum
};

const COMMON: Record<string, Question> = {
  author: { key: 'author', label: 'Who is sending this?', help: 'The person or organisation, with a postal or email address for replies.' },
  consent: { key: 'consent', label: 'Do the victims or their families know about this filing and agree to it?', help: 'If you act without them, say why: for example they cannot be reached, or fear reprisals.' },
  state: { key: 'state', label: 'Which State is it against?', short: true },
  remedies: { key: 'remedies', label: 'What was tried inside the country?', help: 'Complaints to the police, a prosecutor, a court or a national human rights body. Give dates and what happened.' },
  noremedies: { key: 'noremedies', label: 'If nothing was tried, or it is still pending, why?', help: 'For example: no court can hear it, complainants are threatened, the case has been stuck for years.' },
  lastdate: { key: 'lastdate', label: 'When did the last step inside the country end?', help: 'The date of the final decision, or when it became clear that nothing more could be done.', short: true },
  other: { key: 'other', label: 'Has the same matter gone to another international body?', help: 'For example a UN committee, a regional court or commission. Say which, when, and what came of it.' },
  wanted: { key: 'wanted', label: 'What do the victims want?', help: 'An investigation, release, compensation, a public apology, a change in the law, protection.' },
  urgent: { key: 'urgent', label: 'Is anyone in immediate danger?', help: 'If so, who and why. This decides whether to ask for urgent protective measures.' },
};

export const FORUMS: Forum[] = [
  {
    id: 'achpr', name: 'African Commission', kind: 'Communication',
    doc: 'Communication to the African Commission on Human and Peoples\' Rights',
    to: 'The African Commission on Human and Peoples\' Rights, Banjul, The Gambia',
    about: 'A complaint against a State that is party to the African Charter. Anyone can send one: a victim, a relative or an NGO.',
    law: ['achpr', 'maputo'], rules: ['achpr:55', 'achpr:56'],
    questions: [COMMON.author, { key: 'anonymity', label: 'Should the Commission keep the author\'s name from the State?', short: true }, COMMON.state, COMMON.consent, COMMON.remedies, COMMON.noremedies, COMMON.lastdate, COMMON.other, COMMON.wanted, COMMON.urgent],
    brief: `This is a communication to the African Commission on Human and Peoples' Rights under Article 55 of the African Charter. Admissibility is decided under the seven conditions of Article 56: test each one separately, in the Charter's order. Allege violations of the African Charter (and the Maputo Protocol when women's rights are at stake and it is in the library).`,
  },
  {
    id: 'hrc', name: 'UN Human Rights Committee', kind: 'Individual communication',
    doc: 'Individual communication to the United Nations Human Rights Committee',
    to: 'The Human Rights Committee, c/o Petitions and Urgent Actions Section, Office of the United Nations High Commissioner for Human Rights, Geneva',
    about: 'A complaint by or for an individual victim against a State that has accepted the Optional Protocol to the ICCPR.',
    law: ['iccpr', 'iccpr-op1'], rules: ['iccpr-op1:1', 'iccpr-op1:2', 'iccpr-op1:3', 'iccpr-op1:5'],
    questions: [COMMON.author, { key: 'victim', label: 'Who is the victim, and how is the author linked to them?', help: 'Name, nationality, date of birth if known. If the author is not the victim: a signed authorisation, or the reason there is none.' }, COMMON.state, COMMON.remedies, COMMON.noremedies, COMMON.lastdate, COMMON.other, COMMON.wanted, COMMON.urgent],
    brief: `This is an individual communication to the UN Human Rights Committee under the Optional Protocol to the ICCPR. Admissibility follows Articles 1, 2, 3 and 5 of the Optional Protocol: an identified individual victim, a State party to the Protocol, domestic remedies exhausted or unreasonably prolonged, not anonymous, not an abuse, and not being examined under another international procedure. Allege violations of ICCPR articles only.`,
  },
  {
    id: 'brief', name: 'Case brief for a lawyer', kind: 'Case brief',
    doc: 'Case brief',
    to: '',
    about: 'A general brief for the lawyer who will take the case to a domestic court or choose another route. It follows no single court\'s format.',
    law: [], rules: [],
    questions: [{ key: 'purpose', label: 'What is this brief for?', help: 'For example: a criminal complaint to the prosecutor in Goma, a civil claim for damages, a first meeting with a lawyer.' }, { key: 'country', label: 'In which country would it be filed?', short: true }, COMMON.consent, COMMON.remedies, COMMON.wanted, { key: 'deadlines', label: 'Any deadlines you know of?', help: 'A limitation period, a hearing date, a detention review.' }],
    brief: `This is a general case brief for a lawyer, for use in a domestic court or to choose a forum. It follows no court's own format. In place of admissibility conditions, list the procedural points a lawyer must check first (standing, the competent court, limitation periods, immunity, evidence that will be challenged), each with status "unclear" unless the answers settle it. Allege violations under the treaties in the law library, and say that domestic law is not in this workspace and must be added by the lawyer.`,
  },
];
export const forum = (id?: string | null) => FORUMS.find(f => f.id === id);

export const SUBMISSION_TOOL = {
  name: 'save_submission',
  description: 'Save the draft submission for a case.',
  inputSchema: {
    type: 'object', required: ['summary', 'facts', 'admissibility', 'violations', 'remedies', 'footnotes'],
    properties: {
      summary: { type: 'string', description: 'One paragraph: who complains about what, against whom, and which rights are at stake. No footnotes.' },
      facts: { type: 'string', description: 'The statement of facts, in date order. Paragraphs separated by blank lines. Every factual sentence ends with a footnote marker like [^1].' },
      admissibility: { type: 'array', items: { type: 'object', required: ['requirement', 'status', 'reasoning'], properties: {
        requirement: { type: 'string', description: 'The condition, in plain words' },
        provision: { type: 'string', description: 'Instrument and article, e.g. "African Charter, Article 56(5)"' },
        status: { type: 'string', enum: ['met', 'not_met', 'unclear', 'not_answered'] },
        reasoning: { type: 'string', description: 'Why, using only the answers given and the record. For not_answered: what the team must find out.' } } } },
      violations: { type: 'array', items: { type: 'object', required: ['right', 'argument'], properties: {
        right: { type: 'string', description: 'e.g. "Right to life"' },
        instrument_id: { type: 'string', description: 'The library id, e.g. "achpr"' },
        article: { type: 'string', description: 'The article number only' },
        law_quote: { type: 'string', description: 'The exact words of the article that matter, copied word for word from the library' },
        argument: { type: 'string', description: 'How the facts meet this article, with footnote markers [^n] for every fact relied on' } } } },
      remedies: { type: 'array', items: { type: 'string' }, description: 'What the body is asked to do. Only what the answers say the victims want, plus findings of violation.' },
      footnotes: { type: 'array', items: { type: 'object', required: ['n', 'quote'], properties: { n: { type: 'integer' }, quote: { type: 'string', description: 'The exact passage from the evidence in the case files' }, source_title: { type: 'string' }, locator: { type: 'string' } } } },
      open_points: { type: 'array', items: { type: 'string' }, description: 'What a lawyer must check or the team must still find out before filing' },
    },
  },
};

export const SUBMISSION_RULES = `You draft a submission for a human rights documentation team. A lawyer will check and finish it before anything is filed. Your draft must be something that lawyer can trust line by line.

# Facts
- Use only the approved record in the case files. Every factual sentence carries a footnote [^n] whose quote is an exact passage from the evidence in the case files. Do not merge or reword quotes.
- Keep uncertainty visible: "according to one witness", "the source does not say who gave the order". Never state as fact what the record marks as alleged.
- Tell the facts in date order, one event after the other, in plain language. Name victims as the record names them.

# The team's answers
- The team answered questions about things the testimonies do not contain: what was tried inside the country, consent, other procedures, what the victims want. Treat the answers as statements by the team, not as evidence.
- Where a question was left empty, use status "not_answered" and say what must be found out. Never fill a gap with a guess, and never argue that a condition is met when the answer is missing.
- Remedies: ask only for what the answers say the victims want, plus a finding of the violations alleged.

# Law
- Quote only from the law library you are given, word for word, and give the library id and article number. If the law that applies is not in the library, say so in open_points and do not quote it.
- Whether the State is bound depends on ratification, which the library does not record. Put "check that the State has ratified" in open_points.
- Allege a violation only when the record supports each part of the article. If a part is missing, say which in open_points instead.

# Tone
Formal, sober, no adjectives the record does not support. No advocacy language. This is a draft for a lawyer, not advice.`;

const norm = (s: string) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Checks every footnote against the evidence in the record, and every law quote against the library.
export function checkSubmission(input: any, files: any[], f: Forum, lawIds: Set<string>) {
  const quotes: string[] = [];
  for (const cf of files) { for (const a of cf.acts || []) for (const e of a.evidence || []) if (e.quote) quotes.push(norm(e.quote)); for (const e of cf.event?.evidence || []) if (e.quote) quotes.push(norm(e.quote)); }
  const all = quotes.join(' \n ');
  input.footnotes = (Array.isArray(input.footnotes) ? input.footnotes : []).map((x: any) => {
    const q = norm(x?.quote);
    return { n: Number(x?.n) || 0, quote: String(x?.quote || '').slice(0, 1500), source_title: x?.source_title ? String(x.source_title).slice(0, 200) : '', locator: x?.locator ? String(x.locator).slice(0, 80) : '', verified: q.length > 8 && (all.includes(q) || quotes.some(e => e.length > 8 && q.includes(e))) ? 1 : 0 };
  }).filter((x: any) => x.n > 0);
  input.violations = (Array.isArray(input.violations) ? input.violations : []).map((v: any) => {
    const i = v?.instrument_id && lawIds.has(String(v.instrument_id)) ? instrument(String(v.instrument_id)) : undefined;
    const n = String(v?.article ?? '').replace(/^(art(icle)?)\.?\s*/i, '').trim();
    const a = i?.articles.find(x => x.n.toLowerCase() === n.toLowerCase().replace(/\(.*$/, '').trim());
    const lawOk = a && v.law_quote ? quoteChecker(a.text, true)(String(v.law_quote)) : null;
    return { right: String(v?.right || '').slice(0, 200), instrument: i ? i.short : (v?.instrument_id ? String(v.instrument_id) : ''), instrument_id: i?.id || '', article: a ? a.n : n, in_library: !!a, law_quote: a && v.law_quote ? String(v.law_quote).slice(0, 1200) : '', law_verified: lawOk, argument: String(v?.argument || '') };
  });
  input.admissibility = (Array.isArray(input.admissibility) ? input.admissibility : []).map((x: any) => ({ requirement: String(x?.requirement || ''), provision: String(x?.provision || ''), status: ['met', 'not_met', 'unclear', 'not_answered'].includes(x?.status) ? x.status : 'unclear', reasoning: String(x?.reasoning || '') }));
  input.remedies = (Array.isArray(input.remedies) ? input.remedies : []).map(String);
  input.open_points = (Array.isArray(input.open_points) ? input.open_points : []).map(String);
  input.summary = String(input.summary || ''); input.facts = String(input.facts || '');
  return input;
}

// Everything a lawyer must look at before filing, gathered from the answers and the checks.
export function openPoints(f: Forum, answers: Record<string, string>, b: any): string[] {
  const out: string[] = [];
  for (const q of f.questions) if (!String(answers[q.key] || '').trim()) out.push(`Not answered: ${q.label}`);
  const badFn = (b.footnotes || []).filter((x: any) => !x.verified).map((x: any) => x.n);
  if (badFn.length) out.push(`Footnote${badFn.length > 1 ? 's' : ''} ${badFn.join(', ')}: the quoted words were not found in the approved record. Check ${badFn.length > 1 ? 'them' : 'it'} against the sources or remove the sentence.`);
  for (const v of b.violations || []) {
    if (!v.in_library) out.push(`${v.right}: ${v.instrument || 'the instrument'}${v.article ? ', Article ' + v.article : ''} is not in this workspace's law library, so its text could not be quoted or checked.`);
    else if (v.law_quote && v.law_verified === 0) out.push(`${v.right}: the words quoted from ${v.instrument}, Article ${v.article} do not match the library text. Check the quotation.`);
  }
  const used = new Set([...`${b.facts} ${(b.violations || []).map((v: any) => v.argument).join(' ')}`.matchAll(/\[\^(\d+)\]/g)].map(m => Number(m[1])));
  const have = new Set((b.footnotes || []).map((x: any) => x.n));
  const missing = [...used].filter(n => !have.has(n));
  if (missing.length) out.push(`The text refers to footnote${missing.length > 1 ? 's' : ''} ${missing.join(', ')}, which the draft does not contain.`);
  return [...out, ...(b.open_points || [])];
}

const STATUS: Record<string, string> = { met: 'Appears met', not_met: 'Appears not met', unclear: 'Unclear', not_answered: 'Not answered yet' };
const paras = (t: string) => String(t || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
const whoDid = (files: any[]) => files.flatMap((cf: any) => (cf.acts || []).map((a: any) => {
  const by = (roles: string[]) => (a.participants || []).filter((p: any) => roles.includes(p.role)).map((p: any) => p.name).join(', ');
  return { who: by(['perpetrator', 'commander', 'accomplice']) || 'Not identified', what: a.act_label || String(a.act_type || '').replace(/_/g, ' '), whom: by(['victim']) || 'Not identified', when: [a.date_text || a.date_start || cf.event.date_text || cf.event.date_start, a.place_name || cf.event.place_name].filter(Boolean).join(', ') };
}));

// The draft as shown on the page
export function submissionHtml(f: Forum, c: any, answers: Record<string, string>, b: any, files: any[], sources: any[]) {
  const mark = (t: string) => h(t).replace(/\[\^(\d+)\]/g, '<sup><a href="#subfn$1">$1</a></sup>');
  const pts = openPoints(f, answers, b);
  const rows = whoDid(files);
  return `${pts.length ? `<div class="warnbox"><strong>Before this is filed: ${pts.length} open point${pts.length > 1 ? 's' : ''}.</strong><ul>${pts.map(p => `<li>${h(p)}</li>`).join('')}</ul></div>` : ''}
<div class="card subdoc">
<p class="hint" style="text-align:center">DRAFT. To be checked and completed by a lawyer before filing.</p>
<h2 style="margin-top:0;text-align:center">${h(f.doc)}</h2>
${f.to ? `<p><strong>To:</strong> ${h(f.to)}</p>` : ''}
<p><strong>${f.id === 'brief' ? 'Prepared by' : 'Author'}:</strong> ${h(answers.author || '[to be completed]')}${answers.anonymity ? `<br><strong>Anonymity requested:</strong> ${h(answers.anonymity)}` : ''}${answers.victim ? `<br><strong>Victim:</strong> ${h(answers.victim)}` : ''}${f.id !== 'brief' ? `<br><strong>Against:</strong> ${h(answers.state || '[State to be completed]')}` : ''}${answers.purpose ? `<br><strong>Purpose:</strong> ${h(answers.purpose)}` : ''}${answers.country ? `<br><strong>Country:</strong> ${h(answers.country)}` : ''}<br><strong>Case:</strong> ${h(c.title)}</p>
<h3>1. Summary</h3>${paras(b.summary).map(p => `<p>${h(p)}</p>`).join('')}
<h3>2. Statement of facts</h3>${paras(b.facts).map(p => `<p>${mark(p)}</p>`).join('')}
<h3>3. Who did what to whom</h3>
<div style="overflow-x:auto"><table><thead><tr><th>Who</th><th>Did what</th><th>To whom</th><th>When and where</th></tr></thead><tbody>${rows.map(r => `<tr><td>${h(r.who)}</td><td>${h(r.what)}</td><td>${h(r.whom)}</td><td>${h(r.when)}</td></tr>`).join('')}</tbody></table></div>
<h3>4. ${f.id === 'brief' ? 'Points to check first' : 'Admissibility'}</h3>
${(b.admissibility || []).map((a: any) => `<p><strong>${h(a.requirement)}</strong>${a.provision ? ` <span class="hint" style="display:inline">(${h(a.provision)})</span>` : ''} <span class="badge b-${a.status === 'met' ? 'approved' : a.status === 'not_met' ? 'rejected' : 'draft'}">${STATUS[a.status]}</span><br>${h(a.reasoning)}</p>`).join('') || '<p class="hint">None drafted.</p>'}
<h3>5. Violations alleged</h3>
${(b.violations || []).map((v: any) => `<p><strong>${h(v.right)}</strong>${v.instrument ? `: ${h(v.instrument)}${v.article ? ', Article ' + h(v.article) : ''}` : ''}</p>${v.law_quote ? `<blockquote class="quote">“${h(v.law_quote)}”<small>${h(v.instrument)}, Article ${h(v.article)} · ${v.law_verified ? 'matches the law library word for word' : 'NOT found word for word in the law library'}</small></blockquote>` : ''}${paras(v.argument).map(p => `<p>${mark(p)}</p>`).join('')}`).join('') || '<p class="hint">None drafted.</p>'}
<h3>6. ${f.id === 'brief' ? 'What the victims want' : 'Remedies requested'}</h3>
${(b.remedies || []).length ? `<ol>${b.remedies.map((r: string) => `<li>${h(r)}</li>`).join('')}</ol>` : '<p class="hint">Not answered yet.</p>'}
<h3>7. List of evidence</h3>
<ol>${sources.map((s: any) => `<li>${h(s.title)}${s.kind ? ` (${h(String(s.kind).replace(/_/g, ' '))})` : ''}${s.sha256 ? `<br><span class="hint" style="display:inline;overflow-wrap:anywhere">SHA-256 ${h(s.sha256)}</span>` : ''}</li>`).join('')}</ol>
<h3>Sources for the facts</h3>
<ol class="fn">${(b.footnotes || []).map((x: any) => `<li id="subfn${x.n}" value="${x.n}">“${h(x.quote)}” <span class="hint" style="display:inline">${h(x.source_title)}${x.locator ? ', ' + h(x.locator) : ''} · ${x.verified ? 'found in the approved record' : 'NOT found in the approved record'}</span></li>`).join('')}</ol>
</div>`;
}

// The draft as a Word file, with real footnotes
const x = (s: any) => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
export async function submissionDocx(f: Forum, c: any, answers: Record<string, string>, b: any, files: any[], sources: any[], org: string): Promise<Blob> {
  const fn = new Map<number, any>((b.footnotes || []).map((q: any) => [q.n, q]));
  const used: number[] = [];
  const run = (t: string, o: { b?: boolean; i?: boolean } = {}) => t ? `<w:r>${o.b || o.i ? `<w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}</w:rPr>` : ''}<w:t xml:space="preserve">${x(t)}</w:t></w:r>` : '';
  // Text with [^n] markers becomes runs with Word footnote references
  const rich = (t: string) => String(t).split(/(\[\^\d+\])/).map(part => {
    const m = part.match(/^\[\^(\d+)\]$/);
    if (!m) return run(part);
    const n = Number(m[1]);
    if (!fn.has(n)) return run(`[${n}]`);
    if (!used.includes(n)) used.push(n);
    return `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${used.indexOf(n) + 2}"/></w:r>`;
  }).join('');
  const p = (inner: string, style?: string, extra = '') => `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>` : ''}${inner}</w:p>`;
  const H = (t: string) => p(run(t), 'Heading1');
  const center = '<w:jc w:val="center"/>';
  const cell = (t: string, head = false) => `<w:tc><w:tcPr><w:tcW w:w="2340" w:type="dxa"/></w:tcPr>${p(run(t, { b: head }))}</w:tc>`;
  const rows = whoDid(files);
  const pts = openPoints(f, answers, b);
  const body: string[] = [];
  body.push(p(run('DRAFT. To be checked and completed by a lawyer before filing.', { i: true }), undefined, center));
  body.push(p(run(f.doc), 'Title'));
  if (f.to) body.push(p(run('To: ', { b: true }) + run(f.to)));
  body.push(p(run(f.id === 'brief' ? 'Prepared by: ' : 'Author: ', { b: true }) + run(answers.author || '[to be completed]')));
  if (answers.anonymity) body.push(p(run('Anonymity requested: ', { b: true }) + run(answers.anonymity)));
  if (answers.victim) body.push(p(run('Victim: ', { b: true }) + run(answers.victim)));
  if (f.id !== 'brief') body.push(p(run('Against: ', { b: true }) + run(answers.state || '[State to be completed]')));
  if (answers.purpose) body.push(p(run('Purpose: ', { b: true }) + run(answers.purpose)));
  if (answers.country) body.push(p(run('Country: ', { b: true }) + run(answers.country)));
  body.push(p(run('Case: ', { b: true }) + run(c.title)));
  body.push(H('1. Summary'), ...paras(b.summary).map(t => p(run(t))));
  body.push(H('2. Statement of facts'), ...paras(b.facts).map(t => p(rich(t))));
  body.push(H('3. Who did what to whom'));
  body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="9360" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${'<w:gridCol w:w="2340"/>'.repeat(4)}</w:tblGrid><w:tr>${['Who', 'Did what', 'To whom', 'When and where'].map(t => cell(t, true)).join('')}</w:tr>${rows.map(r => `<w:tr>${cell(r.who)}${cell(r.what)}${cell(r.whom)}${cell(r.when)}</w:tr>`).join('')}</w:tbl>`, p(''));
  body.push(H(`4. ${f.id === 'brief' ? 'Points to check first' : 'Admissibility'}`));
  for (const a of b.admissibility || []) body.push(p(run(a.requirement, { b: true }) + run(a.provision ? ` (${a.provision})` : '') + run(`  [${STATUS[a.status]}]`, { i: true })), p(run(a.reasoning)));
  body.push(H('5. Violations alleged'));
  for (const v of b.violations || []) {
    body.push(p(run(v.right, { b: true }) + run(v.instrument ? `: ${v.instrument}${v.article ? ', Article ' + v.article : ''}` : '')));
    if (v.law_quote) body.push(p(run(`“${v.law_quote}”`, { i: true }), 'Quote'));
    body.push(...paras(v.argument).map(t => p(rich(t))));
  }
  body.push(H(`6. ${f.id === 'brief' ? 'What the victims want' : 'Remedies requested'}`));
  (b.remedies || []).forEach((r: string, i: number) => body.push(p(run(`${i + 1}. ${r}`))));
  if (!(b.remedies || []).length) body.push(p(run('[to be completed]')));
  body.push(H('7. List of evidence'));
  sources.forEach((s: any, i: number) => body.push(p(run(`${i + 1}. ${s.title}${s.kind ? ` (${String(s.kind).replace(/_/g, ' ')})` : ''}`) + (s.sha256 ? run(`  SHA-256 ${s.sha256}`, { i: true }) : ''))));
  if (pts.length) { body.push(H('Open points before filing')); pts.forEach(t => body.push(p(run(`• ${t}`)))); }
  body.push(p(run(`Drafted with Evidence Desk (${org}) on ${new Date().toISOString().slice(0, 10)} from the approved record of this case. Every footnote quotes the source; footnotes marked "not found" must be checked by hand.`, { i: true })));

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1273" w:bottom="1417" w:left="1273" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const fnBody = (id: number, inner: string) => `<w:footnote w:id="${id}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>${inner}</w:p></w:footnote>`;
  const notes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes ${NS}><w:footnote w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="1"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${used.map((n, i) => { const q = fn.get(n); return fnBody(i + 2, run(` “${q.quote}” `) + run(`${q.source_title || ''}${q.locator ? ', ' + q.locator : ''}${q.verified ? '' : ' [NOT found in the approved record: check]'}`, { i: true })); }).join('')}</w:footnotes>`;
  const style = (id: string, name: string, rpr: string, ppr = '', type = 'paragraph', based = 'Normal') => `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/>${type === 'paragraph' && id !== 'Normal' ? `<w:basedOn w:val="${based}"/>` : ''}${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}</w:style>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia"/><w:sz w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
${style('Normal', 'Normal', '')}${style('Title', 'Title', '<w:b/><w:sz w:val="32"/>', '<w:spacing w:before="120" w:after="320"/><w:jc w:val="center"/>')}${style('Heading1', 'heading 1', '<w:b/><w:sz w:val="26"/>', '<w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/>')}${style('Quote', 'Quote', '<w:i/>', '<w:ind w:left="567" w:right="567"/>')}${style('FootnoteText', 'footnote text', '<w:sz w:val="18"/>', '<w:spacing w:after="60" w:line="240" w:lineRule="auto"/>')}${style('FootnoteReference', 'footnote reference', '<w:vertAlign w:val="superscript"/>', '', 'character')}<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const zip = new Zip();
  await zip.add('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/></Types>`, false);
  await zip.add('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`, false);
  await zip.add('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/></Relationships>`, false);
  await zip.add('word/document.xml', doc, false);
  await zip.add('word/styles.xml', styles, false);
  await zip.add('word/footnotes.xml', notes, false);
  return new Blob([zip.finish()], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

// Storage
export async function getSubmission(env: Env, caseId: string, forumId: string) {
  const r = await env.DB.prepare('SELECT * FROM submissions WHERE case_id=? AND forum=?').bind(caseId, forumId).first<any>();
  return r ? { ...r, answers: JSON.parse(r.answers || '{}'), body: r.body ? JSON.parse(r.body) : null } : null;
}
export async function listSubmissions(env: Env, caseId: string) {
  return (await env.DB.prepare('SELECT forum, drafted_at, stale FROM submissions WHERE case_id=?').bind(caseId).all<any>()).results;
}
export async function saveAnswers(env: Env, caseId: string, f: Forum, form: FormData, who: string) {
  const answers: Record<string, string> = {};
  for (const q of f.questions) answers[q.key] = String(form.get(q.key) || '').trim().slice(0, 4000);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO submissions (id,case_id,forum,answers,created_by) VALUES (?,?,?,?,?) ON CONFLICT(case_id,forum) DO UPDATE SET answers=excluded.answers`).bind(`sub_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`, caseId, f.id, JSON.stringify(answers), who),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'submission_answers', 'case', caseId, f.id),
  ]);
  return answers;
}
export async function saveDraft(env: Env, caseId: string, forumId: string, body: any, via: string) {
  await env.DB.batch([
    env.DB.prepare(`UPDATE submissions SET body=?, via=?, stale=0, drafted_at=datetime('now') WHERE case_id=? AND forum=?`).bind(JSON.stringify(body), via, caseId, forumId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind('submission-drafter', via, 'submission_draft', 'case', caseId, forumId),
  ]);
}
