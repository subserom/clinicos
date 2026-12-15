-- CreateTable
CREATE TABLE "VetExamBatch" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "visitId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "orderedBy" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetExamBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetExam" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "visitId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "test" TEXT NOT NULL,
    "normalizedTest" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "version" INTEGER NOT NULL DEFAULT 0,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedAt" TIMESTAMP(3),
    "receivedBy" UUID,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" UUID,

    CONSTRAINT "VetExam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetExamEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "examId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetExamEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetPrescription" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "visitId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "draft" JSONB NOT NULL,
    "lastRequestKey" UUID NOT NULL,
    "lastRequestHash" TEXT NOT NULL,
    "correctionReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VetPrescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetPrescriptionRevision" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "prescriptionId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "doctorId" UUID NOT NULL,
    "reason" TEXT,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetPrescriptionRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VetExamBatch_organizationId_branchId_visitId_createdAt_idx" ON "VetExamBatch"("organizationId", "branchId", "visitId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VetExamBatch_organizationId_branchId_id_animalId_visitId_key" ON "VetExamBatch"("organizationId", "branchId", "id", "animalId", "visitId");

-- CreateIndex
CREATE UNIQUE INDEX "VetExamBatch_organizationId_branchId_requestKey_key" ON "VetExamBatch"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE INDEX "VetExam_organizationId_branchId_visitId_status_createdAt_idx" ON "VetExam"("organizationId", "branchId", "visitId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "VetExam_organizationId_branchId_animalId_normalizedTest_rec_idx" ON "VetExam"("organizationId", "branchId", "animalId", "normalizedTest", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VetExam_organizationId_branchId_id_key" ON "VetExam"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetExamEvent_organizationId_branchId_examId_version_key" ON "VetExamEvent"("organizationId", "branchId", "examId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "VetExamEvent_organizationId_branchId_examId_requestKey_key" ON "VetExamEvent"("organizationId", "branchId", "examId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetPrescription_visitId_key" ON "VetPrescription"("visitId");

-- CreateIndex
CREATE UNIQUE INDEX "VetPrescription_organizationId_branchId_id_key" ON "VetPrescription"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetPrescription_organizationId_branchId_animalId_visitId_key" ON "VetPrescription"("organizationId", "branchId", "animalId", "visitId");

-- CreateIndex
CREATE UNIQUE INDEX "vet_prescription_revision_version_key" ON "VetPrescriptionRevision"("organizationId", "branchId", "prescriptionId", "version");

-- AddForeignKey
ALTER TABLE "VetExamBatch" ADD CONSTRAINT "VetExamBatch_organizationId_branchId_animalId_visitId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId", "visitId") REFERENCES "VetVisit"("organizationId", "branchId", "animalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetExam" ADD CONSTRAINT "VetExam_organizationId_branchId_batchId_animalId_visitId_fkey" FOREIGN KEY ("organizationId", "branchId", "batchId", "animalId", "visitId") REFERENCES "VetExamBatch"("organizationId", "branchId", "id", "animalId", "visitId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetExamEvent" ADD CONSTRAINT "VetExamEvent_organizationId_branchId_examId_fkey" FOREIGN KEY ("organizationId", "branchId", "examId") REFERENCES "VetExam"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPrescription" ADD CONSTRAINT "VetPrescription_organizationId_branchId_animalId_visitId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId", "visitId") REFERENCES "VetVisit"("organizationId", "branchId", "animalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPrescriptionRevision" ADD CONSTRAINT "VetPrescriptionRevision_organizationId_branchId_prescripti_fkey" FOREIGN KEY ("organizationId", "branchId", "prescriptionId") REFERENCES "VetPrescription"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX "vet_exam_active_test_key"
  ON "VetExam" ("organizationId", "branchId", "visitId", "normalizedTest")
  WHERE status IN ('requested', 'processing');
