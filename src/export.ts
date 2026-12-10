// Case export: one ZIP a lawyer can open on any computer. It holds the approved record, the original
// sources with their fingerprints, the activity log for this case, and a list of SHA-256 fingerprints
// of every file in the ZIP, so the recipient can check that nothing changed on the way.
import type { Env } from './db';
import * as D from './db';
import { h } from './ui';

const enc = new TextEncoder();
const MAX_FILE = 30 * 1048576;   // one original
const MAX_TOTAL = 60 * 1048576;  // all originals together: the worker has limited memory

// The platform's own gzip gives both the compressed bytes and the CRC-32 a ZIP needs.
async function deflate(data: Uint8Array) {
  const gz = new Uint8Array(await new Response(new Blob([data as any]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  const dv = new DataView(gz.buffer, gz.byteOffset, gz.byteLength);
  let off = 10; const flg = gz[3];
  if (flg & 4) off += 2 + dv.getUint16(off, true);
  if (flg & 8) { while (gz[off++] !== 0); }
  if (flg & 16) { while (gz[off++] !== 0); }
  if (flg & 2) off += 2;
  return { comp: gz.subarray(off, gz.length - 8), crc: dv.getUint32(gz.length - 8, true) };
}

export class Zip {
  parts: Uint8Array[] = []; central: Uint8Array[] = []; offset = 0; hashes: string[] = [];
  private stamp() { const d = new Date(); return { t: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1), d: ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate() }; }
  async add(name: string, content: Uint8Array | string, listHash = true) {
    const data = typeof content === 'string' ? enc.encode(content) : content;
    if (listHash) this.hashes.push(`${await D.sha256hex(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer)}  ${name}`);
    const { comp, crc } = await deflate(data);
    const nm = enc.encode(name), { t, d } = this.stamp();
    const head = (sig: number, extra: number) => { const b = new Uint8Array(extra + nm.length); const v = new DataView(b.buffer); v.setUint32(0, sig, true); return { b, v }; };
    const L = head(0x04034b50, 30);
    L.v.setUint16(4, 20, true); L.v.setUint16(6, 0x0800, true); L.v.setUint16(8, 8, true); L.v.setUint16(10, t, true); L.v.setUint16(12, d, true);
    L.v.setUint32(14, crc, true); L.v.setUint32(18, comp.length, true); L.v.setUint32(22, data.length, true); L.v.setUint16(26, nm.length, true); L.b.set(nm, 30);
    const C = head(0x02014b50, 46);
    C.v.setUint16(4, 20, true); C.v.setUint16(6, 20, true); C.v.setUint16(8, 0x0800, true); C.v.setUint16(10, 8, true); C.v.setUint16(12, t, true); C.v.setUint16(14, d, true);
    C.v.setUint32(16, crc, true); C.v.setUint32(20, comp.length, true); C.v.setUint32(24, data.length, true); C.v.setUint16(28, nm.length, true); C.v.setUint32(42, this.offset, true); C.b.set(nm, 46);
    this.parts.push(L.b, comp); this.central.push(C.b); this.offset += L.b.length + comp.length;
  }
  finish(): Blob {
    const size = this.central.reduce((n, c) => n + c.length, 0);
    const E = new Uint8Array(22), v = new DataView(E.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, this.central.length, true); v.setUint16(10, this.central.length, true); v.setUint32(12, size, true); v.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...this.central, E] as any[], { type: 'application/zip' });
  }
}

const csv = (rows: any[][]) => rows.map(r => r.map(c => { const s = String(c ?? ''); const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; }).join(',')).join('\r\n') + '\r\n';
const slug = (s: string) => String(s || 'file').replace(/[^\w.\- ]/g, '_').slice(0, 80);
const VER: Record<string, string> = { '1': 'matches the source word for word', '0': 'NOT found word for word in the source', 'null': 'not checked automatically' };

