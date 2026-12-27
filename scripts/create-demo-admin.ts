import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { database } from '../apps/api/src/database';
import { hashPassword } from '../apps/api/src/security';
import { passwordSchema } from '../packages/contracts/src';

async function main() {
  if (
    process.env.NODE_ENV !== 'development' ||
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.endsWith('_demo')
  )
    throw new Error('Requires development and a dedicated _demo database');
  let password = process.env.DEMO_ADMIN_PASSWORD;
  if (process.argv.includes('--initialize-only')) {
    // A deployment restart must never reset credentials or elevate an existing account.
    const db = database();
    try {
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('clinicos-demo-admin'))`;
        if (await tx.user.findFirst({ select: { id: true } })) return;
        const initial = passwordSchema.length(12).parse(password);
        await tx.user.create({
          data: {
            username: 'hasn',
            name: 'المدير',
            platformAdmin: true,
            passwordHash: await hashPassword(initial),
          },
        });
        console.log('Synthetic admin hasn initialized.');
      });
    } finally {
      await db.$disconnect();
    }
    return;
  }
  if (!password) {
    if (!process.stdin.isTTY)
      throw new Error('Provide DEMO_ADMIN_PASSWORD securely or run interactively');
    const output = new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    });
    const input = createInterface({ input: process.stdin, output, terminal: true });
    process.stdout.write('Password for synthetic admin hasn (hidden): ');
    try {
      password = await input.question('');
    } finally {
      input.close();
      process.stdout.write('\n');
    }
  }
  password = passwordSchema.parse(password);
  const db = database();
  try {
    await db.$transaction(async (tx) => {
      const user = await tx.user.upsert({
        where: { username: 'hasn' },
        create: {
          username: 'hasn',
          name: 'المدير',
          platformAdmin: true,
          passwordHash: await hashPassword(password!),
        },
        update: { platformAdmin: true, passwordHash: await hashPassword(password!) },
      });
      await tx.session.deleteMany({ where: { userId: user.id } });
    });
    console.log(
      'Synthetic admin hasn prepared. Password stored as a salted hash; previous sessions revoked.',
    );
  } finally {
    await db.$disconnect();
  }
}
void main().catch(() => {
  console.error('Admin setup failed: check development/demo database and password length (4–12).');
  process.exitCode = 1;
});
