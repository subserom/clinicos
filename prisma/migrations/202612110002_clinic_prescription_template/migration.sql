CREATE TABLE "ClinicPrescriptionTemplate" (
  "branchId" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "file" BYTEA NOT NULL,
  CONSTRAINT "ClinicPrescriptionTemplate_pkey" PRIMARY KEY ("branchId"),
  CONSTRAINT "ClinicPrescriptionTemplate_organizationId_branchId_fkey"
    FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ClinicPrescriptionTemplate_organizationId_branchId_key"
  ON "ClinicPrescriptionTemplate"("organizationId", "branchId");
