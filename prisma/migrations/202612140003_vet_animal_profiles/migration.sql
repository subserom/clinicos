-- CreateTable
CREATE TABLE "AnimalOwner" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "ownerNumber" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "alternatePhone" TEXT NOT NULL DEFAULT '',
    "whatsappNumber" TEXT NOT NULL DEFAULT '',
    "governorate" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "preferredContactMethod" TEXT NOT NULL DEFAULT 'phone',
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdBy" UUID NOT NULL,
    "updatedBy" UUID NOT NULL,
    "requestKey" UUID,
    "requestHash" TEXT,

    CONSTRAINT "AnimalOwner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Animal" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "ownerId" UUID NOT NULL,
    "animalNumber" TEXT NOT NULL,
    "animalName" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "customSpecies" TEXT NOT NULL,
    "breed" TEXT NOT NULL,
    "customBreed" TEXT NOT NULL,
    "sex" TEXT NOT NULL,
    "dateOfBirth" TEXT,
    "estimatedAge" INTEGER,
    "estimatedAgeUnit" TEXT,
    "ageReferenceDate" TEXT,
    "color" TEXT NOT NULL,
    "distinguishingMarks" TEXT NOT NULL,
    "microchipNumber" TEXT,
    "tagNumber" TEXT NOT NULL,
    "passportNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "restoredStatus" TEXT NOT NULL DEFAULT 'active',
    "deathDate" TEXT,
    "deathCause" TEXT NOT NULL DEFAULT '',
    "deathNotes" TEXT NOT NULL DEFAULT '',
    "deathRecordedBy" UUID,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "profileImageId" UUID,
    "medical" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "Animal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnimalOwnershipHistory" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "animalId" UUID NOT NULL,
    "previousOwnerId" UUID,
    "newOwnerId" UUID NOT NULL,
    "transferDate" TEXT NOT NULL,
    "recordedBy" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT NOT NULL,

    CONSTRAINT "AnimalOwnershipHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnimalWeightRecord" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "animalId" UUID NOT NULL,
    "weight" DECIMAL(15,6) NOT NULL,
    "unit" TEXT NOT NULL,
    "grams" DECIMAL(18,6) NOT NULL,
    "measurementDate" TEXT NOT NULL,
    "recordedBy" UUID NOT NULL,
    "notes" TEXT NOT NULL,
    "correctionOfId" UUID,

    CONSTRAINT "AnimalWeightRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnimalAttachment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "animalId" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "documentDate" TEXT,
    "uploadedBy" UUID NOT NULL,
    "notes" TEXT NOT NULL,
    "storageKind" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "AnimalAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnimalFileCounter" (
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "AnimalFileCounter_pkey" PRIMARY KEY ("branchId","kind")
);

-- CreateIndex
CREATE INDEX "AnimalOwner_branchId_phone_idx" ON "AnimalOwner"("branchId", "phone");

