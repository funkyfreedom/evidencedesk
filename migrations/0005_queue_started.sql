-- When a coding job started, so a job that crashed can be shown as failed instead of spinning forever
ALTER TABLE sources ADD COLUMN queue_started TEXT;
