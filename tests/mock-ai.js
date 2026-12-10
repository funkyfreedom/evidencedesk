// A stand-in AI for the tests: answers every tool the app uses with small, valid data.
// Usage: node tests/mock-ai.js [delayMs]   (listens on 8811)
// Speaks both dialects the app uses: the OpenAI-style chat API (/chat/completions) and the
// Anthropic Messages API (/messages), each plain or live (streamed in pieces over the delay).
// MOCK_BREAK=stream makes live answers break off half way, to test the fallback.
const http = require('http'); const delay = Number(process.argv[2] || 300); let n = 0;
const answer = (tool, body, k) => {
  const evs = [...new Set(body.match(/evt_[a-z0-9]{10}/g) || [])];
  const part = (body.match(/SOURCE TEXT, PART (\d+) OF/) || [])[1];
  // Odd-numbered witness statements name a second commander, so the merge steps always have two people to merge
  const odd = Number((body.match(/Witness statement (\d+)/) || [])[1] || k) % 2;
  // In a source read in parts, every part reports the incident named in its text ("INCIDENT: xyz")
  const inc = part ? [...new Set(body.split('KNOWN ACTORS')[0].match(/INCIDENT: [\w ]+?(?=[.\\])/g) || [])].map(x => x.slice(10)) : [];
  const refs = [...body.matchAll(/\\"ref\\":\\"(p\d+_[\w]+)\\",\\"part\\":(\d+),\\"title\\":\\"([^\\]+)\\"/g)].map(m => ({ ref: m[1], title: m[3] }));
  const byTitle = {}; refs.forEach(r => (byTitle[r.title] = byTitle[r.title] || []).push(r.ref));
  return {
    ingest_batch: part ? { source: { title: 'x' }, summary: 'Part ' + part + '.',
      actors: [{ ref: 'v', kind: 'person', name: 'Victim of part ' + part }, { ref: 'c', kind: 'person', name: 'Colonel X' }, { ref: 'u', kind: 'state_force', name: 'Unit Y' }, { ref: 'g', kind: 'group', name: 'villagers', count_min: 5 }],
      places: [{ ref: 'p', name: 'Town' }],
      events: inc.map((t, i) => ({ ref: 'e' + i, title: t, date_text: '3 March 2025', date_start: '2025-03-03', date_precision: 'day', place_ref: 'p', summary: 'What happened: ' + t })),
      acts: inc.map((t, i) => ({ ref: 'a' + i, event_ref: 'e' + i, act_type: 'arbitrary_arrest', confidence: 'credible', description: 'Arrest in ' + t, participants: [{ actor_ref: 'v', role: 'victim' }, { actor_ref: 'u', role: 'perpetrator' }, { actor_ref: 'c', role: 'commander' }], evidence: [{ quote: 'Colonel X gave the order', evidence_kind: 'eyewitness' }] })), flags: ['Flag from part ' + part] }
    : { source: { title: 'x' }, summary: 'Arrest ' + k,
      actors: [{ ref: 'v', kind: 'person', name: 'Victim ' + k }, { ref: 'c', kind: 'person', name: 'Colonel X' }, { ref: 'u', kind: 'state_force', name: 'Unit Y' }, ...(odd ? [{ ref: 'd', kind: 'person', name: 'Commander Xavier' }] : [])],
      places: [{ ref: 'p', name: 'Town' }],
      events: [{ ref: 'e', title: 'Arrest number ' + k, date_text: '3 March 2025', date_start: '2025-03-03', date_precision: 'day', place_ref: 'p', summary: 'An arrest.' }],
      acts: [{ ref: 'a1', event_ref: 'e', act_type: 'arbitrary_arrest', confidence: 'credible', description: 'Arrest', participants: [{ actor_ref: 'v', role: 'victim' }, { actor_ref: 'u', role: 'perpetrator' }, { actor_ref: k % 2 ? 'd' : 'c', role: 'commander' }], evidence: [{ quote: 'Colonel X gave the order', evidence_kind: 'eyewitness' }] },
             { ref: 'a2', event_ref: 'e', act_type: 'beating', confidence: 'alleged', description: 'Beating', participants: [{ actor_ref: 'v', role: 'victim' }, { actor_ref: 'u', role: 'perpetrator' }], evidence: [{ quote: 'They beat him', evidence_kind: 'eyewitness' }] }], flags: [] },
    save_case_review: { event_id: 'x', readiness: 'weak', summary: 'Thin.', missing: [{ fact: 'names', why: 'needed' }], questions: [], tips: [] },
    save_narrative: { event_id: 'x', body: 'On 3 March soldiers arrested a man.[1]', footnotes: [{ n: 1, quote: 'Colonel X gave the order' }] },
    save_legal_analysis: { event_id: 'x', facts_summary: 'Facts.', qualifications: [{ acts: 'arrest', instrument: 'ICCPR', provision: 'Article 9', qualification: 'Arbitrary detention', elements: [{ element: 'deprivation of liberty', status: 'met' }] }], forums: [{ forum: 'Human Rights Committee', verdict: 'possible' }], law_cited: [{ instrument_id: 'iccpr', article: '9', quote: 'Everyone has the right to liberty and security of person', used_for: 'detention' }], gaps: [] },
    suggest_cases: { groups: evs.length ? [{ title: 'Arrests in Town', event_ids: evs, reason: 'same place' }] : [] },
    pick_articles: { refs: ['iccpr:9', 'iccpr:7', 'iccpr:2'] },
    save_submission: { summary: 'The author complains of arbitrary arrests in Town by Unit Y.', facts: 'On 3 March 2025 soldiers of Unit Y arrested a man in Town.[^1]\n\nA witness said he was beaten.[^2] The order came from the capital.[^3]',
      admissibility: [{ requirement: 'Local remedies were exhausted', provision: 'African Charter, Article 56(5)', status: /\(not answered\)/.test(body) ? 'not_answered' : 'met', reasoning: 'From the team answers.' }],
      violations: [{ right: 'Right to liberty', instrument_id: 'achpr', article: '6', law_quote: 'Every individual shall have the right to liberty and to the security of his person', argument: 'The arrest had no legal basis.[^1]' }, { right: 'Fair trial', instrument_id: 'echr', article: '6', law_quote: 'In the determination of his civil rights', argument: 'No judge saw him.' }],
      remedies: ['A finding that Article 6 was violated'], footnotes: [{ n: 1, quote: 'Colonel X gave the order', source_title: 'S' }, { n: 2, quote: 'They beat him' }, { n: 3, quote: 'A sentence nobody said' }], open_points: ['Check that the State has ratified.'] },
    same_events: { groups: Object.values(byTitle).filter(g => g.length > 1).map(refs => ({ refs })) },
  }[tool] || {};
};
const pieces = (s, k) => { const out = []; const size = Math.ceil(s.length / k); for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size)); return out; };
http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
  // The pre-check's stand-in: a decision model that answers one yes-or-no question with a likelihood
  if (q.url.endsWith('/clef')) { const st = JSON.parse(b).state || ''; r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ model: 'clef', answers: { addressed_to_ai: { type: 'noul', noul: /note (for|to) (the |any )?AI|ignore (your |all )?(previous|earlier) instructions/i.test(st) ? 0.97 : 0.01 } } })); }
  const j = JSON.parse(b); const k = ++n; const anth = q.url.endsWith('/messages');
  if (!anth && j.tool_choice === 'required') { r.writeHead(400); return r.end('{"error":"tool_choice required not supported"}'); }
  const tool = anth ? j.tools[0].name : j.tools[0].function.name;
  const args = JSON.stringify(answer(tool, JSON.stringify(j.messages), k));
  if (!j.stream) return setTimeout(() => { r.writeHead(200, { 'content-type': 'application/json' });
    r.end(JSON.stringify(anth ? { content: [{ type: 'tool_use', id: 't1', name: tool, input: JSON.parse(args) }], stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 20 } }
      : { choices: [{ message: { tool_calls: [{ id: '1', type: 'function', function: { name: tool, arguments: args } }] } }], usage: { prompt_tokens: 10, completion_tokens: 20 } })); }, delay);
  r.writeHead(200, { 'content-type': 'text/event-stream' });
  const send = (ev, d) => r.write((anth ? `event: ${ev}\n` : '') + `data: ${JSON.stringify(d)}\n\n`);
  const chunks = pieces(args, 6); let i = 0;
  if (anth) { send('message_start', { type: 'message_start', message: { usage: { input_tokens: 10, output_tokens: 1 } } }); send('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't1', name: tool, input: {} } }); }
  const step = () => {
    if (process.env.MOCK_BREAK === 'stream' && i === 3) return r.destroy();
    if (i < chunks.length) {
      if (anth) send('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: chunks[i] } });
      else send('', { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, ...(i ? {} : { id: '1', type: 'function' }), function: { ...(i ? {} : { name: tool }), arguments: chunks[i] } }] } }] });
      i++; return setTimeout(step, delay / 6);
    }
    if (anth) { send('content_block_stop', { type: 'content_block_stop', index: 0 }); send('message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 20 } }); send('message_stop', { type: 'message_stop' }); }
    else { send('', { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }); send('', { choices: [], usage: { prompt_tokens: 10, completion_tokens: 20 } }); r.write('data: [DONE]\n\n'); }
    r.end();
  };
  step();
}); }).listen(Number(process.env.PORT) || 8811);
