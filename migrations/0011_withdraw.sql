-- Items dropped from a draft or withdrawn after approval stay in the history with who, when and why.
-- Status values: draft | approved | rejected (whole batch) | dropped (one item, at review) | withdrawn (after approval)
ALTER TABLE events ADD COLUMN status_note TEXT;
ALTER TABLE events ADD COLUMN status_by TEXT;
ALTER TABLE events ADD COLUMN status_at TEXT;
ALTER TABLE acts ADD COLUMN status_note TEXT;
ALTER TABLE acts ADD COLUMN status_by TEXT;
ALTER TABLE acts ADD COLUMN status_at TEXT;
-- A reviewer's note for the AI when a source is read again
ALTER TABLE sources ADD COLUMN recode_note TEXT;
