ALTER TABLE "PharmacyBranchSettings"
    ADD COLUMN "prescriptionTemplateName" TEXT,
    ADD COLUMN "prescriptionTemplateFile" BYTEA,
    ADD CONSTRAINT "PharmacyBranchSettings_prescription_template_check"
        CHECK (("prescriptionTemplateName" IS NULL) = ("prescriptionTemplateFile" IS NULL));
