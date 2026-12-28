import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { Client } from 'pg';
import { demoDatabase } from './vercel-database.mjs';

// Never allow branch previews to run migrations or initialize an administrator.
export function assertDemoTarget(env) {
  if (env.VERCEL !== '1' || env.VERCEL_ENV !== 'production') {
    throw new Error('The OS sandbox requires a production deployment on Vercel.');
  }
  return demoDatabase(env.DATABASE_URL);
}

export async function provisionDatabase(connectionString) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 20000 });
  try {
    await client.connect();
    // CREATE DATABASE cannot run in a transaction. A direct session serializes
    // concurrent first deployments and releases the lock on disconnect.
    await client.query("SELECT pg_advisory_lock(hashtext('clinicos-create-os-demo'))");
    const db = await client.query("SELECT 1 FROM pg_database WHERE datname = 'os_demo'");
    if (!db.rowCount) await client.query('CREATE DATABASE os_demo');
  } finally {
    await client.end();
  }
}

export function assertDemoBundle(files) {
  if (files.some((file) => /(^|\/)\.(data\/|env($|\.))/.test(file))) {
    throw new Error('Private files were found in the server function bundle.');
  }
  if (!files.some((file) => file.endsWith('/api/dist/vercel.cjs'))) {
    throw new Error('The hosted API is missing from the function bundle.');
  }
}

async function bundleApi() {
  // tsc emits the decorator metadata Nest needs. Bundle its output with Nest 12
  // so the function never needs to require() an ES module at runtime.
  const dependencies = (file) => Object.keys(JSON.parse(readFileSync(file, 'utf8')).dependencies);
  await build({
    entryPoints: ['apps/api/dist/apps/api/src/vercel.js'],
    outfile: 'apps/api/dist/vercel.cjs',
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    keepNames: true,
    define: { 'import.meta.url': '__filename' },
    nodePaths: [resolve('apps/api/node_modules')],
    external: [
      ...dependencies('package.json'),
      ...dependencies('apps/api/package.json').filter((name) => !name.startsWith('@nestjs/')),
      'express',
      'file-type',
      'swagger-ui-dist',
      // Optional Nest adapters and validation packages not used by this API.
      '@nestjs/microservices',
      '@nestjs/websockets',
      '@fastify/static',
      'class-transformer',
      'class-validator',
    ],
  });
}

function run(args, extra = {}) {
  const result = spawnSync('npm', ['run', ...args], {
    stdio: 'inherit',
    env: { ...process.env, ...extra },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const target = assertDemoTarget(process.env);
  const password = process.env.DEMO_ADMIN_PASSWORD;
  delete process.env.DEMO_ADMIN_PASSWORD;
  run(['db:generate']);
  run(['build', '-w', '@clinicos/api']);
  await bundleApi();
  run(['build', '-w', '@clinicos/web']);
  const route = 'apps/web/.next/server/pages/api/[...path].js';
  for (const entry of [
    route,
    'apps/web/.next/server/app/login/[system]/page.js',
    'apps/web/.next/server/app/owner/page.js',
    'apps/web/.next/server/app/systems/[system]/page.js',
    ...['workspace', 'clinic', 'complex', 'vet', 'waiting'].map(
      (page) => 'apps/web/.next/server/app/' + page + '/page.js',
    ),
  ]) {
    assertDemoBundle(JSON.parse(readFileSync(entry + '.nft.json', 'utf8')).files);
  }
  // Check the actual Next entry with the same restriction as the hosted runtime.
  // Loading the module does not start Nest or touch the database.
  execFileSync(process.execPath, ['--no-experimental-require-module', resolve(route)], {
    stdio: 'inherit',
    env: { NODE_ENV: 'production' },
  });
  if (target.bootstrap) await provisionDatabase(target.bootstrap);
  process.env.DATABASE_URL = target.migration;
  // Apply the same transactional migrations and first-run lock as Render.
  run(['db:migrate']);
  run(['demo:admin', '--', '--initialize-only'], {
    NODE_ENV: 'development',
    DEMO_ADMIN_PASSWORD: password,
  });
}
