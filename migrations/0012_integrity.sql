-- Integrity: a fingerprint of every source at hand-in, and whether each quote was found word for word in the source.
-- evidence.verified: 1 found word for word, 0 not found, NULL could not be checked
ALTER TABLE sources ADD COLUMN sha256 TEXT;
ALTER TABLE sources ADD COLUMN bytes INTEGER;
ALTER TABLE evidence ADD COLUMN verified INTEGER;
-- Consent and chain of custody: what the person agreed to, and how the material reached the organisation
ALTER TABLE sources ADD COLUMN consent TEXT;
ALTER TABLE sources ADD COLUMN provenance TEXT;
