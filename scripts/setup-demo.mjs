import { randomBytes, randomUUID } from 'node:crypto';
import { readFile, lstat, writeFile, rename, unlink, chmod } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { Client } from 'pg';

const execute = promisify(execFile);
const repository = fileURLToPath(new URL('..', import.meta.url));
class SetupError extends Error {}
const value = (runtime, file, key) => runtime[key] || file[key];

// No dotenv side effects on import, no credential values in error messages.
export function prepareDemoConfiguration(
  contents,
  runtime = {},
  generate = () => randomBytes(24).toString('hex'),
) {
  const file = parse(contents);
  if (runtime.NODE_ENV === 'production' || file.NODE_ENV === 'production')
    throw new SetupError('هذا الأمر للتجربة المحلية فقط؛ إعداد الإنتاج لم يتغيّر.');
  const configured = value(runtime, file, 'DATABASE_URL');
  const existingPassword = value(runtime, file, 'POSTGRES_PASSWORD');
  const generatedCredentials = !configured && !existingPassword;
  let url;
  try {
    url = new URL(
      configured ||
        `postgresql://clinicos:${encodeURIComponent(existingPassword || generate())}@127.0.0.1:5432/clinicos_demo`,
    );
  } catch {
    throw new SetupError('DATABASE_URL غير صالح. لم يتم تغيير الإعدادات أو البيانات.');
  }
  let database, password;
  try {
    database = decodeURIComponent(url.pathname.slice(1));
    password = decodeURIComponent(url.password);
  } catch {
    throw new SetupError('ترميز DATABASE_URL غير صالح. لم يتم تغيير البيانات.');
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    url.username !== 'clinicos' ||
    !/^[A-Za-z_][A-Za-z0-9_]*_demo$/.test(database) ||
    !password
  )
    throw new SetupError(
      'يلزم رابط PostgreSQL محلي باسم مستخدم clinicos وقاعدة تنتهي بـ _demo وكلمة مرور. لن نغيّر قاعدة أخرى.',
    );
  if (url.hash) throw new SetupError('DATABASE_URL يحتوي جزءاً غير صالح. لم يتم تغييره.');
  let text = contents;
  const set = (key, val) => {
    const line = `${key}=${JSON.stringify(val)}`;
    const pattern = new RegExp(`^(?:export\s+)?${key}\s*=.*$`, 'm');
    text = pattern.test(text)
      ? text.replace(pattern, () => line)
      : `${text.replace(/\s*$/, '')}\n${line}\n`;
  };
  // URL-encode generated credentials. Never place them in NEXT_PUBLIC_* variables.
  if (!file.DATABASE_URL) set('DATABASE_URL', url.href);
  // Generated hex passwords are also safe for Compose's dotenv interpolation.
  // Existing unusual credentials are passed directly to Docker's environment instead.
  if (!file.POSTGRES_PASSWORD && /^[A-Za-z0-9_.-]+$/.test(password))
    set('POSTGRES_PASSWORD', password);
  const defaults = {
    NODE_ENV: 'development',
    APP_ORIGIN: 'http://localhost:3000',
    API_PORT: '4000',
    API_INTERNAL_URL: 'http://127.0.0.1:4000',
    DEV_DEMO_ACCESS: 'false',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  for (const [key, fallback] of Object.entries(defaults))
    if (!file[key]) set(key, runtime[key] || fallback);
  const environment = {
    ...parse(text),
    ...runtime,
    DATABASE_URL: url.href,
    POSTGRES_PASSWORD: password,
    NODE_ENV: 'development',
  };
  // Always use the local daemon, rather than an inherited remote Docker context.
  for (const key of [
    'DOCKER_HOST',
    'DOCKER_CONTEXT',
    'DOCKER_TLS',
    'DOCKER_TLS_VERIFY',
    'DOCKER_CERT_PATH',
  ])
    delete environment[key];
  return { text, environment, database, generatedCredentials, port: Number(url.port || 5432) };
}

export function assertSafeVolume(plan, existingVolume) {
  if (existingVolume && plan.generatedCredentials)
    throw new SetupError(
      'توجد بيانات PostgreSQL قديمة بدون إعدادات اتصال. استرجع ملف .env الأصلي؛ لم نحذف البيانات أو نبدّل كلمة مرورها.',
    );
}

async function existingConfiguration(directory) {
  const path = resolve(directory, '.env');
  try {
    if ((await lstat(path)).isSymbolicLink())
      throw new SetupError('ملف .env رابط رمزي؛ اضبط الإعدادات الأصلية محلياً.');
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

export async function setupDemo(directory = repository, runtime = process.env, log = console.log) {
  const original = await existingConfiguration(directory);
  const plan = prepareDemoConfiguration(original, runtime);
  const docker = ['--host=unix:///var/run/docker.sock'];
  const compose = [...docker, 'compose', '--project-directory', directory];
  const options = {
    cwd: directory,
    env: plan.environment,
    timeout: 20000,
    maxBuffer: 2 * 1024 * 1024,
  };
  try {
    await execute('docker', [...docker, 'info', '--format', '{{.ServerVersion}}'], options);
  } catch {
    throw new SetupError('Docker المحلي غير جاهز. شغّله أو أعد فتح الكودسبيس ثم أعد المحاولة.');
  }
  let config;
  try {
    config = JSON.parse(
      (await execute('docker', [...compose, 'config', '--format', 'json'], options)).stdout,
    );
  } catch {
    throw new SetupError('تعذّر قراءة إعداد Docker Compose. لم تتغيّر بياناتك.');
  }
  const bindings = config.services?.db?.ports;
  const binding = bindings?.[0];
  if (
    bindings?.length !== 1 ||
    !binding ||
    Number(binding.target) !== 5432 ||
    binding.host_ip !== '127.0.0.1' ||
    Number(binding.published) !== plan.port
  )
    throw new SetupError(
      'يلزم منفذ PostgreSQL خاص على 127.0.0.1 مطابق لرابط الاتصال؛ لن ننشر قاعدة البيانات للعموم.',
    );
  const volume = config.volumes?.['postgres-data']?.name;
  if (!volume) throw new SetupError('وحدة تخزين PostgreSQL غير محددة. لم تتغيّر البيانات.');
  let volumeExists = false;
  try {
    await execute('docker', [...docker, 'volume', 'inspect', volume], options);
    volumeExists = true;
  } catch (error) {
    if (!/no such volume/i.test(error.stderr || ''))
      throw new SetupError('تعذّر فحص بيانات PostgreSQL الموجودة. لم تتغيّر الإعدادات.');
  }
  assertSafeVolume(plan, volumeExists);
  const ignored = await readFile(resolve(directory, '.gitignore'), 'utf8');
  if (!/^\.env\s*$/m.test(ignored))
    throw new SetupError('يجب استثناء .env من Git قبل حفظ الإعدادات الخاصة.');
  if ((await existingConfiguration(directory)) !== original)
    throw new SetupError('تغيّر .env أثناء الإعداد؛ أعد المحاولة.');
  if (plan.text !== original) {
    const temporary = resolve(directory, `.env.setup-${randomUUID()}`);
    try {
      await writeFile(temporary, plan.text, { mode: 0o600, flag: 'wx' });
      await rename(temporary, resolve(directory, '.env'));
    } finally {
      await unlink(temporary).catch(() => {});
    }
  }
  await chmod(resolve(directory, '.env'), 0o600);
  log('تم تجهيز إعدادات تجربة خاصة؛ لم تُعرض كلمات المرور.');
  const command = async (executable, args, phase, inherit = false) => {
    const result = await new Promise((done, reject) => {
      const child = spawn(executable, args, {
        cwd: directory,
        env: plan.environment,
        stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      child.stdout?.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr?.on('data', () => {}); // Avoid dumping private connection details on failure.
      child.once('error', reject);
      child.once('close', (code) => done({ code, stdout }));
    }).catch(() => {
      throw new SetupError(`${phase}: تعذّر تشغيل الأمر.`);
    });
    if (result.code !== 0)
      throw new SetupError(`${phase}: لم تكتمل العملية. لم نحذف قاعدة البيانات أو نغيّر الحسابات.`);
    return result.stdout;
  };
  log('تشغيل PostgreSQL المحلي…');
  await command('docker', [...compose, 'up', '-d', 'db'], 'تشغيل PostgreSQL', true);
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      await execute(
        'docker',
        [...compose, 'exec', '-T', 'db', 'pg_isready', '-U', 'clinicos', '-d', 'postgres'],
        { ...options, timeout: 3000 },
      );
      ready = true;
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  if (!ready) throw new SetupError('PostgreSQL لم يصبح جاهزاً خلال دقيقة. لم نحذف بياناته.');
  const adminUrl = new URL(plan.environment.DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const db = new Client({ connectionString: adminUrl.href, connectionTimeoutMillis: 5000 });
  try {
    await db.connect();
    if (!(await db.query('SELECT 1 FROM pg_database WHERE datname=$1', [plan.database])).rowCount)
      await db.query(`CREATE DATABASE "${plan.database}"`);
  } catch (error) {
    throw new SetupError(
      error.code === '28P01'
        ? 'كلمة مرور قاعدة البيانات الموجودة لا تطابق الإعدادات. استرجع .env الأصلي؛ لم نغيّر كلمة المرور أو البيانات.'
        : 'تعذّر تجهيز قاعدة التجربة المحلية. لم نحذف أي قاعدة.',
    );
  } finally {
    await db.end().catch(() => {});
  }
  log('توليد عميل قاعدة البيانات وتطبيق الترحيلات…');
  await command('npm', ['run', 'db:generate'], 'توليد Prisma');
  const migrations = await command(
    process.execPath,
    ['scripts/migrate.mjs'],
    'ترحيلات قاعدة البيانات',
  );
  for (const line of migrations.split('\n'))
    if (/^(Applied [A-Za-z0-9_]+|Database migrations current)$/.test(line)) log(line);
  log('قاعدة التجربة جاهزة. شغّل npm run dev لفتح التطبيق.');
  log('إذا هذا كودسبيس جديد، جهّز حسابك أولاً بـ npm run demo:admin؛ كلمة المرور تُدخل مخفية.');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  setupDemo().catch((error) => {
    console.error(
      error instanceof SetupError
        ? error.message
        : 'تعذّر إكمال إعداد التجربة. لم يتم عرض الإعدادات الخاصة.',
    );
    process.exitCode = 1;
  });
}
