import { Injectable, Inject, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClinicService } from './service';
import { baghdadDay, addDays, dayStart } from '../../../packages/config/src/clinic-time';
/** One durable alert per real queue/visit. Polling result notices never creates one. */
@Injectable()
export class ClinicAlerts implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  constructor(@Inject(ClinicService) private foundation: ClinicService) {}
  onModuleInit() {
    if (process.env.NODE_ENV !== 'test') {
      this.timer = setInterval(() => {
        if (!this.running)
          this.running = this.scan()
            .catch(() => {
              console.error('Operational alert scan failed');
            })
            .finally(() => {
              this.running = undefined;
            });
      }, 30000);
      this.timer.unref();
    }
  }
  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }
  async scan() {
    const branches = await this.foundation.db.branch.findMany({
      where: { clinicActive: true, organization: { system: 'ClinicOS', accessEnabled: true } },
      select: { id: true, organizationId: true },
    });
    for (const b of branches) await this.scanBranch(b.organizationId, b.id);
  }
  async scanBranch(org: string, branch: string, now = new Date()) {
    const db = this.foundation.db;
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${branch}::uuid AND "organizationId"=${org}::uuid FOR UPDATE`;
        const p = await tx.clinicProfile.findUnique({ where: { branchId: branch } }),
          waiting = p?.waitingAlertMinutes ?? 30,
          debt = p?.debtAlertDays ?? 1,
          cutoff = new Date(now.getTime() - waiting * 60000),
          day = baghdadDay(now),
          due = dayStart(addDays(day, 1 - debt));
        await tx.$executeRaw`INSERT INTO "ClinicOperationalAlert"(id,"organizationId","branchId",kind,"sourceId","patientId")
       SELECT gen_random_uuid(),q."organizationId",q."branchId",'waiting',q.id,q."patientId" FROM "QueueEntry" q
       WHERE q."organizationId"=${org}::uuid AND q."branchId"=${branch}::uuid AND ${waiting}>0 AND q.day=${day} AND q.status='arrived' AND q."arrivedAt"<=${cutoff}
       ON CONFLICT ("branchId",kind,"sourceId") DO UPDATE SET "resolvedAt"=NULL`;
        await tx.$executeRaw`INSERT INTO "ClinicOperationalAlert"(id,"organizationId","branchId",kind,"sourceId","patientId")
       SELECT gen_random_uuid(),v."organizationId",v."branchId",'receivable',v.id,v."patientId" FROM "Visit" v
       WHERE v."organizationId"=${org}::uuid AND v."branchId"=${branch}::uuid AND ${debt}>0 AND v."completedAt"<${due}
       AND v.fee-v.discount>COALESCE((SELECT SUM(p.amount) FROM "ClinicPayment" p WHERE p."visitId"=v.id AND p."branchId"=v."branchId"),0)
       ON CONFLICT ("branchId",kind,"sourceId") DO UPDATE SET "resolvedAt"=NULL`;
        await tx.$executeRaw`UPDATE "ClinicOperationalAlert" a SET "resolvedAt"=${now} WHERE a."organizationId"=${org}::uuid AND a."branchId"=${branch}::uuid AND a."resolvedAt" IS NULL AND
       ((a.kind='waiting' AND NOT EXISTS(SELECT 1 FROM "QueueEntry" q WHERE q.id=a."sourceId" AND q."branchId"=a."branchId" AND ${waiting}>0 AND q.day=${day} AND q.status='arrived' AND q."arrivedAt"<=${cutoff}))
       OR (a.kind='receivable' AND NOT EXISTS(SELECT 1 FROM "Visit" v WHERE v.id=a."sourceId" AND v."branchId"=a."branchId" AND ${debt}>0 AND v."completedAt"<${due} AND v.fee-v.discount>COALESCE((SELECT SUM(p.amount) FROM "ClinicPayment" p WHERE p."visitId"=v.id AND p."branchId"=v."branchId"),0))))`;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30000 },
    );
  }
}
