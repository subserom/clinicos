-- Held baskets are drafts: no stock movement, receipt, or invoice until checkout.
CREATE TABLE "PharmacyHeldSale" (
  "id" UUID PRIMARY KEY,
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "contactId" UUID,
  "actorId" UUID NOT NULL,
  "lines" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PharmacyHeldSale_branch_fkey" FOREIGN KEY ("organizationId", "branchId")
    REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyHeldSale_actor_fkey" FOREIGN KEY ("actorId")
    REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyHeldSale_contact_fkey" FOREIGN KEY ("organizationId", "branchId", "contactId")
    REFERENCES "SystemContact"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PharmacyHeldSale_organizationId_branchId_id_key"
  ON "PharmacyHeldSale"("organizationId", "branchId", "id");
CREATE INDEX "PharmacyHeldSale_organizationId_branchId_createdAt_idx"
  ON "PharmacyHeldSale"("organizationId", "branchId", "createdAt");
