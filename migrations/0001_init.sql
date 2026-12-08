-- Evidence Desk: act-centred human rights documentation

CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'report',          -- report | written_testimony | oral_testimony | document | media
  author_org TEXT,
  published TEXT,
  url TEXT,
  file_key TEXT,
  text TEXT,                                      -- full text, used to show passages
  notes TEXT,                                     -- e.g. "HRW interviewed 22 people remotely"
  created_by TEXT, created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE batches (
  id TEXT PRIMARY KEY,
  source_id TEXT REFERENCES sources(id),
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'draft',           -- draft | approved | rejected
  created_by TEXT, via TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  reviewed_by TEXT, reviewed_at TEXT,
  flags TEXT                                      -- JSON array of uncertainty notes from the coder
);

CREATE TABLE places (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES places(id),
  kind TEXT,                                      -- country | province | city | neighbourhood | site
  batch_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT,
  date_start TEXT, date_end TEXT,
  date_precision TEXT DEFAULT 'unknown',          -- day | month | year | approx | unknown
  date_text TEXT,                                 -- the date as the source words it
  place_id TEXT REFERENCES places(id),
  batch_id TEXT REFERENCES batches(id),
  status TEXT NOT NULL DEFAULT 'draft',
  visibility TEXT NOT NULL DEFAULT 'team',        -- team | partners | public
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE actors (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'person',            -- person | group | institution | armed_group | state_force | unknown
  name TEXT NOT NULL,
  pseudonym TEXT,                                 -- shown publicly when sensitive = 1
  description TEXT,
  count_min INTEGER, count_max INTEGER,           -- for unnamed groups: "at least 21 civilians"
  identified_count INTEGER,
  sensitive INTEGER NOT NULL DEFAULT 0,
  batch_id TEXT REFERENCES batches(id),
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE acts (
  id TEXT PRIMARY KEY,
  event_id TEXT REFERENCES events(id),
  act_type TEXT NOT NULL,                         -- code from vocab
  description TEXT,
  date_start TEXT, date_end TEXT,
  date_precision TEXT DEFAULT 'unknown',
  date_text TEXT,
  place_id TEXT REFERENCES places(id),
  victim_count_min INTEGER, victim_count_max INTEGER,
  confidence TEXT NOT NULL DEFAULT 'alleged',     -- confirmed | credible | alleged
  batch_id TEXT REFERENCES batches(id),
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE participations (
  id TEXT PRIMARY KEY,
  act_id TEXT NOT NULL REFERENCES acts(id),
  actor_id TEXT NOT NULL REFERENCES actors(id),
  role TEXT NOT NULL,                             -- victim | perpetrator | commander | witness | source | intervening
  role_detail TEXT,
  confidence TEXT NOT NULL DEFAULT 'alleged',
  batch_id TEXT REFERENCES batches(id)
);

CREATE TABLE evidence (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  target_type TEXT NOT NULL,                      -- event | act | participation | actor
  target_id TEXT NOT NULL,
  quote TEXT NOT NULL,
  locator TEXT,                                   -- page, paragraph or timestamp
  evidence_kind TEXT,                             -- eyewitness | victim | relative | medical | video | photo | document | secondary
  batch_id TEXT REFERENCES batches(id)
);

CREATE TABLE responses (
  id TEXT PRIMARY KEY,
  event_id TEXT REFERENCES events(id),
  actor_id TEXT REFERENCES actors(id),
  action TEXT NOT NULL,
  date_text TEXT,
  result TEXT,
  batch_id TEXT REFERENCES batches(id)
);

CREATE TABLE vocab (
  kind TEXT NOT NULL,                             -- act_type | role
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  parent TEXT,
  PRIMARY KEY (kind, code)
);

CREATE TABLE case_reviews (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  readiness TEXT NOT NULL,                        -- strong | partial | weak
  forum TEXT,                                     -- e.g. national court, ICC, UN special procedure
  summary TEXT,
  missing TEXT,                                   -- JSON [{fact, why, priority}]
  follow_up TEXT,                                 -- JSON [{to, question}]
  guidance TEXT,                                  -- JSON [string] for activists next time
  created_by TEXT, via TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT DEFAULT (datetime('now')),
  who TEXT, via TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT
);

CREATE VIRTUAL TABLE search_index USING fts5(entity UNINDEXED, id UNINDEXED, title, body);

CREATE INDEX idx_acts_event ON acts(event_id);
CREATE INDEX idx_part_act ON participations(act_id);
CREATE INDEX idx_part_actor ON participations(actor_id);
CREATE INDEX idx_ev_target ON evidence(target_type, target_id);

INSERT INTO vocab (kind, code, label, parent) VALUES
 ('act_type','killing','Killing',NULL),
 ('act_type','summary_execution','Summary execution','killing'),
 ('act_type','killing_indiscriminate','Indiscriminate attack causing death','killing'),
 ('act_type','enforced_disappearance','Enforced disappearance',NULL),
 ('act_type','arbitrary_detention','Arbitrary arrest or detention',NULL),
 ('act_type','incommunicado_detention','Incommunicado detention','arbitrary_detention'),
 ('act_type','mass_arrest','Mass arrest or round-up','arbitrary_detention'),
 ('act_type','torture','Torture or ill-treatment',NULL),
 ('act_type','beating','Beating','torture'),
 ('act_type','sexual_violence','Sexual violence',NULL),
 ('act_type','rape','Rape','sexual_violence'),
 ('act_type','forced_recruitment','Forced recruitment',NULL),
 ('act_type','child_recruitment','Recruitment of children','forced_recruitment'),
 ('act_type','forced_displacement','Forced displacement or transfer',NULL),
 ('act_type','looting','Looting or destruction of property',NULL),
 ('act_type','attack_on_civilians','Attack on civilians or civilian objects',NULL),
 ('act_type','threat','Threats or intimidation',NULL),
 ('act_type','attack_on_journalists','Attack on journalists or activists',NULL),
 ('act_type','denial_of_medical_care','Denial of medical care',NULL),
 ('act_type','mass_grave','Mass grave or concealment of bodies',NULL),
 ('act_type','other','Other',NULL),
 ('role','victim','Victim',NULL),
 ('role','perpetrator','Perpetrator',NULL),
 ('role','commander','Commander or person who ordered',NULL),
 ('role','witness','Witness',NULL),
 ('role','source','Source of information',NULL),
 ('role','intervening','Intervening party',NULL);
