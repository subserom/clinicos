import { it, expect } from 'vitest';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { requireTestDatabaseURL } from './test-database';
it('applies every canonical migration to a fresh isolated database and reruns without changing checksums', async () => {
  const base = new URL(requireTestDatabaseURL());
  if (!['localhost', '127.0.0.1'].includes(base.hostname))
    throw Error('Local migration sandbox required');
  const name = 'clinicos_migration_' + randomUUID().replaceAll('-', '') + '_test',
    admin = new Client({ connectionString: base.href });
  await admin.connect();
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const url = new URL(base);
    url.pathname = '/' + name;
    const run = () =>
      spawnSync(process.execPath, ['scripts/migrate.mjs'], {
        env: { ...process.env, DATABASE_URL: url.href },
        encoding: 'utf8',
        timeout: 15000,
      });
    const first = run();
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout).toContain('202611180001_storage_audit');
    const db = new Client({ connectionString: url.href });
    await db.connect();
    try {
      const before = (await db.query('SELECT name,checksum FROM clinicos_migrations ORDER BY name'))
        .rows;
      expect(run().status).toBe(0);
      expect(
        (await db.query('SELECT name,checksum FROM clinicos_migrations ORDER BY name')).rows,
      ).toEqual(before);
      expect(
        (
          await db.query(
            `SELECT column_name FROM information_schema.columns WHERE table_name='ClinicalAttachment' AND column_name='storageKey'`,
          )
        ).rowCount,
      ).toBe(1);
      expect(
        (
          await db.query(
            `SELECT column_name FROM information_schema.columns WHERE table_name='AuditLog' AND column_name='outcome'`,
          )
        ).rowCount,
      ).toBe(1);
    } finally {
      await db.end();
    }
  } finally {
    if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.end();
  }
}, 30000);
