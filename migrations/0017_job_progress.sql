-- What a background job is doing right now, in words, for the status bar ("3 of 5 parts finished").
ALTER TABLE jobs ADD COLUMN progress TEXT;
