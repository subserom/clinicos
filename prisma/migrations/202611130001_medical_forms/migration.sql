
-- Additive forms schema. Visit's clinical columns and all original records remain unchanged.
CREATE TABLE "MedicalFormTemplate" (
 "id" UUID PRIMARY KEY, "organizationId" UUID, "branchId" UUID,
 "builtInKey" TEXT UNIQUE, "name" TEXT NOT NULL, "createdBy" UUID,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("organizationId","branchId") REFERENCES "Branch"("organizationId","id") ON DELETE RESTRICT,
 CHECK (("builtInKey" IS NOT NULL AND "organizationId" IS NULL AND "branchId" IS NULL) OR ("builtInKey" IS NULL AND "organizationId" IS NOT NULL AND "branchId" IS NOT NULL))
);
CREATE INDEX ON "MedicalFormTemplate"("organizationId","branchId");
CREATE TABLE "MedicalFormVersion" (
 "id" UUID PRIMARY KEY, "templateId" UUID NOT NULL REFERENCES "MedicalFormTemplate"("id") ON DELETE RESTRICT,
 "number" INTEGER NOT NULL CHECK ("number">0), "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft','published')),
 "definition" JSONB NOT NULL, "revision" INTEGER NOT NULL DEFAULT 0, "createdBy" UUID, "publishedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE ("templateId","number"), UNIQUE ("templateId","id"), CHECK (("status"='published')=("publishedAt" IS NOT NULL))
);
CREATE TABLE "MedicalFormAssignment" (
 "id" UUID PRIMARY KEY, "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL,
 "templateId" UUID NOT NULL, "versionId" UUID NOT NULL, "specialty" TEXT, "doctorId" UUID REFERENCES "User"("id") ON DELETE RESTRICT,
 "active" BOOLEAN NOT NULL DEFAULT true, "revision" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("organizationId","branchId") REFERENCES "Branch"("organizationId","id") ON DELETE RESTRICT,
 FOREIGN KEY ("templateId","versionId") REFERENCES "MedicalFormVersion"("templateId","id") ON DELETE RESTRICT,
 UNIQUE ("organizationId","branchId","id")
);
CREATE INDEX ON "MedicalFormAssignment"("organizationId","branchId","doctorId");
CREATE UNIQUE INDEX "Visit_organizationId_branchId_id_key" ON "Visit"("organizationId","branchId","id");
CREATE TABLE "VisitMedicalForm" (
 "id" UUID PRIMARY KEY, "organizationId" UUID NOT NULL,"branchId" UUID NOT NULL,"visitId" UUID NOT NULL UNIQUE,
 "templateId" UUID NOT NULL REFERENCES "MedicalFormTemplate"("id") ON DELETE RESTRICT,"versionId" UUID NOT NULL,"assignmentId" UUID,
 "definitionSnapshot" JSONB NOT NULL,"values" JSONB NOT NULL,"revision" INTEGER NOT NULL DEFAULT 0,"updatedBy" UUID,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("organizationId","branchId","visitId") REFERENCES "Visit"("organizationId","branchId","id") ON DELETE RESTRICT,
 FOREIGN KEY ("templateId","versionId") REFERENCES "MedicalFormVersion"("templateId","id") ON DELETE RESTRICT,
 FOREIGN KEY ("organizationId","branchId","assignmentId") REFERENCES "MedicalFormAssignment"("organizationId","branchId","id") ON DELETE RESTRICT
);
CREATE INDEX ON "VisitMedicalForm"("organizationId","branchId");
INSERT INTO "MedicalFormTemplate" ("id","builtInKey","name") VALUES ('00000000-0000-4000-8000-000000000101','general-v1','النموذج الطبي العام');
INSERT INTO "MedicalFormVersion" ("id","templateId","number","status","definition","publishedAt") VALUES ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000101',1,'published','{"schemaVersion":1,"title":"النموذج الطبي العام","fields":[{"id":"reason","label":"سبب الزيارة","required":false,"legacyKey":"reason","type":"long_text","maxLength":4000},{"id":"examination","label":"الفحص","required":false,"legacyKey":"examination","type":"long_text","maxLength":4000},{"id":"diagnosis","label":"التشخيص","required":false,"legacyKey":"diagnosis","type":"long_text","maxLength":4000},{"id":"plan","label":"الخطة العلاجية","required":false,"legacyKey":"plan","type":"long_text","maxLength":4000},{"id":"prescription","label":"الوصفة","required":false,"legacyKey":"prescription","type":"long_text","maxLength":4000},{"id":"followUpPeriod","label":"المتابعة","required":false,"legacyKey":"followUpPeriod","type":"long_text","maxLength":4000},{"id":"followUpDay","label":"تاريخ المتابعة","required":false,"legacyKey":"followUpDay","type":"date"}]}'::jsonb,CURRENT_TIMESTAMP);
-- Copy existing clinical content into a stable compatibility snapshot; no Visit row is changed.
INSERT INTO "VisitMedicalForm" ("id","organizationId","branchId","visitId","templateId","versionId","definitionSnapshot","values","createdAt","updatedAt")
SELECT v."id",v."organizationId",v."branchId",v."id",'00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000102','{"schemaVersion":1,"title":"النموذج الطبي العام","fields":[{"id":"reason","label":"سبب الزيارة","required":false,"legacyKey":"reason","type":"long_text","maxLength":4000},{"id":"examination","label":"الفحص","required":false,"legacyKey":"examination","type":"long_text","maxLength":4000},{"id":"diagnosis","label":"التشخيص","required":false,"legacyKey":"diagnosis","type":"long_text","maxLength":4000},{"id":"plan","label":"الخطة العلاجية","required":false,"legacyKey":"plan","type":"long_text","maxLength":4000},{"id":"prescription","label":"الوصفة","required":false,"legacyKey":"prescription","type":"long_text","maxLength":4000},{"id":"followUpPeriod","label":"المتابعة","required":false,"legacyKey":"followUpPeriod","type":"long_text","maxLength":4000},{"id":"followUpDay","label":"تاريخ المتابعة","required":false,"legacyKey":"followUpDay","type":"date"}]}'::jsonb,
 jsonb_build_object('reason',v."reason",'examination',v."examination",'diagnosis',v."diagnosis",'plan',v."plan",'prescription',v."prescription",'followUpPeriod',v."followUpPeriod",'followUpDay',v."followUpDay"),v."createdAt",v."updatedAt" FROM "Visit" v;
