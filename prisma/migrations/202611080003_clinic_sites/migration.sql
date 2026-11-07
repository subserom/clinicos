ALTER TABLE "Organization" ADD COLUMN "clinicMode" text DEFAULT 'comprehensive', ADD COLUMN "clinicVersion" integer NOT NULL DEFAULT 0;
ALTER TABLE "Organization" ADD CONSTRAINT "clinic_mode" CHECK ("clinicMode" IS NULL OR "clinicMode" IN ('comprehensive','separate'));
ALTER TABLE "Branch" ADD COLUMN "clinicActive" boolean NOT NULL DEFAULT true;
-- Existing single-site records remain in their original unified workspace. Multiple
-- existing sites remain separate, with every branch ID, permission and record intact.
UPDATE "Organization" o SET "clinicMode"='separate' WHERE o."system"='ClinicOS' AND (SELECT count(*) FROM "Branch" b WHERE b."organizationId"=o.id)>1;
