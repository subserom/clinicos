CREATE TABLE "PharmacyBranchSettings" (
    "branchId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "logo" TEXT NOT NULL DEFAULT '',
    "shareDocuments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    CONSTRAINT "PharmacyBranchSettings_pkey" PRIMARY KEY ("branchId"),
    CONSTRAINT "PharmacyBranchSettings_organizationId_branchId_key" UNIQUE ("organizationId", "branchId"),
    CONSTRAINT "PharmacyBranchSettings_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId")
        REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
