import {
  Controller,
  Get,
  Post,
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
import { ClinicAlerts } from './clinic-alerts';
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
    clinical = p.includes('clinical.manage') && ['all', 'clinical'].includes(category),
    admin =
      p.includes('queue.manage') &&
      p.includes('orders.dispatch') &&
      ['all', 'administrative'].includes(category),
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
function operationalSource(a: Actor, org: string, branch: string, category = 'all') {
  const permissions = a.member.role.permissions,
    enabled = ['all', 'operations'].includes(category),
    mental = canReadRestricted({ org, branch, permissions });
  return Prisma.sql`FROM "ClinicOperationalAlert" a JOIN "Patient" p ON p.id=a."patientId" AND p."branchId"=a."branchId"
  LEFT JOIN "QueueEntry" q ON a.kind='waiting' AND q.id=a."sourceId" AND q."branchId"=a."branchId" AND q."patientId"=a."patientId"
  LEFT JOIN "Visit" v ON v."branchId"=a."branchId" AND v."patientId"=a."patientId" AND ((a.kind='receivable' AND v.id=a."sourceId") OR (a.kind='waiting' AND v."queueId"=q.id))
  LEFT JOIN "ClinicOperationalAlertState" s ON s."alertId"=a.id AND s."userId"=${a.user.id}::uuid AND s."organizationId"=a."organizationId" AND s."branchId"=a."branchId"
  WHERE a."organizationId"=${org}::uuid AND a."branchId"=${branch}::uuid AND ${enabled}
  AND (${mental} OR v.id IS NULL OR NOT v."mentalHealth")
  AND ((a.kind='waiting' AND q.id IS NOT NULL AND ${permissions.includes('queue.manage')}) OR (a.kind='receivable' AND v.id IS NOT NULL AND ${permissions.includes('finance.manage')}))`;
}
@Controller('api/organizations/:org/clinic/:branch/notifications')
export class ClinicNotificationsController {
  constructor(
    @Inject(ClinicalService) private clinical: ClinicalService,
    @Inject(ClinicAlerts) private alerts: ClinicAlerts,
  ) {}
  private async scope(r: Request, o: string, b: string) {
    const a = await this.clinical.scope(r, o, b, [
        'clinical.manage',
        'queue.manage',
        'finance.manage',
      ]),
      p = a.member.role.permissions;
    if (
      a.user.platformAdmin ||
      !['ClinicOS', 'ClinicOS+'].includes(a.system) ||
      !(p.includes('clinical.manage') || p.includes('queue.manage') || p.includes('finance.manage'))
    )
      throw new ForbiddenException();
    return a;
  }
  @Post('refresh-alerts') async refresh(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    const a = await this.scope(r, o, b);
    await this.alerts.scanBranch(o, b);
    await audit(this.clinical.db, o, a.user.id, 'notification.alerts.refreshed', b, {
      branchId: b,
    });
    return { ok: true };
  }
  @Get('clinical-unread') async clinicalUnread(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    const a = await this.scope(r, o, b);
    if (!a.member.role.permissions.includes('clinical.manage')) throw new ForbiddenException();
    return this.clinical.db.$queryRaw<
      { id: string; patientId: string; visitId: string; resultId: string }[]
    >(Prisma.sql`SELECT e.id,e."patientId",e."visitId",r.id AS "resultId"
      ${source(a, o, b, 'clinical')} AND s."readAt" IS NULL
      ORDER BY e."createdAt" DESC,e.id DESC`);
  }
  @Get() async list(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() query: unknown,
  ) {
    const a = await this.scope(r, o, b),
      q = parse(notificationQuery, query),
      base = source(a, o, b, q.category),
      op = operationalSource(a, o, b, q.category),
      union = Prisma.sql`SELECT e.id,e.action,p.name AS "patientName",e."visitId",e."orderId",r.id AS "resultId",NULL::uuid AS "queueId",e."createdAt",s."readAt",s."archivedAt",NULL::timestamp AS "resolvedAt" ${base}
      UNION ALL SELECT a.id,a.kind AS action,p.name AS "patientName",v.id AS "visitId",NULL::uuid AS "orderId",NULL::uuid AS "resultId",q.id AS "queueId",a."createdAt",s."readAt",s."archivedAt",a."resolvedAt" ${op}`;
    return this.clinical.db.$transaction(
      async (tx) => {
        type Row = {
          id: string;
          action: string;
          patientName: string;
          visitId: string | null;
          orderId: string | null;
          resultId: string | null;
          createdAt: Date;
          readAt: Date | null;
          archivedAt: Date | null;
          queueId: string | null;
          resolvedAt: Date | null;
        };
        const [rows, counts] = await Promise.all([
          tx.$queryRaw<Row[]>(
            Prisma.sql`SELECT * FROM (${union}) s WHERE ${stateFilter(q.status)} AND (${['archived', 'all'].includes(q.status)} OR s."resolvedAt" IS NULL) ORDER BY s."createdAt" DESC,s.id DESC LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
          ),
          tx.$queryRaw<{ total: bigint; unread: bigint }[]>(
            Prisma.sql`SELECT COUNT(*) FILTER(WHERE ${stateFilter(q.status)} AND (${['archived', 'all'].includes(q.status)} OR s."resolvedAt" IS NULL)) AS total,COUNT(*) FILTER(WHERE s."readAt" IS NULL AND s."archivedAt" IS NULL AND s."resolvedAt" IS NULL) AS unread FROM (${union}) s`,
          ),
        ]);
        return {
          rows: rows.map(
            (v) =>
              ({
                id: v.id,
                kind:
                  v.action === 'result.received'
                    ? 'clinical_result'
                    : v.action === 'waiting'
                      ? 'waiting'
                      : v.action === 'receivable'
                        ? 'receivable'
                        : 'manual_dispatch',
                title:
                  v.action === 'result.received'
                    ? 'وصلت نتيجة فحص جديدة'
                    : v.action === 'waiting'
                      ? 'تجاوز المراجع مدة الانتظار المحددة'
                      : v.action === 'receivable'
                        ? 'مستحقات زيارة تحتاج متابعة'
                        : 'طلب فحص معتمد للمتابعة الإدارية',
                patientName: v.patientName,
                ...(v.visitId ? { visitId: v.visitId } : {}),
                ...(v.orderId ? { orderId: v.orderId } : {}),
                ...(v.queueId ? { queueId: v.queueId } : {}),
                resolvedAt: v.resolvedAt?.toISOString() || null,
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
      if (!allowed.length) {
        const operational = await tx.$queryRaw<{ id: string }[]>(
          Prisma.sql`SELECT a.id ${operationalSource(a, o, b)} AND a.id=${id}::uuid`,
        );
        if (!operational.length) throw new NotFoundException();
        const where = { userId_alertId: { userId: a.user.id, alertId: id } },
          prior = await tx.clinicOperationalAlertState.findUnique({ where }),
          now = new Date();
        const changes = {
          ...(data.read !== undefined ? { readAt: data.read ? prior?.readAt || now : null } : {}),
          ...(data.archived !== undefined
            ? { archivedAt: data.archived ? prior?.archivedAt || now : null }
            : {}),
        };
        const saved = await tx.clinicOperationalAlertState.upsert({
          where,
          create: { userId: a.user.id, alertId: id, organizationId: o, branchId: b, ...changes },
          update: changes,
        });
        await audit(tx, o, a.user.id, 'notification.state.changed', id, { branchId: b });
        return { id, readAt: saved.readAt, archivedAt: saved.archivedAt };
      }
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
