-- Upload queue: sources handed in on the site, waiting for Claude to code them
ALTER TABLE sources ADD COLUMN queue_status TEXT;   -- waiting | coded | NULL
ALTER TABLE sources ADD COLUMN content_type TEXT;

-- Narratives written by Claude (or people) for a case, with footnotes to evidence
CREATE TABLE narratives (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  title TEXT,
  body TEXT NOT NULL,          -- markdown-ish text; footnotes as [^n]
  footnotes TEXT,              -- JSON [{n, quote, source_title, locator}]
  audience TEXT,               -- court | public | internal
  created_by TEXT, via TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
