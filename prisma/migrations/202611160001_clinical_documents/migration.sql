-- Additive clinical documents. Original Visit.prescription and historical visits are retained.
CREATE UNIQUE INDEX "Visit_organizationId_branchId_id_patientId_key" ON "Visit"("organizationId","branchId",id,"patientId");
CREATE UNIQUE INDEX "ClinicalAttachment_organizationId_branchId_patientId_id_key" ON "ClinicalAttachment"("organizationId","branchId","patientId",id);
CREATE TABLE "ClinicPrescription" ("id" UUID PRIMARY KEY,"organizationId" UUID NOT NULL,"branchId" UUID NOT NULL,"patientId" UUID NOT NULL,"visitId" UUID NOT NULL,"doctorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT, items JSONB NOT NULL,revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),"finalizedAt" TIMESTAMP(3), context JSONB,"legacyText" TEXT NOT NULL DEFAULT '',"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CHECK("finalizedAt" IS NULL OR context IS NOT NULL),CHECK(jsonb_typeof(items)='array'),UNIQUE("visitId"),UNIQUE("organizationId","branchId","visitId","patientId",id),FOREIGN KEY ("organizationId","branchId","visitId","patientId") REFERENCES "Visit"("organizationId","branchId",id,"patientId") ON DELETE RESTRICT);
CREATE TABLE "ClinicPrescriptionChange" ("id" UUID PRIMARY KEY,"organizationId" UUID NOT NULL,"branchId" UUID NOT NULL,"patientId" UUID NOT NULL,"visitId" UUID NOT NULL,"prescriptionId" UUID NOT NULL,sequence INTEGER NOT NULL CHECK(sequence>0),kind TEXT NOT NULL CHECK(kind IN ('draft','correction')),items JSONB NOT NULL,reason TEXT NOT NULL DEFAULT '',"actorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,"actorName" TEXT NOT NULL,"requestKey" UUID NOT NULL,"requestHash" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE("prescriptionId",sequence),UNIQUE("visitId","requestKey"),FOREIGN KEY("organizationId","branchId","visitId","patientId","prescriptionId") REFERENCES "ClinicPrescription"("organizationId","branchId","visitId","patientId",id) ON DELETE RESTRICT);
CREATE TABLE "ClinicalOrder" ("id" UUID PRIMARY KEY,"organizationId" UUID NOT NULL,"branchId" UUID NOT NULL,"patientId" UUID NOT NULL,"visitId" UUID NOT NULL,"doctorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,"createdBy" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,kind TEXT NOT NULL CHECK(kind IN ('lab','xray','ultrasound','ct','mri','other')),title TEXT NOT NULL,details TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','requested','sent','result_received','reviewed','cancelled')),revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),"requestKey" UUID NOT NULL,"requestHash" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE("visitId","requestKey"),UNIQUE("organizationId","branchId","visitId","patientId",id),FOREIGN KEY ("organizationId","branchId","visitId","patientId") REFERENCES "Visit"("organizationId","branchId",id,"patientId") ON DELETE RESTRICT);
CREATE INDEX "ClinicalOrder_organizationId_branchId_visitId_idx" ON "ClinicalOrder"("organizationId","branchId","visitId");
CREATE TABLE "ClinicalOrderResult" ("id" UUID PRIMARY KEY,"organizationId" UUID NOT NULL,"branchId" UUID NOT NULL,"patientId" UUID NOT NULL,"visitId" UUID NOT NULL,"orderId" UUID NOT NULL,"attachmentId" UUID,text TEXT NOT NULL,comment TEXT NOT NULL DEFAULT '',"actorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,"actorName" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY("organizationId","branchId","visitId","patientId","orderId") REFERENCES "ClinicalOrder"("organizationId","branchId","visitId","patientId",id) ON DELETE RESTRICT,FOREIGN KEY("organizationId","branchId","patientId","attachmentId") REFERENCES "ClinicalAttachment"("organizationId","branchId","patientId",id) ON DELETE RESTRICT);
CREATE INDEX "ClinicalOrderResult_orderId_createdAt_idx" ON "ClinicalOrderResult"("orderId","createdAt");
CREATE TABLE "ClinicalOrderEvent" ("id" UUID PRIMARY KEY,"organizationId" UUID NOT NULL,"branchId" UUID NOT NULL,"patientId" UUID NOT NULL,"visitId" UUID NOT NULL,"orderId" UUID NOT NULL,action TEXT NOT NULL,before JSONB NOT NULL,after JSONB NOT NULL,"actorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,"actorName" TEXT NOT NULL,"requestKey" UUID NOT NULL,"requestHash" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE("orderId","requestKey"),FOREIGN KEY("organizationId","branchId","visitId","patientId","orderId") REFERENCES "ClinicalOrder"("organizationId","branchId","visitId","patientId",id) ON DELETE RESTRICT);

CREATE FUNCTION guard_clinical_document() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Clinical history cannot be deleted'; END IF;
 IF TG_OP='UPDATE' THEN
  IF TG_TABLE_NAME IN ('ClinicPrescriptionChange','ClinicalOrderEvent','ClinicalOrderResult') THEN RAISE EXCEPTION 'Clinical history is append only'; END IF;
  IF (NEW.id,NEW."organizationId",NEW."branchId",NEW."patientId",NEW."visitId",NEW."doctorId") IS DISTINCT FROM (OLD.id,OLD."organizationId",OLD."branchId",OLD."patientId",OLD."visitId",OLD."doctorId") THEN RAISE EXCEPTION 'Clinical document identity is immutable'; END IF;
  IF TG_TABLE_NAME='ClinicPrescription' THEN
   IF OLD."finalizedAt" IS NOT NULL THEN RAISE EXCEPTION 'Original prescription is immutable'; END IF;
   IF EXISTS(SELECT 1 FROM "Visit" WHERE id=NEW."visitId" AND "completedAt" IS NOT NULL) AND NEW."finalizedAt" IS NULL THEN RAISE EXCEPTION 'Completed visit requires frozen original'; END IF;
  ELSE
   IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Order revision must increment'; END IF;
   IF OLD.status<>'draft' AND (NEW.kind,NEW.title,NEW.details) IS DISTINCT FROM (OLD.kind,OLD.title,OLD.details) THEN RAISE EXCEPTION 'Requested order details are immutable'; END IF;
   IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status='draft' AND NEW.status IN ('requested','cancelled')) OR
    (OLD.status='requested' AND NEW.status IN ('sent','result_received','cancelled')) OR
    (OLD.status='sent' AND NEW.status IN ('result_received','cancelled')) OR
    (OLD.status='result_received' AND NEW.status IN ('reviewed','cancelled')) OR
    (OLD.status='reviewed' AND NEW.status='result_received')
   ) THEN RAISE EXCEPTION 'Invalid order transition'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME='ClinicalOrderResult' THEN
 IF NOT EXISTS(SELECT 1 FROM "ClinicalOrder" WHERE id=NEW."orderId" AND status IN ('requested','sent','result_received','reviewed')) THEN RAISE EXCEPTION 'Result requires an active requested order'; END IF;
 IF NEW."attachmentId" IS NOT NULL AND EXISTS(SELECT 1 FROM "Visit" WHERE id=NEW."visitId" AND "mentalHealth") THEN RAISE EXCEPTION 'Restricted result files are not supported'; END IF;
 END IF;
 IF TG_TABLE_NAME IN ('ClinicPrescription','ClinicalOrder') THEN
  IF NEW."doctorId" IS DISTINCT FROM (SELECT "doctorId" FROM "Visit" WHERE id=NEW."visitId") THEN RAISE EXCEPTION 'Responsible doctor must match visit'; END IF;
 END IF;
 IF TG_TABLE_NAME='ClinicPrescription' THEN
  IF EXISTS(SELECT 1 FROM "Visit" WHERE id=NEW."visitId" AND "completedAt" IS NOT NULL) AND NEW."finalizedAt" IS NULL THEN RAISE EXCEPTION 'Completed prescription must be frozen'; END IF;
 END IF;
 IF TG_TABLE_NAME='ClinicPrescriptionChange' THEN
  IF (NEW.kind='draft' AND EXISTS(SELECT 1 FROM "ClinicPrescription" WHERE id=NEW."prescriptionId" AND "finalizedAt" IS NOT NULL)) OR (NEW.kind='correction' AND NOT EXISTS(SELECT 1 FROM "ClinicPrescription" WHERE id=NEW."prescriptionId" AND "finalizedAt" IS NOT NULL)) THEN RAISE EXCEPTION 'Invalid prescription change kind'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clinical_guard_clinicprescription BEFORE INSERT OR UPDATE OR DELETE ON "ClinicPrescription" FOR EACH ROW EXECUTE FUNCTION guard_clinical_document();
CREATE TRIGGER clinical_guard_clinicprescriptionchange BEFORE INSERT OR UPDATE OR DELETE ON "ClinicPrescriptionChange" FOR EACH ROW EXECUTE FUNCTION guard_clinical_document();
CREATE TRIGGER clinical_guard_clinicalorder BEFORE INSERT OR UPDATE OR DELETE ON "ClinicalOrder" FOR EACH ROW EXECUTE FUNCTION guard_clinical_document();
CREATE TRIGGER clinical_guard_clinicalorderresult BEFORE INSERT OR UPDATE OR DELETE ON "ClinicalOrderResult" FOR EACH ROW EXECUTE FUNCTION guard_clinical_document();
CREATE TRIGGER clinical_guard_clinicalorderevent BEFORE INSERT OR UPDATE OR DELETE ON "ClinicalOrderEvent" FOR EACH ROW EXECUTE FUNCTION guard_clinical_document();
UPDATE "Role" SET permissions=ARRAY(SELECT DISTINCT x FROM unnest(permissions||ARRAY['prescriptions.manage','orders.manage','orders.dispatch']) x) WHERE 'clinical.manage'=ANY(permissions) AND "organizationId" IN (SELECT id FROM "Organization" WHERE system='ClinicOS');
UPDATE "Role" SET permissions=ARRAY(SELECT DISTINCT x FROM unnest(permissions||ARRAY['orders.dispatch']) x) WHERE "systemKey"='receptionist' AND 'queue.manage'=ANY(permissions) AND "organizationId" IN (SELECT id FROM "Organization" WHERE system='ClinicOS');
