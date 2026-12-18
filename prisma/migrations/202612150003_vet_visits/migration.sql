-- AlterTable
ALTER TABLE "VetAppointment" ADD COLUMN     "followUpDay" TEXT;

-- CreateTable
CREATE TABLE "VetVisit" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "definition" JSONB NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "completionKey" UUID,
    "lastSaveKey" UUID,
    "weightRecordId" UUID,

    CONSTRAINT "VetVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetVisitRevision" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "visitId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "answers" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetVisitRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VetVisit_appointmentId_key" ON "VetVisit"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "VetVisit_weightRecordId_key" ON "VetVisit"("weightRecordId");

-- CreateIndex
CREATE INDEX "VetVisit_organizationId_branchId_completedAt_id_idx" ON "VetVisit"("organizationId", "branchId", "completedAt", "id");

-- CreateIndex
CREATE INDEX "VetVisit_organizationId_branchId_animalId_completedAt_idx" ON "VetVisit"("organizationId", "branchId", "animalId", "completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VetVisit_organizationId_branchId_id_key" ON "VetVisit"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetVisit_organizationId_branchId_appointmentId_animalId_own_key" ON "VetVisit"("organizationId", "branchId", "appointmentId", "animalId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "VetVisit_organizationId_branchId_animalId_weightRecordId_key" ON "VetVisit"("organizationId", "branchId", "animalId", "weightRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "VetVisitRevision_organizationId_branchId_visitId_version_key" ON "VetVisitRevision"("organizationId", "branchId", "visitId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "VetVisitRevision_organizationId_branchId_visitId_requestKey_key" ON "VetVisitRevision"("organizationId", "branchId", "visitId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetAppointment_organizationId_branchId_id_animalId_ownerId_key" ON "VetAppointment"("organizationId", "branchId", "id", "animalId", "ownerId");

-- AddForeignKey
ALTER TABLE "VetVisit" ADD CONSTRAINT "VetVisit_organizationId_branchId_appointmentId_animalId_ow_fkey" FOREIGN KEY ("organizationId", "branchId", "appointmentId", "animalId", "ownerId") REFERENCES "VetAppointment"("organizationId", "branchId", "id", "animalId", "ownerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetVisit" ADD CONSTRAINT "VetVisit_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetVisit" ADD CONSTRAINT "VetVisit_organizationId_branchId_animalId_weightRecordId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId", "weightRecordId") REFERENCES "AnimalWeightRecord"("organizationId", "branchId", "animalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetVisitRevision" ADD CONSTRAINT "VetVisitRevision_organizationId_branchId_visitId_fkey" FOREIGN KEY ("organizationId", "branchId", "visitId") REFERENCES "VetVisit"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "VetVisit" ADD CONSTRAINT "VetVisit_completion_state"
  CHECK (("completedAt" IS NULL) = ("completionKey" IS NULL));
