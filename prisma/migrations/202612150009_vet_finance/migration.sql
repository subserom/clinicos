-- CreateTable
CREATE TABLE "VetInvoice" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "farmId" UUID,
    "ownerName" TEXT NOT NULL,
    "clinicName" TEXT NOT NULL,
    "serial" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 0,
    "subtotalIqd" INTEGER NOT NULL,
    "discountIqd" INTEGER NOT NULL,
    "totalIqd" INTEGER NOT NULL,
    "paidIqd" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT NOT NULL,
    "createdBy" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetInvoiceLine" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "animalId" UUID,
    "animalName" TEXT,
    "sourceRef" TEXT,
    "reservedSource" TEXT,
    "category" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sort" INTEGER NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unitPriceIqd" INTEGER NOT NULL,
    "discountIqd" INTEGER NOT NULL,
    "lineTotalIqd" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,

    CONSTRAINT "VetInvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetInvoiceEntry" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "cashShiftId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amountIqd" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetInvoiceEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetInvoiceEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetInvoiceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetExpense" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "cashShiftId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amountIqd" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetCashShift" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "openingIqd" INTEGER NOT NULL,
    "openedBy" UUID NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedBy" UUID,
    "expectedCashIqd" BIGINT,
    "actualCashIqd" BIGINT,
    "differenceIqd" BIGINT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "closing" JSONB,

    CONSTRAINT "VetCashShift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetShiftCorrection" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "shiftId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "actualCashIqd" BIGINT NOT NULL,
    "expectedCashIqd" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VetShiftCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VetInvoice_organizationId_branchId_day_status_idx" ON "VetInvoice"("organizationId", "branchId", "day", "status");

-- CreateIndex
CREATE INDEX "VetInvoice_organizationId_branchId_ownerId_day_idx" ON "VetInvoice"("organizationId", "branchId", "ownerId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "VetInvoice_organizationId_branchId_id_key" ON "VetInvoice"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetInvoice_organizationId_branchId_serial_key" ON "VetInvoice"("organizationId", "branchId", "serial");

-- CreateIndex
CREATE UNIQUE INDEX "VetInvoice_organizationId_branchId_requestKey_key" ON "VetInvoice"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE INDEX "VetInvoiceLine_organizationId_branchId_invoiceId_sort_idx" ON "VetInvoiceLine"("organizationId", "branchId", "invoiceId", "sort");

-- CreateIndex
CREATE INDEX "VetInvoiceLine_organizationId_branchId_animalId_idx" ON "VetInvoiceLine"("organizationId", "branchId", "animalId");

-- CreateIndex
CREATE UNIQUE INDEX "vet_invoice_line_source_key" ON "VetInvoiceLine"("organizationId", "branchId", "reservedSource");

-- CreateIndex
CREATE INDEX "VetInvoiceEntry_organizationId_branchId_invoiceId_createdAt_idx" ON "VetInvoiceEntry"("organizationId", "branchId", "invoiceId", "createdAt");

-- CreateIndex
CREATE INDEX "VetInvoiceEntry_organizationId_branchId_day_kind_method_idx" ON "VetInvoiceEntry"("organizationId", "branchId", "day", "kind", "method");

-- CreateIndex
CREATE UNIQUE INDEX "vet_invoice_event_request_key" ON "VetInvoiceEvent"("organizationId", "branchId", "invoiceId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetInvoiceEvent_organizationId_branchId_invoiceId_version_key" ON "VetInvoiceEvent"("organizationId", "branchId", "invoiceId", "version");

-- CreateIndex
CREATE INDEX "VetExpense_organizationId_branchId_day_category_idx" ON "VetExpense"("organizationId", "branchId", "day", "category");

-- CreateIndex
CREATE UNIQUE INDEX "VetExpense_organizationId_branchId_requestKey_key" ON "VetExpense"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE INDEX "VetCashShift_organizationId_branchId_openedAt_idx" ON "VetCashShift"("organizationId", "branchId", "openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VetCashShift_organizationId_branchId_id_key" ON "VetCashShift"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetCashShift_organizationId_branchId_requestKey_key" ON "VetCashShift"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetShiftCorrection_organizationId_branchId_shiftId_requestK_key" ON "VetShiftCorrection"("organizationId", "branchId", "shiftId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetShiftCorrection_organizationId_branchId_shiftId_version_key" ON "VetShiftCorrection"("organizationId", "branchId", "shiftId", "version");

-- AddForeignKey
ALTER TABLE "VetInvoice" ADD CONSTRAINT "VetInvoice_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetInvoice" ADD CONSTRAINT "VetInvoice_organizationId_branchId_ownerId_fkey" FOREIGN KEY ("organizationId", "branchId", "ownerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetInvoice" ADD CONSTRAINT "VetInvoice_organizationId_branchId_farmId_fkey" FOREIGN KEY ("organizationId", "branchId", "farmId") REFERENCES "VetFarm"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetInvoiceLine" ADD CONSTRAINT "VetInvoiceLine_organizationId_branchId_invoiceId_fkey" FOREIGN KEY ("organizationId", "branchId", "invoiceId") REFERENCES "VetInvoice"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetInvoiceLine" ADD CONSTRAINT "VetInvoiceLine_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetInvoiceEntry" ADD CONSTRAINT "VetInvoiceEntry_organizationId_branchId_invoiceId_fkey" FOREIGN KEY ("organizationId", "branchId", "invoiceId") REFERENCES "VetInvoice"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetInvoiceEntry" ADD CONSTRAINT "VetInvoiceEntry_organizationId_branchId_cashShiftId_fkey" FOREIGN KEY ("organizationId", "branchId", "cashShiftId") REFERENCES "VetCashShift"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetInvoiceEvent" ADD CONSTRAINT "VetInvoiceEvent_organizationId_branchId_invoiceId_fkey" FOREIGN KEY ("organizationId", "branchId", "invoiceId") REFERENCES "VetInvoice"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetExpense" ADD CONSTRAINT "VetExpense_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetExpense" ADD CONSTRAINT "VetExpense_organizationId_branchId_cashShiftId_fkey" FOREIGN KEY ("organizationId", "branchId", "cashShiftId") REFERENCES "VetCashShift"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetCashShift" ADD CONSTRAINT "VetCashShift_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetShiftCorrection" ADD CONSTRAINT "VetShiftCorrection_organizationId_branchId_shiftId_fkey" FOREIGN KEY ("organizationId", "branchId", "shiftId") REFERENCES "VetCashShift"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX "vet_single_open_cash_shift" ON "VetCashShift" ("organizationId","branchId") WHERE "closedAt" IS NULL;
ALTER TABLE "VetInvoice" ADD CONSTRAINT "vet_invoice_totals"
  CHECK ("paidIqd" >= 0 AND "paidIqd" <= "totalIqd" AND "totalIqd" = "subtotalIqd" - "discountIqd");
