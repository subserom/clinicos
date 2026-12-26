ALTER TABLE "PharmacyProduct"
  ADD COLUMN "category" TEXT NOT NULL DEFAULT 'medicine',
  ADD COLUMN "form" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "size" TEXT NOT NULL DEFAULT '';
ALTER TABLE "PharmacyBatch" ADD COLUMN "costKnown" BOOLEAN NOT NULL DEFAULT true;
CREATE TABLE "PharmacyStockIntake" (
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "requestKey" UUID NOT NULL,
  "requestHash" TEXT NOT NULL,
  "invoiceId" UUID,
  CONSTRAINT "PharmacyStockIntake_pkey" PRIMARY KEY ("branchId", "requestKey"),
  CONSTRAINT "PharmacyStockIntake_organizationId_branchId_fkey"
    FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
ALTER TABLE "PharmacyMovement" DROP CONSTRAINT "PharmacyMovement_kind_check";
ALTER TABLE "PharmacyMovement" ADD CONSTRAINT "PharmacyMovement_kind_check"
  CHECK (kind IN ('purchase', 'sale', 'sale_return', 'purchase_return', 'count', 'opening'));
