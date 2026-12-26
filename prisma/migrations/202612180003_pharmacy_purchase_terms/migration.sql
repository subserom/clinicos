ALTER TABLE "SystemInvoice"
  ADD COLUMN "supplierReference" TEXT,
  ADD COLUMN "receivedOn" TEXT,
  ADD COLUMN "notes" TEXT;
ALTER TABLE "PharmacyInvoiceLine" ADD COLUMN "netTotal" INTEGER CHECK ("netTotal" >= 0);
ALTER TABLE "SystemContact"
  ADD COLUMN "notes" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "address" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "representative" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "alternatePhone" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "supplierType" TEXT NOT NULL DEFAULT '';
