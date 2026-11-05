import { it, expect } from 'vitest';
import { ensurePrivateCodespace } from '../scripts/private-codespace.mjs';
const env = { CODESPACES: 'true', CODESPACE_NAME: 'test-codespace' };
it('sets and verifies relevant existing forwarded ports as private', () => {
  const commands: string[][] = [];
  let checked = false;
  const run = (args: string[]) => {
    commands.push(args);
    if (args.includes('visibility')) {
      checked = true;
      return '';
    }
    return JSON.stringify([
      { sourcePort: 3000, visibility: checked ? 'private' : 'public' },
      { sourcePort: 4000, visibility: 'private' },
    ]);
  };
  ensurePrivateCodespace(env, run);
  expect(commands).toHaveLength(3);
  expect(commands[1]).toContain('3000:private');
  expect(commands[1]).toContain('4000:private');
  expect(commands[1]).not.toContain('5432:private');
});
it('fails closed if ports stay public or CLI authorization is missing', () => {
  expect(() =>
    ensurePrivateCodespace(env, () => JSON.stringify([{ sourcePort: 3000, visibility: 'public' }])),
  ).toThrow('Cannot verify private');
  expect(() =>
    ensurePrivateCodespace(env, () => {
      throw new Error('Forbidden');
    }),
  ).toThrow('Cannot verify private');
  expect(() => ensurePrivateCodespace(env, () => JSON.stringify([]))).toThrow(
    'Cannot verify private',
  );
});
it('never changes other environments or accepts malformed selectors', () => {
  ensurePrivateCodespace({}, () => {
    throw new Error('Should not execute');
  });
  expect(() =>
    ensurePrivateCodespace({ ...env, CODESPACE_NAME: 'bad --selector' }, () => ''),
  ).toThrow('Invalid Codespaces');
});
