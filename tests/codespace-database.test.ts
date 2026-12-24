import { expect, it, vi } from 'vitest';
import { ensureCodespaceDatabase } from '../scripts/codespace-database.mjs';

const env = {
  CODESPACES: 'true',
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://clinicos:test%3Aonly@127.0.0.1:5432/clinicos',
};

it('starts the local database once after connection refusal and verifies it again', async () => {
  const check = vi
    .fn()
    .mockRejectedValueOnce({ code: 'ECONNREFUSED' })
    .mockResolvedValue(undefined);
  const start = vi.fn();
  await ensureCodespaceDatabase(env, check, start);
  expect(check).toHaveBeenCalledTimes(2);
  expect(start).toHaveBeenCalledExactlyOnceWith({ ...env, POSTGRES_PASSWORD: 'test:only' });
});

it('does not start Docker for a running database or change other environments', async () => {
  const check = vi.fn();
  const start = vi.fn();
  await ensureCodespaceDatabase(env, check, start);
  await ensureCodespaceDatabase({ ...env, CODESPACES: 'false' }, check, start);
  await ensureCodespaceDatabase({ ...env, NODE_ENV: 'production' }, check, start);
  await ensureCodespaceDatabase(
    { ...env, DATABASE_URL: env.DATABASE_URL.replace('127.0.0.1', 'remote.example') },
    check,
    start,
  );
  await ensureCodespaceDatabase(
    { ...env, DATABASE_URL: env.DATABASE_URL.replace('5432', '55493') },
    check,
    start,
  );
  expect(check).toHaveBeenCalledTimes(1);
  expect(start).not.toHaveBeenCalled();
});

it.each([
  ['28P01', 'DATABASE_URL'],
  ['42P01', 'db:migrate'],
  ['3D000', 'DATABASE_URL'],
])('reports %s without starting Docker or exposing connection data', async (code, message) => {
  const check = vi.fn().mockRejectedValue({ code, message: env.DATABASE_URL });
  const start = vi.fn();
  const result = ensureCodespaceDatabase(env, check, start);
  await expect(result).rejects.toThrow(message);
  await expect(result).rejects.not.toThrow('test%3Aonly');
  expect(start).not.toHaveBeenCalled();
});

it('stops if PostgreSQL remains unreachable after starting Docker', async () => {
  const check = vi.fn().mockRejectedValue({ code: 'ECONNREFUSED' });
  const start = vi.fn();
  await expect(ensureCodespaceDatabase(env, check, start)).rejects.toThrow('DATABASE_URL');
  expect(start).toHaveBeenCalledTimes(1);
  expect(check).toHaveBeenCalledTimes(2);
});

it('reports a failed Docker start without leaking connection details or looping', async () => {
  const check = vi.fn().mockRejectedValue({ code: 'ECONNREFUSED' });
  const start = vi.fn(() => {
    throw new Error(env.DATABASE_URL);
  });
  const result = ensureCodespaceDatabase(env, check, start);
  await expect(result).rejects.toThrow('docker compose ps -a db');
  await expect(result).rejects.not.toThrow('test%3Aonly');
  expect(start).toHaveBeenCalledTimes(1);
  expect(check).toHaveBeenCalledTimes(1);
});
