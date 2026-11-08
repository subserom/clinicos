-- Additive specialist workspaces. No existing ClinicOS rows are changed.
CREATE TABLE "SystemContact" (
 "id" uuid PRIMARY KEY, "organizationId" uuid NOT NULL, "branchId" uuid NOT NULL,
 "name" text NOT NULL, "phone" text NOT NULL DEFAULT '', "kind" text NOT NULL CHECK ("kind" IN ('customer','supplier')),
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("organizationId","branchId","id"),
 FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "SystemContact_organizationId_branchId_kind_idx" ON "SystemContact"("organizationId","branchId","kind");
CREATE TABLE "PharmacyProduct" (
 "id" uuid PRIMARY KEY, "organizationId" uuid NOT NULL, "branchId" uuid NOT NULL,
 "name" text NOT NULL, "scientificName" text NOT NULL DEFAULT '', "strength" text NOT NULL DEFAULT '',
 "barcode" text NOT NULL, "unit" text NOT NULL, "price" integer NOT NULL CHECK ("price">=0),
 "lowThreshold" integer NOT NULL DEFAULT 5 CHECK ("lowThreshold">=0), "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("organizationId","branchId","id"), UNIQUE("branchId","barcode"),
 FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "PharmacyBatch" (
 "id" uuid PRIMARY KEY, "organizationId" uuid NOT NULL, "branchId" uuid NOT NULL, "productId" uuid NOT NULL,
 "batch" text NOT NULL, "expiresOn" text NOT NULL, "quantity" integer NOT NULL CHECK ("quantity">=0), "unitCost" integer NOT NULL CHECK ("unitCost">=0),
 FOREIGN KEY("organizationId","branchId","productId") REFERENCES "PharmacyProduct"("organizationId","branchId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PharmacyBatch_branchId_productId_expiresOn_idx" ON "PharmacyBatch"("branchId","productId","expiresOn");
CREATE TABLE "SystemInvoice" (
 "id" uuid PRIMARY KEY, "organizationId" uuid NOT NULL, "branchId" uuid NOT NULL, "specialty" text,
 "contactId" uuid, "kind" text NOT NULL CHECK ("kind" IN ('sale','purchase','lab')), "reference" text NOT NULL,
 "total" integer NOT NULL CHECK ("total">=0), "day" text NOT NULL, "lines" jsonb NOT NULL, "requestKey" text NOT NULL,
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("organizationId","branchId","id"), UNIQUE("branchId","requestKey"),
 FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY("organizationId","branchId","contactId") REFERENCES "SystemContact"("organizationId","branchId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "SystemInvoice_organizationId_branchId_day_idx" ON "SystemInvoice"("organizationId","branchId","day");
CREATE TABLE "SystemReceipt" (
 "id" uuid PRIMARY KEY, "organizationId" uuid NOT NULL, "branchId" uuid NOT NULL, "invoiceId" uuid NOT NULL,
 "amount" integer NOT NULL CHECK ("amount">0), "day" text NOT NULL, "requestKey" text NOT NULL,
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE("branchId","requestKey"),
 FOREIGN KEY("organizationId","branchId","invoiceId") REFERENCES "SystemInvoice"("organizationId","branchId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "LabRequest" (
 "id" uuid PRIMARY KEY, "organizationId" uuid NOT NULL, "branchId" uuid NOT NULL, "invoiceId" uuid NOT NULL UNIQUE,
 "specialty" text NOT NULL CHECK ("specialty" IN ('pathology','radiology','dental','optics')),
 "reference" text NOT NULL, "service" text NOT NULL, "status" text NOT NULL DEFAULT 'registered' CHECK ("status" IN ('registered','in_progress','review','approved','delivered')),
 "details" jsonb NOT NULL DEFAULT '{}', "version" integer NOT NULL DEFAULT 0,
 "approvedBy" uuid, "approvedAt" timestamp(3), "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("organizationId","branchId","invoiceId"),
 FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY("organizationId","branchId","invoiceId") REFERENCES "SystemInvoice"("organizationId","branchId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "LabRequest_organizationId_branchId_specialty_idx" ON "LabRequest"("organizationId","branchId","specialty");
