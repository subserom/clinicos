/** Validate the database name, never a query/fragment suffix. Never include secrets in errors. */
export function requireTestDatabaseURL(value = process.env.TEST_DATABASE_URL): string {
  try {
    const url = new URL(value || '');
    if (['postgres:', 'postgresql:'].includes(url.protocol) && /^\/[^/]+_test$/.test(url.pathname))
      return value!;
  } catch {}
  throw new Error('Isolated PostgreSQL test database URL ending in _test required');
}
