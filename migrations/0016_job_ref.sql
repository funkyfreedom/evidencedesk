-- Which record a background job works on, so two sources of the same case are never coded at the same moment.
ALTER TABLE jobs ADD COLUMN ref TEXT;
