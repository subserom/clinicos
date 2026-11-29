import 'dotenv/config';
import { database } from '../apps/api/src/database';
import { createOrganization, audit } from '../apps/api/src/service';
import { hashPassword } from '../apps/api/src/security';
async function main() {
  if (
    process.env.DEMO_SEED !== 'true' ||
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.endsWith('_demo')
  )
    throw new Error(
      'Demo seeding requires DEMO_SEED=true and an isolated database ending in _demo',
    );
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 4 || password.length > 12)
    throw new Error('Set DEMO_PASSWORD securely (4-12 characters)');
  const db = database();
  try {
    for (const [key, name, doctor] of [
      ['solo', 'عيادة تجريبية لطبيب واحد', 'طبيب تجريبي'],
      ['center', 'مركز طبي تجريبي متعدد الاختصاصات', 'مدير تجريبي'],
    ]) {
      const username = `${key}.owner`;
      if (await db.user.findUnique({ where: { username } })) {
        console.log(`Already seeded: ${username}`);
        continue;
      }
      const passwordHash = await hashPassword(password);
      await db.$transaction(async (tx) => {
        const owner = await tx.user.create({ data: { username, name: doctor, passwordHash } });
        const organization = await createOrganization(tx, owner.id, name, 'الفرع الرئيسي التجريبي');
        if (key === 'center') {
          const branch = await tx.branch.create({
            data: { organizationId: organization.id, name: 'الفرع الثاني التجريبي' },
          });
          const role = await tx.role.findUniqueOrThrow({
            where: {
              organizationId_systemKey: {
                organizationId: organization.id,
                systemKey: 'receptionist',
              },
            },
          });
          const staff = await tx.user.create({
            data: {
              username: 'receptionist',
              name: 'موظف استقبال تجريبي',
              passwordHash,
            },
          });
          const membership = await tx.membership.create({
            data: { organizationId: organization.id, userId: staff.id, roleId: role.id },
          });
          await tx.membershipBranch.create({
            data: {
              organizationId: organization.id,
              membershipId: membership.id,
              branchId: branch.id,
            },
          });
          await audit(tx, organization.id, owner.id, 'demo.seeded', organization.id);
        }
      });
      console.log(`Seeded synthetic foundation: ${username}`);
    }
  } finally {
    await db.$disconnect();
  }
}
void main().catch(() => {
  console.error('Demo seeding failed; check DEMO_SEED, DEMO_PASSWORD and isolated database');
  process.exitCode = 1;
});