-- CreateIndex
CREATE INDEX "AnimalOwner_branchId_status_fullName_id_idx" ON "AnimalOwner"("branchId", "status", "fullName", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AnimalOwner_organizationId_branchId_id_key" ON "AnimalOwner"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AnimalOwner_branchId_ownerNumber_key" ON "AnimalOwner"("branchId", "ownerNumber");

-- CreateIndex
CREATE UNIQUE INDEX "AnimalOwner_branchId_requestKey_key" ON "AnimalOwner"("branchId", "requestKey");

-- CreateIndex
CREATE INDEX "Animal_branchId_ownerId_id_idx" ON "Animal"("branchId", "ownerId", "id");

-- CreateIndex
CREATE INDEX "Animal_branchId_status_species_createdAt_id_idx" ON "Animal"("branchId", "status", "species", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Animal_organizationId_branchId_id_key" ON "Animal"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Animal_organizationId_branchId_id_profileImageId_key" ON "Animal"("organizationId", "branchId", "id", "profileImageId");

-- CreateIndex
CREATE UNIQUE INDEX "Animal_branchId_animalNumber_key" ON "Animal"("branchId", "animalNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Animal_branchId_requestKey_key" ON "Animal"("branchId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "Animal_organizationId_microchipNumber_key" ON "Animal"("organizationId", "microchipNumber");

-- CreateIndex
CREATE INDEX "AnimalOwnershipHistory_branchId_animalId_transferDate_creat_idx" ON "AnimalOwnershipHistory"("branchId", "animalId", "transferDate", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnimalWeightRecord_correctionOfId_key" ON "AnimalWeightRecord"("correctionOfId");

-- CreateIndex
CREATE INDEX "AnimalWeightRecord_branchId_animalId_measurementDate_create_idx" ON "AnimalWeightRecord"("branchId", "animalId", "measurementDate", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnimalWeightRecord_organizationId_branchId_animalId_id_key" ON "AnimalWeightRecord"("organizationId", "branchId", "animalId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AnimalWeightRecord_organizationId_branchId_animalId_correct_key" ON "AnimalWeightRecord"("organizationId", "branchId", "animalId", "correctionOfId");

-- CreateIndex
CREATE UNIQUE INDEX "AnimalAttachment_storageKey_key" ON "AnimalAttachment"("storageKey");

-- CreateIndex
CREATE INDEX "AnimalAttachment_branchId_animalId_createdAt_idx" ON "AnimalAttachment"("branchId", "animalId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnimalAttachment_organizationId_branchId_animalId_id_key" ON "AnimalAttachment"("organizationId", "branchId", "animalId", "id");

-- AddForeignKey
ALTER TABLE "AnimalOwner" ADD CONSTRAINT "AnimalOwner_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Animal" ADD CONSTRAINT "Animal_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Animal" ADD CONSTRAINT "Animal_organizationId_branchId_ownerId_fkey" FOREIGN KEY ("organizationId", "branchId", "ownerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Animal" ADD CONSTRAINT "Animal_organizationId_branchId_id_profileImageId_fkey" FOREIGN KEY ("organizationId", "branchId", "id", "profileImageId") REFERENCES "AnimalAttachment"("organizationId", "branchId", "animalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnimalOwnershipHistory" ADD CONSTRAINT "AnimalOwnershipHistory_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnimalOwnershipHistory" ADD CONSTRAINT "AnimalOwnershipHistory_organizationId_branchId_previousOwn_fkey" FOREIGN KEY ("organizationId", "branchId", "previousOwnerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnimalOwnershipHistory" ADD CONSTRAINT "AnimalOwnershipHistory_organizationId_branchId_newOwnerId_fkey" FOREIGN KEY ("organizationId", "branchId", "newOwnerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnimalWeightRecord" ADD CONSTRAINT "AnimalWeightRecord_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnimalWeightRecord" ADD CONSTRAINT "AnimalWeightRecord_organizationId_branchId_animalId_correc_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId", "correctionOfId") REFERENCES "AnimalWeightRecord"("organizationId", "branchId", "animalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnimalAttachment" ADD CONSTRAINT "AnimalAttachment_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnimalFileCounter" ADD CONSTRAINT "AnimalFileCounter_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


UPDATE "Role" r SET permissions = ARRAY(SELECT DISTINCT p FROM unnest(r.permissions || ARRAY['vet.owners.read','vet.owners.create','vet.owners.update','vet.owners.archive','vet.animals.read','vet.animals.create','vet.animals.update','vet.animals.archive','vet.animals.transferOwnership','vet.animals.medical.read','vet.animals.medical.write','vet.animals.weights.read','vet.animals.weights.write','vet.animals.attachments.read','vet.animals.attachments.write']) p)
  FROM "Organization" o WHERE o.id = r."organizationId" AND o.system = 'VetOS' AND r."systemKey" = 'owner';

UPDATE "Role" r SET permissions = ARRAY(SELECT DISTINCT p FROM unnest(r.permissions || ARRAY['vet.owners.read','vet.owners.create','vet.owners.update','vet.owners.archive','vet.animals.read','vet.animals.create','vet.animals.update','vet.animals.archive','vet.animals.transferOwnership','vet.animals.medical.read','vet.animals.medical.write','vet.animals.weights.read','vet.animals.weights.write','vet.animals.attachments.read','vet.animals.attachments.write']) p)
  FROM "Organization" o WHERE o.id = r."organizationId" AND o.system = 'VetOS' AND r."systemKey" = 'admin';

UPDATE "Role" r SET permissions = ARRAY(SELECT DISTINCT p FROM unnest(r.permissions || ARRAY['vet.owners.read','vet.owners.create','vet.owners.update','vet.animals.read','vet.animals.create','vet.animals.update','vet.animals.medical.read','vet.animals.medical.write','vet.animals.weights.read','vet.animals.weights.write','vet.animals.attachments.read','vet.animals.attachments.write','vet.animals.archive']) p)
  FROM "Organization" o WHERE o.id = r."organizationId" AND o.system = 'VetOS' AND r."systemKey" = 'doctor';

UPDATE "Role" r SET permissions = ARRAY(SELECT DISTINCT p FROM unnest(r.permissions || ARRAY['vet.owners.read','vet.animals.read','vet.animals.weights.read','vet.animals.weights.write']) p)
  FROM "Organization" o WHERE o.id = r."organizationId" AND o.system = 'VetOS' AND r."systemKey" = 'vet_assistant';

UPDATE "Role" r SET permissions = ARRAY(SELECT DISTINCT p FROM unnest(r.permissions || ARRAY['vet.owners.read','vet.owners.create','vet.owners.update','vet.animals.read','vet.animals.create','vet.animals.update']) p)
  FROM "Organization" o WHERE o.id = r."organizationId" AND o.system = 'VetOS' AND r."systemKey" = 'receptionist';

UPDATE "Role" r SET permissions = ARRAY(SELECT DISTINCT p FROM unnest(r.permissions || ARRAY['vet.owners.read','vet.animals.read']) p)
  FROM "Organization" o WHERE o.id = r."organizationId" AND o.system = 'VetOS' AND r."systemKey" = 'accountant';

ALTER TABLE "Animal" ADD CHECK ("status" IN ('active','missing','deceased','archived')),
  ADD CHECK ("microchipNumber" IS NULL OR length("microchipNumber") > 0);
ALTER TABLE "AnimalOwner" ADD CHECK ("status" IN ('active','archived'));
ALTER TABLE "AnimalWeightRecord" ADD CHECK (weight > 0 AND unit IN ('g','kg') AND grams = weight * CASE WHEN unit = 'kg' THEN 1000 ELSE 1 END);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "AnimalOwner_fullName_trgm" ON "AnimalOwner" USING gin ("fullName" gin_trgm_ops);
CREATE INDEX "AnimalOwner_phone_trgm" ON "AnimalOwner" USING gin (phone gin_trgm_ops);
CREATE INDEX "Animal_name_trgm" ON "Animal" USING gin ("animalName" gin_trgm_ops);
CREATE INDEX "Animal_chip_trgm" ON "Animal" USING gin ("microchipNumber" gin_trgm_ops);
CREATE INDEX "Animal_tag_trgm" ON "Animal" USING gin ("tagNumber" gin_trgm_ops);
