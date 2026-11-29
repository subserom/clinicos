import 'dotenv/config';
import { database } from '../apps/api/src/database';
async function main() {
  if (process.env.PLATFORM_ADMIN_BOOTSTRAP !== 'true')
    throw new Error('Operator-only: set PLATFORM_ADMIN_BOOTSTRAP=true');
  const username = process.argv[2]?.trim().toLowerCase();
  if (!username) throw new Error('Usage: npm run platform:grant -- account_name [--revoke]');
  const db = database();
  try {
    await db.user.update({
      where: { username },
      data: { platformAdmin: !process.argv.includes('--revoke') },
    });
    console.log(
      'Platform metadata access updated. No tenant membership or clinical access was granted.',
    );
  } finally {
    await db.$disconnect();
  }
}
void main().catch(() => {
  console.error('Platform access update failed; check operator flag, account and database');
  process.exitCode = 1;
});
