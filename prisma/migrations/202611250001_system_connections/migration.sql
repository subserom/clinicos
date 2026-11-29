-- Explicit owner-paired cross-tenant delivery. Existing visits/invoices/files stay untouched.
CREATE TABLE "SystemConnectionInvite" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('lab','pharmacy')), specialty TEXT NOT NULL DEFAULT '',
 "codeHash" TEXT NOT NULL UNIQUE, "requestKey" UUID NOT NULL, "createdBy" UUID NOT NULL REFERENCES "User"(id),
 "expiresAt" TIMESTAMP(3) NOT NULL, "usedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("branchId","requestKey"), FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId",id),
 CHECK((kind='pharmacy' AND specialty='') OR (kind='lab' AND specialty IN ('pathology','radiology','dental','optics')))
);
CREATE TABLE "SystemConnection" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "sourceOrgId" UUID NOT NULL, "sourceBranchId" UUID NOT NULL,
 "targetOrgId" UUID NOT NULL, "targetBranchId" UUID NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('lab','pharmacy')),
 specialty TEXT NOT NULL DEFAULT '', "invitationId" UUID NOT NULL UNIQUE REFERENCES "SystemConnectionInvite"(id),
 "requestKey" UUID NOT NULL, "requestHash" TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
 "createdBy" UUID NOT NULL REFERENCES "User"(id), "revokedBy" UUID REFERENCES "User"(id), "revokedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("sourceBranchId","requestKey"), UNIQUE(id,"sourceOrgId","sourceBranchId","targetOrgId","targetBranchId"),
 FOREIGN KEY("sourceOrgId","sourceBranchId") REFERENCES "Branch"("organizationId",id),
 FOREIGN KEY("targetOrgId","targetBranchId") REFERENCES "Branch"("organizationId",id),
 CHECK("sourceBranchId"<>"targetBranchId"),
 CHECK((kind='pharmacy' AND specialty='') OR (kind='lab' AND specialty IN ('pathology','radiology','dental','optics'))),
 CHECK((active AND "revokedAt" IS NULL AND "revokedBy" IS NULL) OR (NOT active AND "revokedAt" IS NOT NULL AND "revokedBy" IS NOT NULL))
);
CREATE UNIQUE INDEX system_connection_active_pair ON "SystemConnection"("sourceBranchId","targetBranchId",kind,specialty) WHERE active;
CREATE TABLE "SystemTransfer" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "sourceOrgId" UUID NOT NULL, "sourceBranchId" UUID NOT NULL,
 "targetOrgId" UUID NOT NULL, "targetBranchId" UUID NOT NULL, "connectionId" UUID NOT NULL,
 "patientId" UUID NOT NULL, "visitId" UUID NOT NULL, "orderId" UUID, "prescriptionId" UUID, "sourceRevision" INTEGER NOT NULL CHECK("sourceRevision">=0),
 reference TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('lab','pharmacy')), specialty TEXT NOT NULL DEFAULT '', payload JSONB NOT NULL,
 status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('sent','accepted','completed','rejected','cancelled')), version INTEGER NOT NULL DEFAULT 0,
 "labRequestId" UUID UNIQUE, "targetContactId" UUID, "targetInvoiceId" UUID UNIQUE, response JSONB,
 "requestKey" UUID NOT NULL, "requestHash" TEXT NOT NULL, "createdBy" UUID NOT NULL REFERENCES "User"(id),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("sourceBranchId","requestKey"),
 FOREIGN KEY("connectionId","sourceOrgId","sourceBranchId","targetOrgId","targetBranchId") REFERENCES "SystemConnection"(id,"sourceOrgId","sourceBranchId","targetOrgId","targetBranchId"),
 FOREIGN KEY("sourceOrgId","sourceBranchId","visitId","patientId","orderId") REFERENCES "ClinicalOrder"("organizationId","branchId","visitId","patientId",id),
 FOREIGN KEY("sourceOrgId","sourceBranchId","visitId","patientId","prescriptionId") REFERENCES "ClinicPrescription"("organizationId","branchId","visitId","patientId",id),
 FOREIGN KEY("targetOrgId","targetBranchId",specialty,"labRequestId") REFERENCES "LabRequest"("organizationId","branchId",specialty,id),
 FOREIGN KEY("targetOrgId","targetBranchId","targetContactId") REFERENCES "SystemContact"("organizationId","branchId",id),
 FOREIGN KEY("targetOrgId","targetBranchId","targetInvoiceId") REFERENCES "SystemInvoice"("organizationId","branchId",id),
 CHECK((kind='lab' AND "orderId" IS NOT NULL AND "prescriptionId" IS NULL) OR (kind='pharmacy' AND "orderId" IS NULL AND "prescriptionId" IS NOT NULL))
);
CREATE UNIQUE INDEX system_transfer_active_order ON "SystemTransfer"("orderId") WHERE "orderId" IS NOT NULL AND status NOT IN ('rejected','cancelled');
CREATE UNIQUE INDEX system_transfer_active_prescription ON "SystemTransfer"("prescriptionId","sourceRevision") WHERE "prescriptionId" IS NOT NULL AND status NOT IN ('rejected','cancelled');
CREATE INDEX "SystemTransfer_sourceOrgId_sourceBranchId_visitId_idx" ON "SystemTransfer"("sourceOrgId","sourceBranchId","visitId");
CREATE INDEX "SystemTransfer_targetOrgId_targetBranchId_specialty_idx" ON "SystemTransfer"("targetOrgId","targetBranchId",specialty);
CREATE TABLE "SystemTransferEvent" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL,
 "transferId" UUID NOT NULL REFERENCES "SystemTransfer"(id), "actorId" UUID NOT NULL REFERENCES "User"(id), action TEXT NOT NULL,
 "requestKey" UUID NOT NULL, "requestHash" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("transferId","requestKey"), FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId",id)
);
CREATE TRIGGER system_transfer_event_immutable BEFORE UPDATE OR DELETE ON "SystemTransferEvent" FOR EACH ROW EXECUTE FUNCTION pharmacy_history_immutable();
CREATE FUNCTION system_connection_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Connection history is immutable'; END IF;
 IF NOT OLD.active OR NEW.active OR (to_jsonb(NEW)-ARRAY['active','revokedBy','revokedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['active','revokedBy','revokedAt']) THEN RAISE EXCEPTION 'Connection identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER system_connection_immutable BEFORE UPDATE OR DELETE ON "SystemConnection" FOR EACH ROW EXECUTE FUNCTION system_connection_guard();
CREATE FUNCTION system_transfer_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Transfer history is immutable'; END IF;
 IF OLD.status IN ('completed','rejected','cancelled') OR NEW.version<>OLD.version+1 OR
 (to_jsonb(NEW)-ARRAY['status','version','labRequestId','targetContactId','targetInvoiceId','response','updatedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','labRequestId','targetContactId','targetInvoiceId','response','updatedAt']) THEN RAISE EXCEPTION 'Transfer snapshot is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER system_transfer_immutable BEFORE UPDATE OR DELETE ON "SystemTransfer" FOR EACH ROW EXECUTE FUNCTION system_transfer_guard();
