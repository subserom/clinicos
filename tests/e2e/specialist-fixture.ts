import { vetFixture } from '../vet-fixture';
import 'dotenv/config';
import { expect, type BrowserContext } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';
import { database } from '../../apps/api/src/database';
import { hashPassword, digest, token } from '../../apps/api/src/security';
import { baghdadDay } from '../../packages/config/src/clinic-time';
export async function provisionSystemEntity(
  context: BrowserContext,
  origin: string,
  system: 'PharmaOS' | 'LabOS' | 'VetOS',
) {
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.match(/_(test|demo)$/)
  )
    throw Error('Synthetic DB required');
  const db = database(),
    password = randomBytes(6).toString('hex'),
    username = 'spec-ui-' + randomUUID();
  const admin = await db.user.create({
    data: {
      name: 'Synthetic specialist UI fixture',
      platformAdmin: true,
      passwordHash: await hashPassword(password),
    },
  });
  try {
    const raw = token();
    await db.session.create({
      data: { userId: admin.id, tokenHash: digest(raw), expiresAt: new Date(Date.now() + 600000) },
    });
    const result = await context.request.post('/api/platform/entities', {
      headers: { Origin: origin, 'X-Clinicos-CSRF': '1', Cookie: 'clinicos_session=' + raw },
      data: {
        system,
        name: 'Synthetic ' + system,
        governorate: 'بغداد',
        phone: '000',
        accountName: 'Synthetic manager',
        username,
        password,
        labSpecialties: system === 'LabOS' ? ['pathology', 'radiology', 'dental', 'optics'] : [],
        ...(system === 'VetOS' ? { vet: vetFixture } : {}),
        period: {
          planName: 'Synthetic free',
          kind: 'free',
          startsOn: baghdadDay(),
          price: 0,
          requestKey: randomUUID(),
        },
      },
    });
    expect(result.status()).toBe(201);
    const user = await db.user.findUniqueOrThrow({ where: { username } }),
      session = token();
    await db.session.create({
      data: {
        userId: user.id,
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
    return { username };
  } finally {
    await db.session.deleteMany({ where: { userId: admin.id } });
    await db.user.delete({ where: { id: admin.id } });
    await db.$disconnect();
  }
}

export const provisionSpecialist = provisionSystemEntity;
