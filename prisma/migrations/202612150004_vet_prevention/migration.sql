-- CreateTable
CREATE TABLE "VetPreventionEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "visitId" UUID,
    "doctorId" UUID NOT NULL,
    "supersedesId" UUID,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "voided" TEXT,
    "changeReason" TEXT,
    "changedBy" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetPreventionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetPreventionChange" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetPreventionChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetPreventionReminder" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "eventVersion" INTEGER NOT NULL,
    "offset" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetPreventionReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetPreventionProgram" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "doctorId" UUID NOT NULL,
    "definition" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetPreventionProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetPreventionCertificate" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "serial" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "issuedBy" UUID NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verificationToken" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" UUID,
    "reason" TEXT,

    CONSTRAINT "VetPreventionCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VetPreventionEvent_organizationId_branchId_source_kind_day_idx" ON "VetPreventionEvent"("organizationId", "branchId", "source", "kind", "day");

-- CreateIndex
CREATE INDEX "VetPreventionEvent_organizationId_branchId_animalId_day_idx" ON "VetPreventionEvent"("organizationId", "branchId", "animalId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "VetPreventionEvent_organizationId_branchId_id_key" ON "VetPreventionEvent"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetPreventionEvent_organizationId_branchId_animalId_id_key" ON "VetPreventionEvent"("organizationId", "branchId", "animalId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetPreventionEvent_organizationId_branchId_requestKey_key" ON "VetPreventionEvent"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetPreventionChange_organizationId_branchId_eventId_version_key" ON "VetPreventionChange"("organizationId", "branchId", "eventId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "VetPreventionChange_organizationId_branchId_eventId_request_key" ON "VetPreventionChange"("organizationId", "branchId", "eventId", "requestKey");

-- CreateIndex
CREATE INDEX "VetPreventionReminder_status_day_idx" ON "VetPreventionReminder"("status", "day");

-- CreateIndex
CREATE UNIQUE INDEX "VetPreventionReminder_organizationId_branchId_eventId_event_key" ON "VetPreventionReminder"("organizationId", "branchId", "eventId", "eventVersion", "offset");

-- CreateIndex
CREATE INDEX "VetPreventionProgram_organizationId_branchId_createdAt_idx" ON "VetPreventionProgram"("organizationId", "branchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VetPreventionProgram_organizationId_branchId_requestKey_key" ON "VetPreventionProgram"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetPreventionCertificate_verificationToken_key" ON "VetPreventionCertificate"("verificationToken");

-- CreateIndex
CREATE UNIQUE INDEX "vet_certificate_event_revision_key" ON "VetPreventionCertificate"("organizationId", "branchId", "eventId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "vet_certificate_event_request_key" ON "VetPreventionCertificate"("organizationId", "branchId", "eventId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetVisit_organizationId_branchId_animalId_id_key" ON "VetVisit"("organizationId", "branchId", "animalId", "id");

-- AddForeignKey
ALTER TABLE "VetPreventionEvent" ADD CONSTRAINT "VetPreventionEvent_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionEvent" ADD CONSTRAINT "VetPreventionEvent_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionEvent" ADD CONSTRAINT "VetPreventionEvent_organizationId_branchId_ownerId_fkey" FOREIGN KEY ("organizationId", "branchId", "ownerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionEvent" ADD CONSTRAINT "VetPreventionEvent_organizationId_branchId_animalId_visitI_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId", "visitId") REFERENCES "VetVisit"("organizationId", "branchId", "animalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionEvent" ADD CONSTRAINT "VetPreventionEvent_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionEvent" ADD CONSTRAINT "VetPreventionEvent_organizationId_branchId_animalId_supers_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId", "supersedesId") REFERENCES "VetPreventionEvent"("organizationId", "branchId", "animalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionChange" ADD CONSTRAINT "VetPreventionChange_organizationId_branchId_eventId_fkey" FOREIGN KEY ("organizationId", "branchId", "eventId") REFERENCES "VetPreventionEvent"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionReminder" ADD CONSTRAINT "VetPreventionReminder_organizationId_branchId_eventId_fkey" FOREIGN KEY ("organizationId", "branchId", "eventId") REFERENCES "VetPreventionEvent"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionProgram" ADD CONSTRAINT "VetPreventionProgram_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetPreventionCertificate" ADD CONSTRAINT "VetPreventionCertificate_organizationId_branchId_eventId_fkey" FOREIGN KEY ("organizationId", "branchId", "eventId") REFERENCES "VetPreventionEvent"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Revoke unsent reminders when ownership or an animal's eligibility changes.
CREATE FUNCTION vet_cancel_ineligible_reminders() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."ownerId" IS DISTINCT FROM OLD."ownerId"
     OR (NEW."status" IS DISTINCT FROM OLD."status" AND NEW."status" IN ('deceased', 'archived')) THEN
    UPDATE "VetPreventionReminder" r SET status = 'cancelled'
    FROM "VetPreventionEvent" e
    WHERE e.id = r."eventId" AND e."organizationId" = r."organizationId" AND e."branchId" = r."branchId"
      AND e."animalId" = NEW.id AND e."organizationId" = NEW."organizationId"
      AND e."branchId" = NEW."branchId" AND r.status = 'pending_configuration';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER vet_cancel_ineligible_reminders
AFTER UPDATE OF "ownerId", "status" ON "Animal"
FOR EACH ROW EXECUTE FUNCTION vet_cancel_ineligible_reminders();
