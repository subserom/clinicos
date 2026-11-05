import 'dotenv/config';
import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Canonical migration runner. Trusted, version-controlled SQL only; never runtime input.
// A single transaction and advisory lock protect both schema and checksum history.
const directory = fileURLToPath(new URL('../prisma/migrations/', import.meta.url));
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query('BEGIN');
  await db.query("SELECT pg_advisory_xact_lock(hashtext('clinicos-schema-migrations'))");
  await db.query(
    'CREATE TABLE IF NOT EXISTS clinicos_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const folders = (await readdir(directory, { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const name of folders) {
    const sql = await readFile(`${directory}/${name}/migration.sql`, 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const result = await db.query('SELECT checksum FROM clinicos_migrations WHERE name=$1', [name]);
    if (result.rows.length) {
      if (result.rows[0].checksum !== checksum)
        throw new Error(`Applied migration modified: ${name}`);
      continue;
    }
    await db.query(sql);
    await db.query('INSERT INTO clinicos_migrations (name, checksum) VALUES ($1,$2)', [
      name,
      checksum,
    ]);
    console.log(`Applied ${name}`);
  }
  await db.query('COMMIT');
  console.log('Database migrations current');
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
} finally {
  await db.end();
}
