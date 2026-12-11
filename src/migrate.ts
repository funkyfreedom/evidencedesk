// Self-applying database migrations.
// Every SQL file in /migrations is bundled with the code. On the first request after
// a deploy, any migration not yet recorded in _schema is applied in one atomic batch.
// This is what lets an installation update itself without anyone running commands.
import type { Database } from './platform';
import m0001 from '../migrations/0001_init.sql';
import m0002 from '../migrations/0002_queue_narratives.sql';
import m0003 from '../migrations/0003_api_keys.sql';
import m0004 from '../migrations/0004_legal.sql';
import m0005 from '../migrations/0005_queue_started.sql';
import m0006 from '../migrations/0006_cases.sql';
import m0007 from '../migrations/0007_case_legal.sql';
import m0008 from '../migrations/0008_case_hub.sql';
import m0009 from '../migrations/0009_case_suggestions.sql';
import m0010 from '../migrations/0010_stale.sql';
import m0011 from '../migrations/0011_withdraw.sql';
import m0012 from '../migrations/0012_integrity.sql';
import m0013 from '../migrations/0013_merge_pdftext.sql';
import m0014 from '../migrations/0014_law.sql';
import m0015 from '../migrations/0015_jobs.sql';
import m0016 from '../migrations/0016_job_ref.sql';
import m0017 from '../migrations/0017_job_progress.sql';
import m0018 from '../migrations/0018_submissions.sql';
import m0019 from '../migrations/0019_settings.sql';
import m0020 from '../migrations/0020_precheck.sql';
import m0021 from '../migrations/0021_source_ai.sql';
import m0022 from '../migrations/0022_members.sql';

const MIGRATIONS: [string, string][] = [
  ['0001_init', m0001],
  ['0002_queue_narratives', m0002],
  ['0003_api_keys', m0003],
  ['0004_legal', m0004],
  ['0005_queue_started', m0005],
  ['0006_cases', m0006],
  ['0007_case_legal', m0007],
  ['0008_case_hub', m0008],
  ['0009_case_suggestions', m0009],
  ['0010_stale', m0010],
  ['0011_withdraw', m0011],
  ['0012_integrity', m0012],
  ['0013_merge_pdftext', m0013],
  ['0014_law', m0014],
  ['0015_jobs', m0015],
  ['0016_job_ref', m0016],
  ['0017_job_progress', m0017],
  ['0018_submissions', m0018],
  ['0019_settings', m0019],
  ['0020_precheck', m0020],
  ['0021_source_ai', m0021],
  ['0022_members', m0022],
];

let done = false;

const statements = (sql: string) =>
  sql.split('\n').filter(l => !l.trim().startsWith('--')).map(l => l.replace(/\s+--[^'"]*$/, '')).join('\n')
    .split(/;\s*(?:\n|$)/).map(s => s.trim()).filter(Boolean);

export async function ensureMigrated(db: Database) {
  if (done) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS _schema (version TEXT PRIMARY KEY, applied_at TEXT DEFAULT (datetime(\'now\')))').run();
  const { results } = await db.prepare('SELECT version FROM _schema').all<{ version: string }>();
  const applied = new Set(results.map(r => r.version));
  for (const [version, sql] of MIGRATIONS) {
    if (applied.has(version)) continue;
    try {
      // The version row is written in the same batch: if two requests race, one batch fails and changes nothing.
      await db.batch([...statements(sql).map(s => db.prepare(s)), db.prepare('INSERT INTO _schema (version) VALUES (?)').bind(version)]);
    } catch (e) {
      const again = await db.prepare('SELECT 1 FROM _schema WHERE version=?').bind(version).first();
      if (!again) throw e;
    }
  }
  done = true;
}

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1][0];
