import 'dotenv/config';
const connection = process.env.TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must select an isolated database ending in _test');
}
process.env.DATABASE_URL = connection;
await import('./migrate.mjs');
