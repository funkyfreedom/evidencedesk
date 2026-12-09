// A stand-in AI for the consistency test: answers every tool the app uses with small, valid data.
// Usage: node tests/mock-ai.js [delayMs]   (listens on 8811, speaks the OpenAI-style chat API)
const http = require('http'); const delay = Number(process.argv[2] || 300); let n = 0;
http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
  const j = JSON.parse(b);
  if (j.tool_choice === 'required') { r.writeHead(400); return r.end('{"error":"tool_choice required not supported"}'); }
  const tool = j.tools[0].function.name, body = JSON.stringify(j.messages); const k = ++n;
  const evs = [...new Set(body.match(/evt_[a-z0-9]{10}/g) || [])];
  const args = {
    ingest_batch: { source: { title: 'x' }, summary: 'Arrest ' + k,
      actors: [{ ref: 'v', kind: 'person', name: 'Victim ' + k }, { ref: 'c', kind: 'person', name: 'Colonel X' }, { ref: 'u', kind: 'state_force', name: 'Unit Y' }, ...(k % 2 ? [{ ref: 'd', kind: 'person', name: 'Commander Xavier' }] : [])],
      places: [{ ref: 'p', name: 'Town' }],
      events: [{ ref: 'e', title: 'Arrest number ' + k, date_text: '3 March 2025', date_start: '2025-03-03', date_precision: 'day', place_ref: 'p', summary: 'An arrest.' }],
      acts: [{ ref: 'a1', event_ref: 'e', act_type: 'arbitrary_arrest', confidence: 'credible', description: 'Arrest', participants: [{ actor_ref: 'v', role: 'victim' }, { actor_ref: 'u', role: 'perpetrator' }, { actor_ref: k % 2 ? 'd' : 'c', role: 'commander' }], evidence: [{ quote: 'Colonel X gave the order', evidence_kind: 'eyewitness' }] },
             { ref: 'a2', event_ref: 'e', act_type: 'beating', confidence: 'alleged', description: 'Beating', participants: [{ actor_ref: 'v', role: 'victim' }, { actor_ref: 'u', role: 'perpetrator' }], evidence: [{ quote: 'They beat him', evidence_kind: 'eyewitness' }] }], flags: [] },
    save_case_review: { event_id: 'x', readiness: 'weak', summary: 'Thin.', missing: [{ fact: 'names', why: 'needed' }], questions: [], tips: [] },
    save_narrative: { event_id: 'x', body: 'On 3 March soldiers arrested a man.[1]', footnotes: [{ n: 1, quote: 'Colonel X gave the order' }] },
    save_legal_analysis: { event_id: 'x', facts_summary: 'Facts.', qualifications: [{ acts: 'arrest', instrument: 'ICCPR', provision: 'Article 9', qualification: 'Arbitrary detention', elements: [{ element: 'deprivation of liberty', status: 'met' }] }], forums: [{ forum: 'Human Rights Committee', verdict: 'possible' }], law_cited: [{ instrument_id: 'iccpr', article: '9', quote: 'Everyone has the right to liberty and security of person', used_for: 'detention' }], gaps: [] },
    suggest_cases: { groups: evs.length ? [{ title: 'Arrests in Town', event_ids: evs, reason: 'same place' }] : [] },
    pick_articles: { refs: ['iccpr:9', 'iccpr:7', 'iccpr:2'] },
  }[tool] || {};
  setTimeout(() => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ choices: [{ message: { tool_calls: [{ id: '1', type: 'function', function: { name: tool, arguments: JSON.stringify(args) } }] } }], usage: { prompt_tokens: 10, completion_tokens: 20 } })); }, delay);
}); }).listen(8811);
