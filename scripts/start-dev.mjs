import 'dotenv/config';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ensureCodespaceDatabase } from './codespace-database.mjs';
import { ensurePrivateCodespace } from './private-codespace.mjs';

if (process.env.NODE_ENV === 'production')
  throw new Error('Refusing to start the development launcher in production');
if (process.env.DEV_DEMO_ACCESS === 'true') ensurePrivateCodespace();
// Freeze one origin before launching either process. Per-app dotenv files must not diverge.
const environment = {
  ...process.env,
  NODE_ENV: 'development',
  PORT: process.env.WEB_PORT || '3000',
};
try {
  await ensureCodespaceDatabase(environment);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const appOrigin = execFileSync(
  process.execPath,
  [
    '--import',
    'tsx',
    '--eval',
    "console.log(require('./packages/config/src/origin.ts').resolveAppOrigin())",
  ],
  { cwd: fileURLToPath(new URL('..', import.meta.url)), env: environment, encoding: 'utf8' },
).trim();
console.log(`ClinicOS browser origin: ${appOrigin}`);
const child = spawn(
  process.execPath,
  [
    fileURLToPath(
      new URL('../node_modules/concurrently/dist/bin/concurrently.js', import.meta.url),
    ),
    '--kill-others',
    '--names',
    'api,web',
    'npm run dev -w @clinicos/api',
    'npm run dev -w @clinicos/web',
  ],
  {
    stdio: 'inherit',
    env: { ...environment, APP_ORIGIN: appOrigin },
  },
);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', () => {
  console.error('Development server startup failed');
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
