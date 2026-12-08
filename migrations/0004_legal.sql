-- Legal sources: decisions of courts and treaty bodies, with findings per provision
CREATE TABLE decisions (
  id TEXT PRIMARY KEY,
  source_id TEXT REFERENCES sources(id),
  body TEXT NOT NULL,              -- e.g. African Commission on Human and Peoples' Rights
  reference TEXT,                  -- e.g. Communication 227/99
  title TEXT NOT NULL,
  complainant TEXT,
  respondent TEXT,                 -- respondent state(s)
  decision_date TEXT,
  stage TEXT,                      -- admissibility | merits | provisional_measures | other
  outcome TEXT,                    -- violation_found | no_violation | inadmissible | struck_out | mixed
  summary TEXT,
  remedies TEXT,                   -- JSON [string]
  batch_id TEXT REFERENCES batches(id),
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE decision_findings (
  id TEXT PRIMARY KEY,
  decision_id TEXT NOT NULL REFERENCES decisions(id),
  instrument TEXT NOT NULL,        -- e.g. African Charter
  provision TEXT NOT NULL,         -- e.g. Article 4
  topic TEXT,                      -- e.g. right to life
  finding TEXT NOT NULL,           -- violated | not_violated | not_examined | applied
  reasoning_quote TEXT,
  locator TEXT,
  batch_id TEXT
);

-- Legal analysis of a case: qualification, responsibility, forums, precedents, gaps
CREATE TABLE legal_analyses (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  analysis TEXT NOT NULL,          -- JSON, see save_legal_analysis
  created_by TEXT, via TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX idx_findings_decision ON decision_findings(decision_id);
CREATE INDEX idx_findings_provision ON decision_findings(instrument, provision);
