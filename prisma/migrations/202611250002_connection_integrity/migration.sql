-- Harden new handoff history without rewriting any existing record.
CREATE FUNCTION system_invitation_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' OR OLD."usedAt" IS NOT NULL OR NEW."usedAt" IS NULL OR
 (to_jsonb(NEW)-'usedAt') IS DISTINCT FROM (to_jsonb(OLD)-'usedAt') THEN RAISE EXCEPTION 'Invitation identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER system_invitation_immutable BEFORE UPDATE OR DELETE ON "SystemConnectionInvite" FOR EACH ROW EXECUTE FUNCTION system_invitation_guard();
ALTER TABLE "SystemTransfer" ADD CONSTRAINT system_transfer_local_record CHECK(
 status NOT IN ('accepted','completed') OR (kind='lab' AND "labRequestId" IS NOT NULL) OR (kind='pharmacy' AND "targetContactId" IS NOT NULL)
), ADD CONSTRAINT system_transfer_completed_record CHECK(
 status<>'completed' OR (response IS NOT NULL AND (kind='lab' OR "targetInvoiceId" IS NOT NULL))
);
CREATE OR REPLACE FUNCTION system_transfer_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Transfer history is immutable'; END IF;
 IF OLD.status IN ('completed','rejected','cancelled') OR NEW.version<>OLD.version+1 OR
 NOT ((OLD.status='sent' AND NEW.status IN ('accepted','rejected','cancelled')) OR (OLD.status='accepted' AND NEW.status IN ('completed','cancelled')) OR (OLD.status='accepted' AND OLD.kind='pharmacy' AND NEW.status='rejected')) OR
 (OLD."labRequestId" IS NOT NULL AND NEW."labRequestId" IS DISTINCT FROM OLD."labRequestId") OR
 (OLD."targetContactId" IS NOT NULL AND NEW."targetContactId" IS DISTINCT FROM OLD."targetContactId") OR
 (OLD."targetInvoiceId" IS NOT NULL AND NEW."targetInvoiceId" IS DISTINCT FROM OLD."targetInvoiceId") OR
 (to_jsonb(NEW)-ARRAY['status','version','labRequestId','targetContactId','targetInvoiceId','response','updatedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','labRequestId','targetContactId','targetInvoiceId','response','updatedAt']) THEN RAISE EXCEPTION 'Transfer snapshot is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION system_transfer_event_scope() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM "SystemTransfer" t WHERE t.id=NEW."transferId" AND ((t."sourceOrgId"=NEW."organizationId" AND t."sourceBranchId"=NEW."branchId") OR (t."targetOrgId"=NEW."organizationId" AND t."targetBranchId"=NEW."branchId"))) THEN RAISE EXCEPTION 'Transfer event scope mismatch'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER system_transfer_event_scope BEFORE INSERT ON "SystemTransferEvent" FOR EACH ROW EXECUTE FUNCTION system_transfer_event_scope();
