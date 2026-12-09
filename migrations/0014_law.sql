-- The law library ships with the software. These tables only hold which instruments a workspace uses,
-- and which ones apply to a given case.
CREATE TABLE IF NOT EXISTS law_selection (instrument_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL, set_by TEXT, set_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS case_law (case_id TEXT NOT NULL, instrument_id TEXT NOT NULL, PRIMARY KEY (case_id, instrument_id));
