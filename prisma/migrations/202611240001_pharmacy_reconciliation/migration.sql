-- Add owner-attested historical mappings; never rewrite invoices, receipts, or stock.
CREATE TABLE "PharmacyReconciliation" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "invoiceId" UUID NOT NULL UNIQUE,
  "actorId" UUID NOT NULL REFERENCES "User"(id),
  "sourceReference" TEXT NOT NULL CHECK(length("sourceReference") BETWEEN 3 AND 200),
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 3 AND 500),
  "previewHash" TEXT NOT NULL CHECK("previewHash" ~ '^[a-f0-9]{64}$'),
  "requestKey" UUID NOT NULL,
  "requestHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE("branchId","requestKey"),
  FOREIGN KEY("organizationId","branchId","invoiceId") REFERENCES "SystemInvoice"("organizationId","branchId",id)
);
CREATE TRIGGER pharmacy_reconciliation_immutable BEFORE UPDATE OR DELETE ON "PharmacyReconciliation"
FOR EACH ROW EXECUTE FUNCTION pharmacy_history_immutable();
