-- Which AI may read a source: 'secure' (sensitive material) or 'powerful' (public or training material).
-- Chosen at hand-in, secure unless the person says otherwise. Empty for sources handed in before this
-- choice existed: those follow the workspace's old setting, which was the secure AI unless switched.
ALTER TABLE sources ADD COLUMN ai_mode TEXT;
