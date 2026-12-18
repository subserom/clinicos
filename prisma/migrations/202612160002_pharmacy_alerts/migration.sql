ALTER TABLE "PharmacyBranchSettings"
    ADD COLUMN "lowStockAlerts" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "expiryAlertDays" INTEGER NOT NULL DEFAULT 90,
    ADD CONSTRAINT "PharmacyBranchSettings_expiryAlertDays_check"
        CHECK ("expiryAlertDays" BETWEEN 0 AND 365);

CREATE TABLE "PharmacyAlertState" (
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    CONSTRAINT "PharmacyAlertState_pkey" PRIMARY KEY ("organizationId", "branchId", "userId", "key"),
    CONSTRAINT "PharmacyAlertState_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId")
        REFERENCES "Branch" ("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
