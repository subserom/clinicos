-- CreateTable
CREATE TABLE "VetStockItem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "manufacturer" TEXT NOT NULL,
    "storage" TEXT NOT NULL,
    "refrigerated" BOOLEAN NOT NULL,
    "reorderLevel" DECIMAL(16,6) NOT NULL,
    "saleIqd" INTEGER NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,

    CONSTRAINT "VetStockItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetStockLot" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "lot" TEXT NOT NULL,
    "manufactureDay" TEXT,
    "expiry" TEXT,
    "location" TEXT NOT NULL,
    "onHand" DECIMAL(16,6) NOT NULL,

    CONSTRAINT "VetStockLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetStockMovement" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "sourceKey" TEXT,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unitCostIqd" INTEGER,
    "returnOfId" TEXT,

    CONSTRAINT "VetStockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetStockAllocation" (
    "movementId" UUID NOT NULL,
    "lotId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "delta" DECIMAL(16,6) NOT NULL,

    CONSTRAINT "VetStockAllocation_pkey" PRIMARY KEY ("movementId","lotId")
);

-- CreateIndex
CREATE INDEX "VetStockItem_organizationId_branchId_name_idx" ON "VetStockItem"("organizationId", "branchId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockItem_organizationId_branchId_id_key" ON "VetStockItem"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockItem_organizationId_branchId_sku_key" ON "VetStockItem"("organizationId", "branchId", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockItem_organizationId_branchId_barcode_key" ON "VetStockItem"("organizationId", "branchId", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockItem_organizationId_branchId_requestKey_key" ON "VetStockItem"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE INDEX "VetStockLot_organizationId_branchId_itemId_expiry_idx" ON "VetStockLot"("organizationId", "branchId", "itemId", "expiry");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockLot_organizationId_branchId_itemId_id_key" ON "VetStockLot"("organizationId", "branchId", "itemId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockLot_organizationId_branchId_itemId_lot_key" ON "VetStockLot"("organizationId", "branchId", "itemId", "lot");

-- CreateIndex
CREATE INDEX "VetStockMovement_organizationId_branchId_itemId_createdAt_idx" ON "VetStockMovement"("organizationId", "branchId", "itemId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockMovement_organizationId_branchId_itemId_id_key" ON "VetStockMovement"("organizationId", "branchId", "itemId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockMovement_organizationId_branchId_requestKey_key" ON "VetStockMovement"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockMovement_organizationId_branchId_sourceKey_key" ON "VetStockMovement"("organizationId", "branchId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "VetStockMovement_organizationId_branchId_returnOfId_key" ON "VetStockMovement"("organizationId", "branchId", "returnOfId");

-- AddForeignKey
ALTER TABLE "VetStockItem" ADD CONSTRAINT "VetStockItem_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetStockLot" ADD CONSTRAINT "VetStockLot_organizationId_branchId_itemId_fkey" FOREIGN KEY ("organizationId", "branchId", "itemId") REFERENCES "VetStockItem"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetStockMovement" ADD CONSTRAINT "VetStockMovement_organizationId_branchId_itemId_fkey" FOREIGN KEY ("organizationId", "branchId", "itemId") REFERENCES "VetStockItem"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetStockAllocation" ADD CONSTRAINT "VetStockAllocation_organizationId_branchId_itemId_movement_fkey" FOREIGN KEY ("organizationId", "branchId", "itemId", "movementId") REFERENCES "VetStockMovement"("organizationId", "branchId", "itemId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetStockAllocation" ADD CONSTRAINT "VetStockAllocation_organizationId_branchId_itemId_lotId_fkey" FOREIGN KEY ("organizationId", "branchId", "itemId", "lotId") REFERENCES "VetStockLot"("organizationId", "branchId", "itemId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "VetStockLot" ADD CONSTRAINT "vet_stock_lot_nonnegative" CHECK ("onHand" >= 0);
