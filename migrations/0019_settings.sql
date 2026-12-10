-- Workspace choices that are made inside the app (the first one: which AI is in use).
-- Keys and addresses never go here: they stay with the host, as secrets.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
