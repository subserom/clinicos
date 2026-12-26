import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const appOrigin = URL.parse(process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL || '');
if (
  !appOrigin ||
  appOrigin.protocol !== 'https:' ||
  appOrigin.username ||
  appOrigin.password ||
  appOrigin.pathname !== '/' ||
  appOrigin.search ||
  appOrigin.hash
) {
  throw new Error('Set APP_ORIGIN to the exact HTTPS address of OS.');
}
if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL before starting OS.');

const apiPort = process.env.API_PORT || '4000';
const webPort = process.env.PORT || '3000';
const validPort = (value) => /^\d{1,5}$/.test(value) && Number(value) > 0 && Number(value) <= 65535;
if (!validPort(apiPort) || !validPort(webPort) || Number(apiPort) === Number(webPort)) {
  throw new Error('API_PORT and PORT must be distinct valid ports.');
}

const apiInternalUrl = 'http://127.0.0.1:' + apiPort;
if (process.env.API_INTERNAL_URL && process.env.API_INTERNAL_URL !== apiInternalUrl) {
  throw new Error('API_INTERNAL_URL must match the private API port used at build time.');
}

const environment = {
  ...process.env,
  NODE_ENV: 'production',
  APP_ORIGIN: appOrigin.origin,
  COOKIE_SECURE: 'true',
  API_PORT: apiPort,
  API_INTERNAL_URL: apiInternalUrl,
  PORT: webPort,
};
const children = [];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
  const watchdog = setTimeout(() => {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
  }, 10000);
  watchdog.unref();
}

function start(name, directory, args) {
  const child = spawn(process.execPath, args, {
    cwd: fileURLToPath(new URL(directory, import.meta.url)),
    env: environment,
    stdio: 'inherit',
  });
  children.push(child);
  child.on('error', () => {
    console.error(name + ' failed to start.');
    stop(1);
  });
  child.on('exit', () => {
    if (stopping) return;
    console.error(name + ' stopped unexpectedly.');
    stop(1);
  });
}

process.once('SIGTERM', () => stop(0));
process.once('SIGINT', () => stop(0));

start('API', '../apps/api/', ['dist/apps/api/src/main.js']);
start('Web', '../apps/web/', [
  fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)),
  'start',
  '--hostname',
  '0.0.0.0',
]);
