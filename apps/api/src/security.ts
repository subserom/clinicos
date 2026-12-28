import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { Request } from 'express';
import { tenantAccess } from './system-access';
import type { Permission } from '../../../packages/contracts/src';
import { DEVELOPER_DEMO_KEY, developerDemoEmail } from './developer-config';
const scrypt = promisify(scryptCallback);
export const digest = (v: string) => createHash('sha256').update(v).digest('hex');
export const token = () => randomBytes(32).toString('hex');
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${hash.toString('hex')}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [algorithm, salt, hex] = stored.split('$');
  if (algorithm !== 'scrypt' || !salt || !hex) return false;
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hex, 'hex');
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}
export type SessionRequest = Pick<Request, 'cookies' | 'path' | 'url'>;
export async function authenticate(db: PrismaClient, req: SessionRequest) {
  const raw: unknown = req.cookies?.clinicos_session;
  if (typeof raw !== 'string' || !/^[a-f0-9]{64}$/.test(raw)) throw new UnauthorizedException();
  const session = await db.session.findUnique({
    where: { tokenHash: digest(raw) },
    include: { user: true },
  });
  if (!session || !session.user.active || session.expiresAt <= new Date())
    throw new UnauthorizedException();
  if (session.developerDemo || session.user.developerDemoKey) {
    const configuredEmail = developerDemoEmail();
    if (
      !session.developerDemo ||
      !configuredEmail ||
      session.user.email !== configuredEmail ||
      session.user.developerDemoKey !== DEVELOPER_DEMO_KEY ||
      !session.user.platformAdmin
    ) {
      await db.session.deleteMany({ where: { tokenHash: session.tokenHash } });
      throw new UnauthorizedException();
    }
  }
  const path = req.path || req.url || '';
  if (session.user.mustChangePassword && !/\/auth\/(me|change-password|logout)$/.test(path))
    throw new ForbiddenException({
      code: 'PASSWORD_CHANGE_REQUIRED',
      message: 'Change temporary password first',
    });
  return session.user;
}
export async function authorize(
  db: PrismaClient,
  req: SessionRequest,
  organizationId: string,
  permission: Permission,
  branchId?: string,
) {
  // Validate IDs before reaching PostgreSQL UUID casts.
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(organizationId))
    throw new BadRequestException();
  const user = await authenticate(db, req);
  const organization = await tenantAccess(db, organizationId);
  const membership = await db.membership.findUnique({
    where: { organizationId_userId: { organizationId, userId: user.id } },
    include: { role: true, branches: true },
  });
  if (!membership?.active || !membership.role.permissions.includes(permission))
    throw new ForbiddenException();
  if (
    branchId &&
    !membership.organizationWide &&
    !membership.branches.some((b) => b.branchId === branchId)
  )
    throw new ForbiddenException();
  if (permission !== 'workspace.view' && !membership.organizationWide)
    throw new ForbiddenException();
  return { user, membership, organization };
}
