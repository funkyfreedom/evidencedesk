// Cutting a long source into parts that are read at the same time, in a way that can be put back together.
// The rules: nothing is lost and nothing is repeated (the parts, joined end to end, are the source, character
// for character); a cut falls between paragraphs where it can, else at a line end, else after a sentence.
//
// Up to 6 parts (the setting AI_PARTS, 6 unless set): a source over 40,000 characters, in parts of about 25,000.
// More than 6: a source over 24,000 characters, in parts of about 16,000, and each part is also shown the lines
// just before and after it, for context only, so a name or an incident that crosses a cut is still understood.
export const maxParts = (env: { AI_PARTS?: string }) => { const n = Math.floor(Number(env.AI_PARTS)); return Number.isFinite(n) && n >= 2 ? Math.min(16, n) : 6; };
const partSize = (most: number) => most > 6 ? 16000 : 25000;
export const splitMin = (most: number) => most > 6 ? 24000 : 40000;
export function splitText(text: string, most = 6): string[] {
  const PART = partSize(most);
  if (text.length <= splitMin(most)) return [text];
  const n = Math.max(2, Math.min(most, Math.ceil(text.length / PART)));
  const size = text.length / n, win = Math.round(size * 0.15);
  const parts: string[] = []; let from = 0;
  for (let i = 1; i < n; i++) {
    const target = Math.round(size * i);
    let cut = -1;
    // Cut between paragraphs when one ends near the mark; else at a line end; else after a sentence.
    for (const sep of ['\n\n', '\n', '. ']) {
      const near = [text.lastIndexOf(sep, target), text.indexOf(sep, target)].filter(x => x > from && Math.abs(x - target) <= win).sort((x, y) => Math.abs(x - target) - Math.abs(y - target))[0];
      if (near !== undefined) { cut = near + sep.length; break; }
    }
    if (cut < 0) cut = target;
    parts.push(text.slice(from, cut)); from = cut;
  }
  parts.push(text.slice(from));
  return parts.filter(p => p.trim());
}

// What a part is told about its neighbours: the end of the part before and the start of the part after.
export function contextFor(parts: string[], i: number, before = 1500, after = 800) {
  const prev = i > 0 ? parts[i - 1].slice(-before) : '', next = i < parts.length - 1 ? parts[i + 1].slice(0, after) : '';
  return `${prev ? `\nThe text just before your part ends like this (for context only, to know who and what is meant: never quote it or code from it, the part before codes it):\n"${prev}"` : ''}${next ? `\nThe text just after your part starts like this (for context only: never quote it or code from it, the next part codes it):\n"${next}"` : ''}${prev || next ? '\nIf an incident starts before your part or continues after it, code only what your part says about it, and flag that it crosses into the neighbouring part.' : ''}`;
}
