CREATE TABLE "ClinicSurgery" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "requestKey" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "time" TEXT,
  "notes" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'scheduled',
  "version" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClinicSurgery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicSurgery_status_check" CHECK ("status" IN ('scheduled', 'completed', 'cancelled')),
  CONSTRAINT "ClinicSurgery_organizationId_branchId_fkey"
    FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ClinicSurgery_branchId_patientId_fkey"
    FOREIGN KEY ("branchId", "patientId") REFERENCES "Patient"("branchId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ClinicSurgery_branchId_requestKey_key"
  ON "ClinicSurgery" ("branchId", "requestKey");
CREATE INDEX "ClinicSurgery_branchId_day_time_id_idx"
  ON "ClinicSurgery" ("branchId", "day", "time", "id");
