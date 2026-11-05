import { execFileSync } from 'node:child_process';

export function ensurePrivateCodespace(
  env = process.env,
  run = (args) =>
    execFileSync('gh', args, {
      encoding: 'utf8',
      timeout: 30000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
) {
  if (env.CODESPACES !== 'true') return;
  const name = env.CODESPACE_NAME;
  const port = Number(env.WEB_PORT || 3000);
  if (
    !name ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Error('Invalid Codespaces port metadata');
  const list = () =>
    JSON.parse(run(['codespace', 'ports', '--codespace', name, '--json', 'sourcePort,visibility']));
  try {
    const before = list();
    if (!Array.isArray(before) || !before.some((p) => p.sourcePort === port)) throw new Error();
    const selected = [
      port,
      ...[4000, 5432].filter((p) => p !== port && before.some((row) => row.sourcePort === p)),
    ];
    run([
      'codespace',
      'ports',
      'visibility',
      ...selected.map((p) => `${p}:private`),
      '--codespace',
      name,
    ]);
    const after = list();
    if (
      !Array.isArray(after) ||
      !selected.every((p) =>
        after.some((row) => row.sourcePort === p && row.visibility === 'private'),
      )
    )
      throw new Error();
  } catch {
    throw new Error(
      'Cannot verify private Codespaces ports. Forward the web port as Private in the Ports panel, authorize gh, and retry. Keep DEV_DEMO_ACCESS=false until verified.',
    );
  }
}
