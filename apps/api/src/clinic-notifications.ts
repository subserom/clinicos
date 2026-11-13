import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  Body,
  Req,
  Inject,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ClinicalService } from './clinic-service';
import { parse, audit } from './service';
import {
  notificationQuery,
  notificationState,
  type NotificationRow,
} from '../../../packages/contracts/src/clinic-reports';
import { canReadRestricted, type ReportScope } from './clinic-reporting-core';
type Actor = Awaited<ReturnType<ClinicalService['scope']>>;
const stateFilter = (status: string) =>
  status === 'archived'
    ? Prisma.sql`s."archivedAt" IS NOT NULL`
    : status === 'unread'
      ? Prisma.sql`s."archivedAt" IS NULL AND s."readAt" IS NULL`
      : status === 'active'
        ? Prisma.sql`s."archivedAt" IS NULL`
        : Prisma.sql`TRUE`;
function source(a: Actor, o: string, b: string, category = 'all') {
  const p = a.member.role.permissions,
    clinical = p.includes('clinical.manage') && category !== 'administrative',
    admin = p.includes('queue.manage') && p.includes('orders.dispatch') && category !== 'clinical',
    scope: ReportScope = { org: o, branch: b, permissions: p };
  return Prisma.sql`FROM "ClinicalOrderEvent" e
 JOIN "ClinicalOrder" o ON o.id=e."orderId" AND o."organizationId"=e."organizationId" AND o."branchId"=e."branchId" AND o."visitId"=e."visitId" AND o."patientId"=e."patientId"
 JOIN "Visit" v ON v.id=e."visitId" AND v."organizationId"=e."organizationId" AND v."branchId"=e."branchId"
 JOIN "Patient" p ON p.id=v."patientId" AND p."branchId"=v."branchId"
 LEFT JOIN "ClinicalOrderResult" r ON r.id::text=e.after#>>'{result,id}' AND r."orderId"=e."orderId" AND r."visitId"=e."visitId" AND r."organizationId"=e."organizationId" AND r."branchId"=e."branchId" AND r."patientId"=e."patientId"
 LEFT JOIN "ClinicNotificationState" s ON s."eventId"=e.id AND s."userId"=${a.user.id}::uuid AND s."organizationId"=e."organizationId" AND s."branchId"=e."branchId"
 WHERE e."organizationId"=${o}::uuid AND e."branchId"=${b}::uuid AND (${canReadRestricted(scope)} OR NOT v."mentalHealth")
 AND ((${clinical} AND e.action='result.received' AND r.id IS NOT NULL) OR (${admin} AND e.action='status.changed' AND e.after->>'status'='requested'))`;
}
@Controller('api/organizations/:org/clinic/:branch/notifications')
export class ClinicNotificationsController {
  constructor(@Inject(ClinicalService) private clinical: ClinicalService) {}
  private async scope(r: Request, o: string, b: string) {
    const a = await this.clinical.scope(r, o, b, ['clinical.manage', 'queue.manage']),
      p = a.member.role.permissions;
    if (
      a.user.platformAdmin ||
      a.system !== 'ClinicOS' ||
      !(
        p.includes('clinical.manage') ||
        (p.includes('queue.manage') && p.includes('orders.dispatch'))
      )
    )
      throw new ForbiddenException();
    return a;
  }
  @Get() async list(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() query: unknown,
  ) {
    const a = await this.scope(r, o, b),
      q = parse(notificationQuery, query),
      base = source(a, o, b, q.category);
    return this.clinical.db.$transaction(
      async (tx) => {
        type Row = {
          id: string;
          action: string;
          patientName: string;
          visitId: string;
          orderId: string;
          resultId: string | null;
          createdAt: Date;
          readAt: Date | null;
          archivedAt: Date | null;
        };
        const [rows, counts] = await Promise.all([
          tx.$queryRaw<Row[]>(
            Prisma.sql`SELECT e.id,e.action,p.name AS "patientName",e."visitId",e."orderId",r.id AS "resultId",e."createdAt",s."readAt",s."archivedAt" ${base} AND ${stateFilter(q.status)} ORDER BY e."createdAt" DESC,e.id DESC LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
          ),
          tx.$queryRaw<{ total: bigint; unread: bigint }[]>(
            Prisma.sql`SELECT COUNT(*) FILTER(WHERE ${stateFilter(q.status)}) AS total,COUNT(*) FILTER(WHERE s."readAt" IS NULL AND s."archivedAt" IS NULL) AS unread ${base}`,
          ),
        ]);
        return {
          rows: rows.map(
            (v) =>
              ({
                id: v.id,
                kind: v.action === 'result.received' ? 'clinical_result' : 'manual_dispatch',
                title:
                  v.action === 'result.received'
                    ? 'وصلت نتيجة فحص جديدة'
                    : 'طلب فحص معتمد للمتابعة الإدارية',
                patientName: v.patientName,
                visitId: v.visitId,
                orderId: v.orderId,
                ...(v.action === 'result.received' ? { resultId: v.resultId! } : {}),
                createdAt: v.createdAt.toISOString(),
                readAt: v.readAt?.toISOString() || null,
                archivedAt: v.archivedAt?.toISOString() || null,
              }) satisfies NotificationRow,
          ),
          unread: Number(counts[0].unread),
          total: Number(counts[0].total),
          page: q.page,
          pages: Math.max(1, Math.ceil(Number(counts[0].total) / q.limit)),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15000 },
    );
  }
  @Patch(':event') async state(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('event') id: string,
    @Body() body: unknown,
  ) {
    const a = await this.scope(r, o, b),
      data = parse(notificationState, body);
    parse(z.uuid(), id);
    return this.clinical.db.$transaction(async (tx) => {
      const allowed = await tx.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT e.id ${source(a, o, b)} AND e.id=${id}::uuid`,
      );
      if (!allowed.length) throw new NotFoundException();
      const where = { userId_eventId: { userId: a.user.id, eventId: id } },
        prior = await tx.clinicNotificationState.findUnique({ where }),
        now = new Date(),
        changes = {
          ...(data.read !== undefined ? { readAt: data.read ? prior?.readAt || now : null } : {}),
          ...(data.archived !== undefined
            ? { archivedAt: data.archived ? prior?.archivedAt || now : null }
            : {}),
        };
      const saved = await tx.clinicNotificationState.upsert({
        where,
        create: { userId: a.user.id, eventId: id, organizationId: o, branchId: b, ...changes },
        update: changes,
      });
      await audit(tx, o, a.user.id, 'notification.state.changed', id, { branchId: b });
      return { id, readAt: saved.readAt, archivedAt: saved.archivedAt };
    });
  }
}