UPDATE "Role" SET "permissions"=ARRAY(SELECT DISTINCT x FROM unnest("permissions" || ARRAY['forms.view','forms.use']) x) WHERE 'clinical.manage'=ANY("permissions");
UPDATE "Role" SET "permissions"=ARRAY(SELECT DISTINCT x FROM unnest("permissions" || ARRAY['forms.view','forms.use','forms.edit','forms.publish']) x) WHERE "systemKey"='owner' AND 'clinical.manage'=ANY("permissions");
CREATE FUNCTION protect_medical_template() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF OLD."builtInKey" IS NOT NULL OR EXISTS(SELECT 1 FROM "MedicalFormVersion" WHERE "templateId"=OLD.id AND status='published') THEN RAISE EXCEPTION 'Published medical template is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER medical_template_immutable BEFORE UPDATE OR DELETE ON "MedicalFormTemplate" FOR EACH ROW EXECUTE FUNCTION protect_medical_template();
CREATE FUNCTION protect_medical_version() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' THEN
  IF EXISTS(SELECT 1 FROM "MedicalFormTemplate" WHERE id=NEW."templateId" AND "builtInKey" IS NOT NULL) THEN RAISE EXCEPTION 'Built-in versions are immutable'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status='published' OR EXISTS(SELECT 1 FROM "MedicalFormTemplate" WHERE id=OLD."templateId" AND "builtInKey" IS NOT NULL) THEN RAISE EXCEPTION 'Published medical version is immutable'; END IF;
 IF TG_OP='UPDATE' AND (NEW.id,NEW."templateId",NEW.number) IS DISTINCT FROM (OLD.id,OLD."templateId",OLD.number) THEN RAISE EXCEPTION 'Version identity is immutable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER medical_version_immutable BEFORE INSERT OR UPDATE OR DELETE ON "MedicalFormVersion" FOR EACH ROW EXECUTE FUNCTION protect_medical_version();
CREATE FUNCTION check_medical_binding() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE t "MedicalFormTemplate"; v "MedicalFormVersion"; BEGIN
 SELECT * INTO t FROM "MedicalFormTemplate" WHERE id=NEW."templateId";
 SELECT * INTO v FROM "MedicalFormVersion" WHERE id=NEW."versionId" AND "templateId"=NEW."templateId";
 IF v.status IS DISTINCT FROM 'published' OR (t."builtInKey" IS NULL AND (t."organizationId",t."branchId") IS DISTINCT FROM (NEW."organizationId",NEW."branchId")) THEN RAISE EXCEPTION 'Invalid form scope or version'; END IF;
 IF TG_TABLE_NAME='VisitMedicalForm' THEN
  IF TG_OP='INSERT' AND NEW."definitionSnapshot" IS DISTINCT FROM v.definition THEN RAISE EXCEPTION 'Snapshot must match published version'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER medical_assignment_scope BEFORE INSERT OR UPDATE ON "MedicalFormAssignment" FOR EACH ROW EXECUTE FUNCTION check_medical_binding();
CREATE TRIGGER medical_answer_scope BEFORE INSERT OR UPDATE ON "VisitMedicalForm" FOR EACH ROW EXECUTE FUNCTION check_medical_binding();
CREATE FUNCTION protect_medical_answers() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Medical form records cannot be deleted'; END IF;
 IF (NEW.id,NEW."organizationId",NEW."branchId",NEW."visitId",NEW."templateId",NEW."versionId",NEW."assignmentId",NEW."definitionSnapshot") IS DISTINCT FROM (OLD.id,OLD."organizationId",OLD."branchId",OLD."visitId",OLD."templateId",OLD."versionId",OLD."assignmentId",OLD."definitionSnapshot") THEN RAISE EXCEPTION 'Medical form snapshot is immutable'; END IF;
 IF EXISTS(SELECT 1 FROM "Visit" WHERE id=OLD."visitId" AND "completedAt" IS NOT NULL) THEN RAISE EXCEPTION 'Completed medical form answers are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER medical_answers_immutable BEFORE UPDATE OR DELETE ON "VisitMedicalForm" FOR EACH ROW EXECUTE FUNCTION protect_medical_answers();