export async function exportCase(env: Env, caseId: string, who: string, org: string, version: string): Promise<Response | null> {
  const c = await D.getCase(env, caseId);
  if (!c) return null;
  const files = await D.caseFiles(env, caseId, 500);
  const narrative = await D.latestCaseNarrative(env, caseId);
  const legal = await D.latestCaseLegalAnalysis(env, caseId);
  const ids = c.sources.map((s: any) => s.id);
  const sources: any[] = [];
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    sources.push(...(await env.DB.prepare(`SELECT id, title, kind, author_org, url, published, file_key, content_type, text, sha256, bytes, consent, provenance, notes, created_by, created_at FROM sources WHERE id IN (${part.map(() => '?').join(',')}) ORDER BY created_at`).bind(...part).all<any>()).results);
  }
  const zip = new Zip();
  const now = new Date().toISOString();

  // 1. Originals
  let total = 0; const manifest: any[][] = [['source_id', 'title', 'type', 'from', 'handed_in_by', 'handed_in_at_utc', 'sha256_at_hand_in', 'sha256_now', 'unchanged', 'bytes', 'consent', 'how_it_reached_us', 'link', 'file_in_this_zip']];
  for (const s of sources) {
    let inZip = '', shaNow = '';
    if (s.file_key) {
      const head = await env.FILES.head(s.file_key);
      if (head && head.size <= MAX_FILE && total + head.size <= MAX_TOTAL) {
        const buf = new Uint8Array(await (await env.FILES.get(s.file_key))!.arrayBuffer());
        total += buf.length; shaNow = await D.sha256hex(buf.buffer as ArrayBuffer);
        inZip = `sources/${s.id}_${slug(String(s.file_key).split('/').pop() || 'file')}`;
        await zip.add(inZip, buf);
      } else inZip = head ? 'not included (too large for one export): download it from the case page' : 'missing from storage';
    } else if (s.text) {
      shaNow = await D.sha256hex(String(s.text));
      inZip = `sources/${s.id}_${slug(s.title)}.txt`;
      await zip.add(inZip, String(s.text));
    }
    manifest.push([s.id, s.title, s.kind, s.author_org, s.created_by, s.created_at, s.sha256, shaNow, s.sha256 && shaNow ? (s.sha256 === shaNow ? 'yes' : 'NO') : '', s.bytes, D.CONSENT[s.consent] || 'not recorded', s.provenance, s.url, inZip]);
  }
  await zip.add('sources.csv', csv(manifest));

  // 2. The record
  const record = { exported_at_utc: now, exported_by: who, workspace: org, software: `Evidence Desk ${version}`, note: 'Approved records only. Drafts, rejected, dropped and withdrawn items are not part of the record and are not in this file. People recorded under a pseudonym appear under it.',
    case: c.case, events: files, people: c.people, narrative, legal_analysis: legal };
  await zip.add('record.json', JSON.stringify(record, null, 2));

  const esc = h;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.case.title)}</title>
