-- AlterTable
ALTER TABLE "VetClinicProfile" ADD COLUMN     "farmsEnabled" BOOLEAN;

-- CreateTable
CREATE TABLE "VetFarm" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "manager" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "coordinates" TEXT NOT NULL,
    "specialization" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,

    CONSTRAINT "VetFarm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetHerd" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "breed" TEXT NOT NULL,
    "ageGroup" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "pen" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "headcount" INTEGER NOT NULL DEFAULT 0,
    "isolated" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetHerd_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetHerdMember" (
    "animalId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "herdId" UUID NOT NULL,
    "isolated" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "VetHerdMember_pkey" PRIMARY KEY ("animalId")
);

-- CreateTable
CREATE TABLE "VetFarmEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "herdId" UUID,
    "action" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "count" INTEGER,
    "feeIqd" INTEGER,
    "transportIqd" INTEGER,
    "details" JSONB NOT NULL,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetFarmEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetReproductionCase" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "sireId" UUID,
    "status" TEXT NOT NULL DEFAULT 'recorded',
    "day" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "expectedFrom" TEXT,
    "expectedTo" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdBy" UUID NOT NULL,
    "details" JSONB NOT NULL,

    CONSTRAINT "VetReproductionCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetReproductionEntry" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetReproductionEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VetFarm_organizationId_branchId_ownerId_idx" ON "VetFarm"("organizationId", "branchId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "VetFarm_organizationId_branchId_id_key" ON "VetFarm"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetFarm_organizationId_branchId_number_key" ON "VetFarm"("organizationId", "branchId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "VetFarm_organizationId_branchId_requestKey_key" ON "VetFarm"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetHerd_organizationId_branchId_id_key" ON "VetHerd"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetHerd_organizationId_branchId_farmId_id_key" ON "VetHerd"("organizationId", "branchId", "farmId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetHerd_organizationId_branchId_farmId_code_key" ON "VetHerd"("organizationId", "branchId", "farmId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "VetHerd_organizationId_branchId_requestKey_key" ON "VetHerd"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE INDEX "VetHerdMember_organizationId_branchId_herdId_idx" ON "VetHerdMember"("organizationId", "branchId", "herdId");

-- CreateIndex
CREATE UNIQUE INDEX "VetHerdMember_organizationId_branchId_animalId_key" ON "VetHerdMember"("organizationId", "branchId", "animalId");

-- CreateIndex
CREATE INDEX "VetFarmEvent_organizationId_branchId_farmId_day_action_idx" ON "VetFarmEvent"("organizationId", "branchId", "farmId", "day", "action");

-- CreateIndex
CREATE INDEX "VetFarmEvent_organizationId_branchId_herdId_day_idx" ON "VetFarmEvent"("organizationId", "branchId", "herdId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "VetFarmEvent_organizationId_branchId_id_key" ON "VetFarmEvent"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetFarmEvent_organizationId_branchId_requestKey_key" ON "VetFarmEvent"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE INDEX "VetReproductionCase_organizationId_branchId_animalId_day_idx" ON "VetReproductionCase"("organizationId", "branchId", "animalId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "VetReproductionCase_organizationId_branchId_id_key" ON "VetReproductionCase"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetReproductionCase_organizationId_branchId_requestKey_key" ON "VetReproductionCase"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE INDEX "VetReproductionEntry_organizationId_branchId_caseId_day_idx" ON "VetReproductionEntry"("organizationId", "branchId", "caseId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "VetReproductionEntry_organizationId_branchId_caseId_request_key" ON "VetReproductionEntry"("organizationId", "branchId", "caseId", "requestKey");

-- AddForeignKey
ALTER TABLE "VetFarm" ADD CONSTRAINT "VetFarm_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetFarm" ADD CONSTRAINT "VetFarm_organizationId_branchId_ownerId_fkey" FOREIGN KEY ("organizationId", "branchId", "ownerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetHerd" ADD CONSTRAINT "VetHerd_organizationId_branchId_farmId_fkey" FOREIGN KEY ("organizationId", "branchId", "farmId") REFERENCES "VetFarm"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetHerdMember" ADD CONSTRAINT "VetHerdMember_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetHerdMember" ADD CONSTRAINT "VetHerdMember_organizationId_branchId_herdId_fkey" FOREIGN KEY ("organizationId", "branchId", "herdId") REFERENCES "VetHerd"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetFarmEvent" ADD CONSTRAINT "VetFarmEvent_organizationId_branchId_farmId_fkey" FOREIGN KEY ("organizationId", "branchId", "farmId") REFERENCES "VetFarm"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetFarmEvent" ADD CONSTRAINT "VetFarmEvent_organizationId_branchId_farmId_herdId_fkey" FOREIGN KEY ("organizationId", "branchId", "farmId", "herdId") REFERENCES "VetHerd"("organizationId", "branchId", "farmId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetReproductionCase" ADD CONSTRAINT "VetReproductionCase_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetReproductionEntry" ADD CONSTRAINT "VetReproductionEntry_organizationId_branchId_caseId_fkey" FOREIGN KEY ("organizationId", "branchId", "caseId") REFERENCES "VetReproductionCase"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "VetHerd" ADD CONSTRAINT "vet_herd_counts"
  CHECK ("headcount" >= 0 AND "isolated" >= 0 AND "isolated" <= "headcount");
