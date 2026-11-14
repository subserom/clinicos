-- Additive operational alerts; historic clinical notifications remain unchanged.
ALTER TABLE "ClinicProfile" ADD COLUMN "waitingAlertMinutes" INTEGER NOT NULL DEFAULT 30 CHECK ("waitingAlertMinutes" BETWEEN 0 AND 1440), ADD COLUMN "debtAlertDays" INTEGER NOT NULL DEFAULT 1 CHECK ("debtAlertDays" BETWEEN 0 AND 365);
CREATE TABLE "ClinicOperationalAlert" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('waiting','receivable')), "sourceId" UUID NOT NULL, "patientId" UUID NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "resolvedAt" TIMESTAMP(3),
 UNIQUE("branchId",kind,"sourceId"), UNIQUE("organizationId","branchId",id),
 FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId",id) ON DELETE RESTRICT,
 FOREIGN KEY("branchId","patientId") REFERENCES "Patient"("branchId",id) ON DELETE RESTRICT
);
CREATE INDEX "ClinicOperationalAlert_organizationId_branchId_resolvedAt_idx" ON "ClinicOperationalAlert"("organizationId","branchId","resolvedAt");
CREATE TABLE "ClinicOperationalAlertState" (
 "userId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT, "alertId" UUID NOT NULL,
 "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, "readAt" TIMESTAMP(3), "archivedAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY("userId","alertId"),
 FOREIGN KEY("organizationId","branchId","alertId") REFERENCES "ClinicOperationalAlert"("organizationId","branchId",id) ON DELETE RESTRICT
);
