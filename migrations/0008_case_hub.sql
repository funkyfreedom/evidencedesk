-- Case details and a narrative for a whole case
ALTER TABLE cases ADD COLUMN country TEXT;
ALTER TABLE cases ADD COLUMN period TEXT;
CREATE TABLE case_narratives (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id),
  title TEXT,
  body TEXT NOT NULL,
  footnotes TEXT,
  created_by TEXT, via TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
