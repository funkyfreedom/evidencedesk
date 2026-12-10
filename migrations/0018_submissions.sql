-- Draft submissions: one per case and forum. The team's answers to the forum's questions, and the draft the AI wrote from them.
CREATE TABLE submissions (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL, forum TEXT NOT NULL,
  answers TEXT, body TEXT, stale INTEGER DEFAULT 0,
  created_by TEXT, via TEXT, created_at TEXT DEFAULT (datetime('now')), drafted_at TEXT,
  UNIQUE (case_id, forum)
);
