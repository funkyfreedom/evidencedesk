CREATE TABLE api_keys (
  key_hash TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'submit',   -- submit | read | write
  created_at TEXT DEFAULT (datetime('now')),
  revoked INTEGER NOT NULL DEFAULT 0
);
