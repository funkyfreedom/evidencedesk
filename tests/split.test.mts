// Run with: node tests/split.test.mts
// Checks that cutting a long source into parts loses nothing and repeats nothing, for both part sizes.
import { splitText, splitMin, contextFor } from '../src/split.ts';
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const WORDS = 'soldiers entered the market on Tuesday and a witness said that Colonel Bahati gave the order near Kasika before nightfall'.split(' ');
function doc(chars: number, style: number) {
  let t = '';
  while (t.length < chars) {
    let s = ''; const n = 6 + Math.floor(rnd() * 30);
    for (let i = 0; i < n; i++) s += WORDS[Math.floor(rnd() * WORDS.length)] + ' ';
    t += s.trim() + (style === 2 ? ' ' : '. ') + (style === 0 && rnd() < 0.2 ? '\n\n' : style === 1 && rnd() < 0.3 ? '\n' : '');
  }
  return t;
}
let checks = 0;
const ok = (c: boolean, msg: string) => { checks++; if (!c) { console.error('FAILED: ' + msg); process.exit(1); } };
for (const most of [6, 12, 16]) for (const style of [0, 1, 2]) for (const chars of [5000, 23000, 24500, 41000, 90000, 200000, 600000]) {
  const text = doc(chars, style), parts = splitText(text, most);
  ok(parts.join('') === text, `parts joined differ from the source (most ${most}, style ${style}, ${chars})`);
  ok(parts.length <= most, `more than ${most} parts`);
  ok(text.length > splitMin(most) || parts.length === 1, 'a short source was cut');
  ok(parts.every(p => p.length > 0), 'an empty part');
  if (parts.length > 1 && style !== 2) ok(parts.slice(0, -1).every(p => /(\n|\. )$/.test(p)), `a cut fell inside a sentence (most ${most}, style ${style}, ${chars})`);
  if (parts.length > 2) { const c = contextFor(parts, 1); ok(c.includes(parts[0].slice(-200)) && c.includes(parts[2].slice(0, 200)), 'a part was not shown its neighbours'); }
}
console.log(`split: ${checks} checks passed`);
