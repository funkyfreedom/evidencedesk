-- The result of the pre-check on a source: a quick look, before the source goes to the AI,
-- for text that tries to give orders to an AI. JSON: status, likelihood, model, time, and who released it.
ALTER TABLE sources ADD COLUMN precheck TEXT;
