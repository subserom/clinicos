import { describe, it, expect } from 'vitest';
import { requireTestDatabaseURL } from './test-database';
describe('isolated test database URL guard', () => {
  it.each([
    'postgres://localhost/clinicos_test?schema=public',
    'postgresql://localhost/clinicos_test?sslmode=require',
  ])('accepts a test database with connection options: %s', (value) => {
    expect(requireTestDatabaseURL(value)).toBe(value);
  });
  it.each([
    '',
    'not-a-url',
    'postgres://localhost/production?label=_test',
    'postgres://localhost/clinicos_demo',
    'https://localhost/clinicos_test',
    'postgres://localhost/clinicos_test/production',
    'postgres://localhost/production#_test',
  ])('rejects non-test or invalid database URL: %s', (value) => {
    expect(() => requireTestDatabaseURL(value)).toThrow('Isolated PostgreSQL test database');
  });
});
