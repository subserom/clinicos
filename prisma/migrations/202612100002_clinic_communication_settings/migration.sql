CREATE TABLE "ClinicCommunicationSettings" (
  "branchId" UUID PRIMARY KEY,
  "organizationId" UUID NOT NULL,
  "documentTypes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  UNIQUE ("organizationId", "branchId"),
  FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
