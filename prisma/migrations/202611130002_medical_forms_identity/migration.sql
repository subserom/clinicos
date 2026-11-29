-- Explicit compound uniqueness for Prisma's scoped one-to-one relation; IDs and rows unchanged.
CREATE UNIQUE INDEX "VisitMedicalForm_organizationId_branchId_visitId_key" ON "VisitMedicalForm"("organizationId","branchId","visitId");
CREATE FUNCTION protect_medical_assignment_identity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (NEW.id,NEW."organizationId",NEW."branchId",NEW."templateId") IS DISTINCT FROM (OLD.id,OLD."organizationId",OLD."branchId",OLD."templateId") THEN RAISE EXCEPTION 'Medical assignment identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER medical_assignment_identity BEFORE UPDATE ON "MedicalFormAssignment" FOR EACH ROW EXECUTE FUNCTION protect_medical_assignment_identity();
