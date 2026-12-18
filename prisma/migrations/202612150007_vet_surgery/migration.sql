-- CreateTable
CREATE TABLE "VetSurgery" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "visitId" UUID,
    "operation" TEXT NOT NULL,
    "room" TEXT NOT NULL,
    "roomKey" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "priority" TEXT NOT NULL,
    "estimatedIqd" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "version" INTEGER NOT NULL DEFAULT 0,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetSurgery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetSurgeryEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "surgeryId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetSurgeryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetCage" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "suitableFor" TEXT NOT NULL,
    "priceIqd" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'available',
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "VetCage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetAdmission" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "cageId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "expectedEnd" TIMESTAMP(3) NOT NULL,
    "dischargedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'reserved',
    "version" INTEGER NOT NULL DEFAULT 0,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "dailyIqd" INTEGER NOT NULL,
    "finalIqd" INTEGER,
    "reason" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,

    CONSTRAINT "VetAdmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetAdmissionEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "admissionId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetAdmissionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VetSurgery_organizationId_branchId_roomKey_status_startsAt__idx" ON "VetSurgery"("organizationId", "branchId", "roomKey", "status", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "VetSurgery_organizationId_branchId_animalId_startsAt_idx" ON "VetSurgery"("organizationId", "branchId", "animalId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "VetSurgery_organizationId_branchId_id_key" ON "VetSurgery"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetSurgery_organizationId_branchId_requestKey_key" ON "VetSurgery"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetSurgeryEvent_organizationId_branchId_surgeryId_requestKe_key" ON "VetSurgeryEvent"("organizationId", "branchId", "surgeryId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetSurgeryEvent_organizationId_branchId_surgeryId_version_key" ON "VetSurgeryEvent"("organizationId", "branchId", "surgeryId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "VetCage_organizationId_branchId_id_key" ON "VetCage"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetCage_organizationId_branchId_number_key" ON "VetCage"("organizationId", "branchId", "number");

-- CreateIndex
CREATE INDEX "VetAdmission_organizationId_branchId_cageId_startsAt_expect_idx" ON "VetAdmission"("organizationId", "branchId", "cageId", "startsAt", "expectedEnd");

-- CreateIndex
CREATE INDEX "VetAdmission_organizationId_branchId_animalId_startsAt_idx" ON "VetAdmission"("organizationId", "branchId", "animalId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "VetAdmission_organizationId_branchId_id_key" ON "VetAdmission"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetAdmission_organizationId_branchId_requestKey_key" ON "VetAdmission"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetAdmissionEvent_organizationId_branchId_admissionId_reque_key" ON "VetAdmissionEvent"("organizationId", "branchId", "admissionId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetAdmissionEvent_organizationId_branchId_admissionId_versi_key" ON "VetAdmissionEvent"("organizationId", "branchId", "admissionId", "version");

-- AddForeignKey
ALTER TABLE "VetSurgery" ADD CONSTRAINT "VetSurgery_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetSurgery" ADD CONSTRAINT "VetSurgery_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetSurgery" ADD CONSTRAINT "VetSurgery_organizationId_branchId_ownerId_fkey" FOREIGN KEY ("organizationId", "branchId", "ownerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetSurgery" ADD CONSTRAINT "VetSurgery_organizationId_branchId_animalId_visitId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId", "visitId") REFERENCES "VetVisit"("organizationId", "branchId", "animalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetSurgeryEvent" ADD CONSTRAINT "VetSurgeryEvent_organizationId_branchId_surgeryId_fkey" FOREIGN KEY ("organizationId", "branchId", "surgeryId") REFERENCES "VetSurgery"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetCage" ADD CONSTRAINT "VetCage_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAdmission" ADD CONSTRAINT "VetAdmission_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAdmission" ADD CONSTRAINT "VetAdmission_organizationId_branchId_ownerId_fkey" FOREIGN KEY ("organizationId", "branchId", "ownerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAdmission" ADD CONSTRAINT "VetAdmission_organizationId_branchId_cageId_fkey" FOREIGN KEY ("organizationId", "branchId", "cageId") REFERENCES "VetCage"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAdmissionEvent" ADD CONSTRAINT "VetAdmissionEvent_organizationId_branchId_admissionId_fkey" FOREIGN KEY ("organizationId", "branchId", "admissionId") REFERENCES "VetAdmission"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "VetSurgery" ADD CONSTRAINT "vet_surgery_interval" CHECK ("endsAt" > "startsAt");
ALTER TABLE "VetAdmission" ADD CONSTRAINT "vet_admission_interval" CHECK ("expectedEnd" > "startsAt");
