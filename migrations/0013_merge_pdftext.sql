-- Text read out of a PDF is kept in file storage, so its quotes can be checked word for word.
ALTER TABLE sources ADD COLUMN text_key TEXT;
-- Merging duplicate people and groups: the duplicate is kept as history and points to the entry it was merged into.
ALTER TABLE actors ADD COLUMN merged_into TEXT;
ALTER TABLE actors ADD COLUMN aliases TEXT;
ALTER TABLE participations ADD COLUMN merged_from TEXT;
ALTER TABLE responses ADD COLUMN merged_from TEXT;
