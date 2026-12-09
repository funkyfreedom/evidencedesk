-- AI write-ups made before a source they rest on was deleted are marked out of date
ALTER TABLE narratives ADD COLUMN stale INTEGER DEFAULT 0;
ALTER TABLE legal_analyses ADD COLUMN stale INTEGER DEFAULT 0;
ALTER TABLE case_reviews ADD COLUMN stale INTEGER DEFAULT 0;
ALTER TABLE case_narratives ADD COLUMN stale INTEGER DEFAULT 0;
ALTER TABLE case_legal_analyses ADD COLUMN stale INTEGER DEFAULT 0;
