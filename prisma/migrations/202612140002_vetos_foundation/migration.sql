ALTER TABLE "Organization"
  DROP CONSTRAINT "organization_system",
  ADD CONSTRAINT "organization_system"
    CHECK ("system" IN ('ClinicOS', 'ClinicOS+', 'PharmaOS', 'LabOS', 'VetOS'));

CREATE TABLE "VetClinicProfile" (
  "branchId" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "doctorName" TEXT NOT NULL,
  "governorate" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "whatsapp" TEXT NOT NULL,
  "clinicType" TEXT NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Baghdad',
  "locale" TEXT NOT NULL DEFAULT 'ar',
  "theme" TEXT NOT NULL DEFAULT 'device',
  "version" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "VetClinicProfile_pkey" PRIMARY KEY ("branchId"),
  CONSTRAINT "VetClinicProfile_clinicType_check"
    CHECK ("clinicType" IN ('pets', 'livestock', 'equine', 'avian', 'general', 'other')),
  CONSTRAINT "VetClinicProfile_locale_check" CHECK ("locale" IN ('ar', 'en')),
  CONSTRAINT "VetClinicProfile_theme_check"
    CHECK ("theme" IN ('device', 'light', 'dark', 'glass', 'glass-dark')),
  CONSTRAINT "VetClinicProfile_organizationId_branchId_fkey"
    FOREIGN KEY ("organizationId", "branchId")
    REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "VetClinicProfile_organizationId_branchId_key" ON "VetClinicProfile" ("organizationId", "branchId");
