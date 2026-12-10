// The law library: treaty texts that ship with the software, split into articles.
// law/pack.json is built by scripts/build-law.py from the official pages saved in law/raw/.
// Nothing here is fetched at run time, and no text is typed by hand.
import type { Env } from './db';
import { quoteChecker } from './db';
import PACK from '../law/pack.json';

export interface Article { n: string; heading: string; part: string; text: string }
export interface Instrument { id: string; title: string; short: string; family: string; year: number; publisher: string; source_url: string; retrieved: string; default_on: boolean; sha256: string; unit: string; note: string; articles: Article[] }
export const LAW: Instrument[] = (PACK as any).instruments;
export const LAW_BUILT: string = (PACK as any).built;
export const instrument = (id: string) => LAW.find(i => i.id === id);

// Which instruments this workspace uses. No row yet: the instrument's own default.
export async function selection(env: Env): Promise<Set<string>> {
  const rows = (await env.DB.prepare('SELECT instrument_id, enabled FROM law_selection').all<any>()).results;
  const set = new Map(rows.map(r => [r.instrument_id, !!r.enabled]));
  return new Set(LAW.filter(i => set.has(i.id) ? set.get(i.id) : i.default_on).map(i => i.id));
}
export async function setSelection(env: Env, ids: string[], who: string) {
  const on = new Set(ids);
  await env.DB.batch([
    ...LAW.map(i => env.DB.prepare("INSERT INTO law_selection (instrument_id, enabled, set_by) VALUES (?,?,?) ON CONFLICT(instrument_id) DO UPDATE SET enabled=excluded.enabled, set_by=excluded.set_by, set_at=datetime('now')").bind(i.id, on.has(i.id) ? 1 : 0, who)),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'law_selection', 'law', 'workspace', LAW.filter(i => on.has(i.id)).map(i => i.short).join(', ') || 'none'),
  ]);
}
// A case can use its own list. No list for the case: the workspace's list.
export async function caseSelection(env: Env, caseId: string): Promise<{ ids: Set<string>; own: boolean }> {
  const rows = (await env.DB.prepare('SELECT instrument_id FROM case_law WHERE case_id=?').bind(caseId).all<any>()).results;
  const own = rows.map(r => r.instrument_id).filter(id => instrument(id));
  return own.length ? { ids: new Set(own), own: true } : { ids: await selection(env), own: false };
}
export async function setCaseSelection(env: Env, caseId: string, ids: string[], who: string) {
  const keep = ids.filter(id => instrument(id));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM case_law WHERE case_id=?').bind(caseId),
    ...keep.map(id => env.DB.prepare('INSERT OR IGNORE INTO case_law (case_id, instrument_id) VALUES (?,?)').bind(caseId, id)),
    env.DB.prepare('UPDATE case_legal_analyses SET stale=1 WHERE case_id=?').bind(caseId),
    env.DB.prepare('UPDATE submissions SET stale=1 WHERE case_id=?').bind(caseId),
    env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'law_selection', 'case', caseId, keep.map(id => instrument(id)!.short).join(', ') || 'workspace default'),
  ]);
}
// For one event: the law of every case it sits in, or the workspace's list.
export async function eventSelection(env: Env, eventId: string): Promise<Set<string>> {
  const cases = (await env.DB.prepare('SELECT case_id FROM case_events WHERE event_id=?').bind(eventId).all<any>()).results;
  const out = new Set<string>(); let any = false;
  for (const c of cases) { const s = await caseSelection(env, c.case_id); if (s.own) { any = true; s.ids.forEach(i => out.add(i)); } }
  return any ? out : selection(env);
}

const ref = (i: Instrument, a: Article) => `${i.id}:${a.n}`;
const first = (t: string, n = 90) => t.replace(/\s+/g, ' ').slice(0, n);
// A table of contents the AI can choose from when the selected law is too long to send whole
export function contents(ids: Set<string>) {
  return LAW.filter(i => ids.has(i.id)).map(i => `## ${i.id} = ${i.title} (${i.year})\n` + i.articles.map(a => `${ref(i, a)} | ${a.heading || first(a.text)}`).join('\n')).join('\n\n');
}
export function totalChars(ids: Set<string>) { return LAW.filter(i => ids.has(i.id)).reduce((n, i) => n + i.articles.reduce((m, a) => m + a.text.length, 0), 0); }
// The articles as sent to the AI: all of the selected instruments, or only the picked refs
export function lawText(ids: Set<string>, picked?: Set<string>) {
  return LAW.filter(i => ids.has(i.id)).map(i => {
    const arts = i.articles.filter(a => !picked || picked.has(ref(i, a)));
    return arts.length ? `### ${i.title} (${i.year}) [instrument_id: ${i.id}]\n` + arts.map(a => `${i.unit} ${a.n}${a.heading ? ' (' + a.heading + ')' : ''}:\n${a.text}`).join('\n\n') : '';
  }).filter(Boolean).join('\n\n');
}
// When the AI can't be asked which articles it needs: score articles by the words of the facts
export function keywordPick(ids: Set<string>, facts: string, max = 40): Set<string> {
  const words = [...new Set(facts.toLowerCase().match(/[a-z]{5,}/g) || [])];
  const scored: [string, number][] = [];
  for (const i of LAW) if (ids.has(i.id)) for (const a of i.articles) { const t = (a.heading + ' ' + a.text).toLowerCase(); let s = 0; for (const w of words) if (t.includes(w)) s++; scored.push([ref(i, a), s / Math.sqrt(200 + t.length)]); }
  return new Set(scored.sort((x, y) => y[1] - x[1]).slice(0, max).map(x => x[0]));
}

// The analysis may rely only on articles that are in the library and switched on. Each quoted passage is
// compared with the article's text. Anything else is removed, and the removal is noted on the page.
export function checkLawCited(input: any, ids: Set<string>) {
  const list = Array.isArray(input.law_cited) ? input.law_cited : [];
  const kept: any[] = []; let removed = 0;
  for (const c of list) {
    const i = c && ids.has(String(c.instrument_id)) ? instrument(String(c.instrument_id)) : undefined;
    const n = String(c?.article ?? '').replace(/^(art(icle)?|principle|rule)\.?\s*/i, '').trim();
    const a = i?.articles.find(x => x.n.toLowerCase() === n.toLowerCase());
    if (!i || !a) { removed++; continue; }
    const v = c.quote ? quoteChecker(a.text, true)(String(c.quote)) : null;
    kept.push({ instrument_id: i.id, instrument: i.short, unit: i.unit, article: a.n, heading: a.heading, quote: c.quote ? String(c.quote).slice(0, 1200) : '', used_for: c.used_for ? String(c.used_for).slice(0, 400) : '', verified: v });
  }
  input.law_cited = kept;
  if (removed) input.removed_law = removed;
  input.law_library = LAW.filter(i => ids.has(i.id)).map(i => i.short);
}

export const LAW_RULES = `

# The law library

You are given the text of treaty articles from the workspace's law library. These are the only treaty texts you may quote.
- Base each qualification on an article from the library when one applies, and name the instrument and article exactly as given.
- For every article you rely on, add an entry to law_cited: instrument_id, article (the number only), quote (the exact words of the article that matter, copied word for word, at most three sentences) and used_for (which qualification or test it supports).
- Never quote an article from memory. If the law that applies is not in the library, still name it in the qualification, add "(not in this workspace's law library)" after the instrument, and do not add it to law_cited.
- Whether a State is bound by a treaty depends on ratification, which the library does not record. Say "check ratification" in gaps when it matters.`;
