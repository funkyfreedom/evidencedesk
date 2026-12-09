-- Background work (AI coding, analyses, quote checks), so every page can show what is running and what failed.
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, target TEXT, status TEXT NOT NULL DEFAULT 'queued', error TEXT,
  created_by TEXT, created_at TEXT DEFAULT (datetime('now')), started_at TEXT, finished_at TEXT
);
