-- Cases group events: one investigation, dossier or project can hold many events, and an event can sit in several cases
CREATE TABLE cases (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  created_by TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE case_events (
  case_id TEXT NOT NULL REFERENCES cases(id),
  event_id TEXT NOT NULL REFERENCES events(id),
  PRIMARY KEY (case_id, event_id)
);
-- The case a source was handed in for: its events join that case, and Claude links it to the case's existing events
ALTER TABLE sources ADD COLUMN case_id TEXT;
