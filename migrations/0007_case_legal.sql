-- Legal analysis of a whole case (all its events read together), next to the per-event analyses
CREATE TABLE case_legal_analyses (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id),
  analysis TEXT NOT NULL,
  created_by TEXT, via TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
