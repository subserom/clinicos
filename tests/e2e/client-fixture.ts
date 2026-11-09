import 'dotenv/config';
import type { BrowserContext } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { hashPassword, digest, token } from '../../apps/api/src/security';
type ClientInput = {
  clientType?: 'doctor' | 'medical_complex';
  workspaceSystem?: 'PharmaOS';
  name: string;
  username: string;
  password: string;
  organizationName: string;
  branchName: string;
};
/** Synthetic test provisioning uses the same admin endpoint as the actual product. */
export async function provisionTestClient(
  context: BrowserContext,
  origin: string,
  data: ClientInput,
  authenticate = true,
) {
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw new Error('Isolated synthetic browser database required');
  const db = database();
  let adminId: string | undefined;
  try {
    const admin = await db.user.create({
      data: {
        name: 'Synthetic onboarding fixture',
        username: `onboarding-${randomUUID()}`,
        passwordHash: await hashPassword(randomBytes(6).toString('hex')),
        platformAdmin: true,
      },
    });
    adminId = admin.id;
    const raw = token();
    await db.session.create({
      data: { userId: admin.id, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 600000) },
    });
    const result = await context.request.post('/api/platform/clients', {
      headers: { Origin: origin, 'X-Clinicos-CSRF': '1', Cookie: `clinicos_session=${raw}` },
      data: {
        clientType: data.clientType || 'doctor',
        organizationName: data.organizationName,
        accountName: data.name,
        username: data.username,
        password: data.password,
        branchName: data.branchName,
        ...(data.clientType === 'medical_complex' ? {} : { specialty: 'generalMedicine' }),
      },
    });
    if (result.status() !== 201)
      throw new Error(`Synthetic provisioning failed (${result.status()})`);
    // Generic foundation management remains in use by standalone pharmacy/lab organizations.
    // ClinicOS+ now has its own management interface, covered by complex.spec.ts.
    if (data.workspaceSystem) {
      const user = await db.user.findUniqueOrThrow({
        where: { username: data.username.toLowerCase() },
      });
      const membership = await db.membership.findFirstOrThrow({ where: { userId: user.id } });
      await db.organization.update({
        where: { id: membership.organizationId },
        data: { system: data.workspaceSystem },
      });
    }
    if (authenticate) {
      const owner = await db.user.findUniqueOrThrow({
        where: { username: data.username.toLowerCase() },
      });
      const session = token();
      await db.session.create({
        data: {
          userId: owner.id,
          tokenHash: digest(session),
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      await context.addCookies([
        {
          name: 'clinicos_session',
          value: session,
          url: origin,
          httpOnly: true,
          sameSite: 'Lax',
          secure: origin.startsWith('https://'),
        },
      ]);
    }
    return result;
  } finally {
    if (adminId) {
      await db.session.deleteMany({ where: { userId: adminId } });
      await db.user.delete({ where: { id: adminId } });
    }
    await db.$disconnect();
  }
}
