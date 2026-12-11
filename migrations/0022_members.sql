-- The people invited into this workspace. With invite-only on (the setting 'invite_only'), only the people
-- listed here and the administrators named in ADMIN_EMAILS get in. Removing someone ends their access only:
-- what they handed in, approved or wrote stays, and the activity log keeps their name.
CREATE TABLE IF NOT EXISTS members (
  email TEXT PRIMARY KEY,           -- lower case
  name TEXT,
  role TEXT NOT NULL DEFAULT 'member',   -- member | admin
  status TEXT NOT NULL DEFAULT 'active', -- active | suspended
  note TEXT,
  until TEXT,                       -- optional last day of access, YYYY-MM-DD
  invited_by TEXT,
  invited_at TEXT DEFAULT (datetime('now')),
  last_seen TEXT
);
