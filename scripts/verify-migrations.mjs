import 'dotenv/config';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
// A new disposable local database only. Never reset the configured development/test DB.
const source = new URL(process.env.TEST_DATABASE_URL || '');
if (!['localhost', '127.0.0.1'].includes(source.hostname) || !source.pathname.endsWith('_test'))
  throw Error('A local isolated TEST_DATABASE_URL ending in _test is required');
const name = 'clinicos_verify_' + randomBytes(8).toString('hex') + '_test';
const adminURL = new URL(source);
adminURL.pathname = '/postgres';
const freshURL = new URL(source);
freshURL.pathname = '/' + name;
const admin = new pg.Client({ connectionString: adminURL.href });
let created = false;
try {
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  created = true;
  for (let n = 0; n < 2; n++) {
    const result = spawnSync(process.execPath, ['scripts/migrate.mjs'], {
      env: { ...process.env, DATABASE_URL: freshURL.href },
      stdio: 'inherit',
    });
    if (result.status !== 0) throw Error('Fresh migration or idempotent rerun failed');
  }
  const client = new pg.Client({ connectionString: freshURL.href });
  try {
    await client.connect();
    const applied = await client.query('SELECT count(*)::int AS n FROM clinicos_migrations');
    const folders = await readdir('prisma/migrations', { withFileTypes: true });
    const expected = folders.filter((v) => v.isDirectory()).length;
    if (applied.rows[0].n !== expected) throw Error('Migration history count mismatch');
    for (const table of [
      'LabServiceVersion',
      'LabAttachment',
      'PharmacyReturn',
      'ClinicOperationalAlert',
    ])
      if (!(await client.query('SELECT to_regclass($1) AS name', ['"' + table + '"'])).rows[0].name)
        throw Error('Expected schema missing');
    process.stdout.write(
      `Verified ${expected} fresh migrations and an unchanged rerun; disposable local database only.\n`,
    );
  } finally {
    await client.end();
  }
} finally {
  if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await admin.end();
}