<style>body{font:16px/1.55 Georgia,serif;max-width:820px;margin:32px auto;padding:0 18px;color:#14202b}h1,h2,h3{font-family:system-ui,sans-serif;line-height:1.25}h2{margin-top:34px;border-top:1px solid #ccd;padding-top:18px}blockquote{margin:8px 0;padding:6px 14px;border-left:3px solid #9ab;background:#f5f7f9}small,.m{color:#556;font:13px system-ui,sans-serif}.bad{color:#a12}</style></head><body>
<h1>${esc(c.case.title)}</h1><p class="m">Exported from ${esc(org)} on ${esc(now)} (UTC) by ${esc(who)} · Evidence Desk ${esc(version)} · approved records only</p>
${c.case.description ? `<p>${esc(c.case.description)}</p>` : ''}
${files.map((f: any) => `<h2>${esc(f.event.title)}</h2><p class="m">${esc(f.event.date_text || '')}${f.event.place_name ? ' · ' + esc(f.event.place_name) : ''}</p>${f.event.summary ? `<p>${esc(f.event.summary)}</p>` : ''}
${f.acts.map((a: any) => `<h3>${esc(a.act_label || a.act_type)} <small>(${esc(a.confidence || '')})</small></h3>${a.description ? `<p>${esc(a.description)}</p>` : ''}
<p class="m">${(a.participants || []).map((p: any) => `${esc(p.name)} (${esc(p.role)})`).join('; ')}</p>
${(a.evidence || []).map((e: any) => `<blockquote>“${esc(e.quote)}”<br><small>${esc(e.source_title)}${e.locator ? ', ' + esc(e.locator) : ''} · source ${esc(e.source_id)} · ${e.verified === 0 ? '<span class="bad">' : '<span>'}${VER[String(e.verified)]}</span></small></blockquote>`).join('')}`).join('')}
${f.checks?.length ? `<p class="m">Gaps flagged by the automatic checks: ${f.checks.map((k: any) => esc(k.check)).join('; ')}</p>` : ''}`).join('')}
${narrative ? `<h2>Narrative (AI draft)</h2><p class="m">Written ${esc(narrative.created_at)} by ${esc(narrative.via || narrative.created_by)}${narrative.stale ? ' · OUT OF DATE: the record changed after it was written' : ''}</p><div>${esc(narrative.body).replace(/\n/g, '<br>')}</div>` : ''}
<h2>Sources</h2><ol>${sources.map((s: any) => `<li>${esc(s.title)} <small>· ${esc(s.id)} · handed in by ${esc(s.created_by || '')} on ${esc(s.created_at || '')} UTC · SHA-256 ${esc(s.sha256 || 'not recorded')} · consent: ${esc(D.CONSENT[s.consent] || 'not recorded')}</small></li>`).join('')}</ol>
<p class="m">This file is a working record prepared with AI assistance and reviewed by a person. It is not legal advice.</p></body></html>`;
  await zip.add('record.html', html);

  // 3. Activity log for this case: its sources, their drafts, its events and acts
  const batchIds: string[] = [];
  for (let i = 0; i < ids.length; i += 80) batchIds.push(...(await env.DB.prepare(`SELECT id FROM batches WHERE source_id IN (${ids.slice(i, i + 80).map(() => '?').join(',')})`).bind(...ids.slice(i, i + 80)).all<any>()).results.map((r: any) => r.id));
  const eventIds = files.map((f: any) => f.event.id);
  const actIds = files.flatMap((f: any) => f.acts.map((a: any) => a.id));
  const all = [caseId, ...ids, ...batchIds, ...eventIds, ...actIds, ...c.people.map((p: any) => p.id)];
  const log: any[] = [];
  for (let i = 0; i < all.length; i += 80) log.push(...(await env.DB.prepare(`SELECT id, at, who, via, action, entity, entity_id, detail FROM audit WHERE action<>'usage' AND entity_id IN (${all.slice(i, i + 80).map(() => '?').join(',')})`).bind(...all.slice(i, i + 80)).all<any>()).results);
  log.sort((a, b) => a.id - b.id);
  await zip.add('activity-log.csv', csv([['time_utc', 'who', 'via', 'action', 'what', 'id', 'detail'], ...log.map(l => [l.at, l.who, l.via, l.action, l.entity, l.entity_id, l.detail])]));

  // 4. How to read and check it
  await zip.add('README.txt', `${c.case.title}
Exported from ${org} on ${now} (UTC) by ${who}, with Evidence Desk ${version}.

WHAT IS IN THIS FOLDER
record.html        The case in readable form: events, acts, who did what to whom, and the exact quotes behind each fact. Open it in any browser.
record.json        The same record as data, with the narrative and legal analysis drafts, for other software.
sources.csv        Every source behind this case: who handed it in and when, its SHA-256 fingerprint at hand-in and now, consent, and how it reached the organisation.
sources/           The original files and texts, exactly as they were handed in.
activity-log.csv   Who handed in, approved, dropped, withdrew, merged or deleted what, and when.
SHA256SUMS.txt     The fingerprint of every file in this folder.

WHAT IS NOT IN IT
Drafts that nobody approved, and items that were rejected, dropped or withdrawn. They are not part of the record.
People recorded under a pseudonym appear under the pseudonym. Their names may still appear inside the original sources.

HOW TO CHECK THAT NOTHING CHANGED
On Mac or Linux, open a terminal in this folder and run:   shasum -a 256 -c SHA256SUMS.txt
On Windows (PowerShell):   Get-FileHash sources\\* -Algorithm SHA256
Every line should say OK, and each source's fingerprint should equal the one in sources.csv.
Keep a copy of this ZIP somewhere it can't be changed, and note its own fingerprint.

LIMITS
The fingerprints show that a file did not change after it was handed in. They say nothing about whether the file was genuine before that.
The log and the fingerprints are kept by the same system as the records. A person with full access to that system could alter them.
Quotes marked "not checked automatically" come from scans or images: check them against the original page.
The narrative and legal analysis are drafts written by an AI model for a lawyer to review. They are not legal advice.
`);
  await zip.add('SHA256SUMS.txt', zip.hashes.join('\n') + '\n', false);

  await env.DB.prepare('INSERT INTO audit (who,via,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)').bind(who, 'web', 'export', 'case', caseId, `${files.length} events, ${sources.length} sources`).run();
  const blob = zip.finish();
  return new Response(blob, { headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${slug(c.case.title).replace(/ /g, '-')}-evidence-desk.zip"`, 'cache-control': 'no-store' } });
}
