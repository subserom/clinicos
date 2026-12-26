import { execFileSync } from 'node:child_process';
import { Client } from 'pg';

async function checkLoginDatabase(connectionString) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    // Verify the columns needed at API startup without reading any account data.
    await client.query('SELECT "developerDemo" FROM "Session" LIMIT 0');
  } finally {
    await client.end().catch(() => {});
  }
}

function startDatabase(env) {
  // Match setup-demo's local daemon even when the shell uses a remote context.
  for (const key of [
    'DOCKER_HOST',
    'DOCKER_CONTEXT',
    'DOCKER_TLS',
    'DOCKER_TLS_VERIFY',
    'DOCKER_CERT_PATH',
  ])
    delete env[key];
  execFileSync(
    'docker',
    [
      '--host=unix:///var/run/docker.sock',
      'compose',
      '-f',
      'compose.yaml',
      'up',
      '-d',
      '--no-recreate',
      '--wait',
      '--wait-timeout',
      '60',
      'db',
    ],
    { env, stdio: 'inherit' },
  );
}

export async function ensureCodespaceDatabase(
  env = process.env,
  check = checkLoginDatabase,
  start = startDatabase,
) {
  if (env.CODESPACES !== 'true' || env.NODE_ENV !== 'development') return;
  if (!URL.canParse(env.DATABASE_URL)) throw new Error('تحقق من DATABASE_URL في ملف .env');
  const url = new URL(env.DATABASE_URL);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    (url.port && url.port !== '5432') ||
    url.username !== 'clinicos' ||
    url.searchParams.has('host') ||
    url.searchParams.has('port')
  )
    return;

  let started = false;
  while (true) {
    try {
      await check(env.DATABASE_URL);
      return;
    } catch (error) {
      if (error.code === 'ECONNREFUSED' && !started) {
        console.log('تشغيل PostgreSQL المحلي قبل بدء خدمة تسجيل الدخول…');
        try {
          start({
            ...env,
            POSTGRES_PASSWORD: env.POSTGRES_PASSWORD || decodeURIComponent(url.password),
          });
        } catch {
          throw new Error('تعذّر تشغيل PostgreSQL. راجع Docker وشغّل docker compose ps -a db');
        }
        started = true;
        continue;
      }
      if (['42P01', '42703'].includes(error.code))
        throw new Error('جداول تسجيل الدخول تحتاج تحديثاً. شغّل npm run db:migrate ثم npm run dev');
      if (error.code === '28P01')
        throw new Error('رفض PostgreSQL كلمة مرور الاتصال. راجع إعداد DATABASE_URL في .env');
      if (error.code === '3D000')
        throw new Error(
          'قاعدة البيانات المحددة في DATABASE_URL غير موجودة. راجع اسم القاعدة في .env',
        );
      throw new Error('تعذّر الاتصال بقاعدة تسجيل الدخول. راجع Docker وإعداد DATABASE_URL في .env');
    }
  }
}
