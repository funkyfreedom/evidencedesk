-- AI proposals for grouping events into cases, waiting for a person to accept them
CREATE TABLE case_suggestions (
  id TEXT PRIMARY KEY,
  scope TEXT,                      -- unsorted | all
  payload TEXT NOT NULL,           -- JSON {groups:[{case_id?, title, description, event_ids, reason}]}
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | applied | dismissed
  created_by TEXT, via TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
