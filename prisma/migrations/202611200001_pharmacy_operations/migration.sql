-- Preserve all historical invoices/batches/receipts; no inferred historical allocations.
ALTER TABLE "PharmacyProduct" ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE, ADD COLUMN version INTEGER NOT NULL DEFAULT 0, ADD COLUMN units JSONB NOT NULL DEFAULT '[]';
CREATE UNIQUE INDEX "PharmacyBatch_organizationId_branchId_id_key" ON "PharmacyBatch"("organizationId","branchId",id);
CREATE TABLE "PharmacyShift" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, "userId" UUID NOT NULL REFERENCES "User"(id),
 "openingCash" INTEGER NOT NULL CHECK("openingCash" BETWEEN 0 AND 1000000000), "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "closedAt" TIMESTAMP(3),
 "expectedCash" INTEGER, "countedCash" INTEGER, difference INTEGER, note TEXT NOT NULL DEFAULT '', "requestKey" UUID NOT NULL,
 UNIQUE("branchId","requestKey"), UNIQUE("organizationId","branchId",id),
 FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId",id),
 CHECK (("closedAt" IS NULL AND "expectedCash" IS NULL AND "countedCash" IS NULL AND difference IS NULL) OR ("closedAt" IS NOT NULL AND "expectedCash" IS NOT NULL AND "countedCash" IS NOT NULL AND difference="countedCash"-"expectedCash"))
);
CREATE UNIQUE INDEX pharmacy_one_open_shift ON "PharmacyShift"("branchId","userId") WHERE "closedAt" IS NULL;
ALTER TABLE "SystemReceipt" ADD COLUMN method TEXT CHECK(method IN ('cash','card','transfer')), ADD COLUMN "actorId" UUID REFERENCES "User"(id), ADD COLUMN "shiftId" UUID;
ALTER TABLE "SystemReceipt" ADD FOREIGN KEY("organizationId","branchId","shiftId") REFERENCES "PharmacyShift"("organizationId","branchId",id);
CREATE TABLE "PharmacyInvoiceLine" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, "invoiceId" UUID NOT NULL, "productId" UUID NOT NULL,
 position INTEGER NOT NULL CHECK(position>=0), quantity INTEGER NOT NULL CHECK(quantity>0), "unitLabel" TEXT NOT NULL, factor INTEGER NOT NULL CHECK(factor>0), "unitPrice" INTEGER NOT NULL CHECK("unitPrice">=0), cost INTEGER NOT NULL CHECK(cost>=0), allocations JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("invoiceId",position), UNIQUE("organizationId","branchId",id),
 FOREIGN KEY("organizationId","branchId","invoiceId") REFERENCES "SystemInvoice"("organizationId","branchId",id),
 FOREIGN KEY("organizationId","branchId","productId") REFERENCES "PharmacyProduct"("organizationId","branchId",id)
);
CREATE TABLE "PharmacyReturn" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, "invoiceId" UUID NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('sale','purchase')), total INTEGER NOT NULL CHECK(total>=0), refunded INTEGER NOT NULL CHECK(refunded>=0 AND refunded<=total), "recoveredCost" INTEGER NOT NULL CHECK("recoveredCost">=0), disposition TEXT NOT NULL CHECK(disposition IN ('restock','discard')),
 day TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN ('cash','card','transfer')), reason TEXT NOT NULL, lines JSONB NOT NULL,
 "actorId" UUID NOT NULL REFERENCES "User"(id), "shiftId" UUID, "requestKey" UUID NOT NULL, "requestHash" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("branchId","requestKey"), FOREIGN KEY("organizationId","branchId","invoiceId") REFERENCES "SystemInvoice"("organizationId","branchId",id), FOREIGN KEY("organizationId","branchId","shiftId") REFERENCES "PharmacyShift"("organizationId","branchId",id)
);
CREATE TABLE "PharmacyMovement" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, "productId" UUID NOT NULL, "batchId" UUID NOT NULL,
 quantity INTEGER NOT NULL, "balanceAfter" INTEGER NOT NULL CHECK("balanceAfter">=0), kind TEXT NOT NULL CHECK(kind IN ('purchase','sale','sale_return','purchase_return','count')), reason TEXT NOT NULL,
 "sourceId" UUID, "actorId" UUID NOT NULL REFERENCES "User"(id), "unitCost" INTEGER NOT NULL CHECK("unitCost">=0), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY("organizationId","branchId","productId") REFERENCES "PharmacyProduct"("organizationId","branchId",id), FOREIGN KEY("organizationId","branchId","batchId") REFERENCES "PharmacyBatch"("organizationId","branchId",id)
);
CREATE INDEX "PharmacyMovement_branchId_createdAt_idx" ON "PharmacyMovement"("branchId","createdAt");
CREATE TABLE "PharmacyCount" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, reason TEXT NOT NULL, lines JSONB NOT NULL,
 "actorId" UUID NOT NULL REFERENCES "User"(id), "requestKey" UUID NOT NULL, "requestHash" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("branchId","requestKey"), FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId",id)
);
CREATE TABLE "SystemExpense" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, specialty TEXT, description TEXT NOT NULL, category TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), "dueOn" TEXT NOT NULL, "actorId" UUID NOT NULL REFERENCES "User"(id), "requestKey" UUID NOT NULL, "requestHash" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("branchId","requestKey"), UNIQUE("organizationId","branchId",id), FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId",id)
);
CREATE TABLE "SystemExpensePayment" (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, "expenseId" UUID NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), "paidOn" TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN ('cash','card','transfer')), "actorId" UUID NOT NULL REFERENCES "User"(id), "shiftId" UUID,
 "requestKey" UUID NOT NULL, "requestHash" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("branchId","requestKey"), FOREIGN KEY("organizationId","branchId","expenseId") REFERENCES "SystemExpense"("organizationId","branchId",id), FOREIGN KEY("organizationId","branchId","shiftId") REFERENCES "PharmacyShift"("organizationId","branchId",id)
);
CREATE FUNCTION pharmacy_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Operational history is immutable'; END $$;
CREATE TRIGGER pharmacy_line_immutable BEFORE UPDATE OR DELETE ON "PharmacyInvoiceLine" FOR EACH ROW EXECUTE FUNCTION pharmacy_history_immutable();
CREATE TRIGGER pharmacy_return_immutable BEFORE UPDATE OR DELETE ON "PharmacyReturn" FOR EACH ROW EXECUTE FUNCTION pharmacy_history_immutable();
CREATE TRIGGER pharmacy_movement_immutable BEFORE UPDATE OR DELETE ON "PharmacyMovement" FOR EACH ROW EXECUTE FUNCTION pharmacy_history_immutable();
CREATE TRIGGER pharmacy_count_immutable BEFORE UPDATE OR DELETE ON "PharmacyCount" FOR EACH ROW EXECUTE FUNCTION pharmacy_history_immutable();
CREATE TRIGGER system_expense_immutable BEFORE UPDATE OR DELETE ON "SystemExpense" FOR EACH ROW EXECUTE FUNCTION pharmacy_history_immutable();
CREATE TRIGGER system_expense_payment_immutable BEFORE UPDATE OR DELETE ON "SystemExpensePayment" FOR EACH ROW EXECUTE FUNCTION pharmacy_history_immutable();
CREATE FUNCTION pharmacy_shift_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Shift history cannot be deleted'; END IF;
 IF OLD."closedAt" IS NOT NULL OR (NEW.id,NEW."organizationId",NEW."branchId",NEW."userId",NEW."openingCash",NEW."openedAt",NEW."requestKey") IS DISTINCT FROM (OLD.id,OLD."organizationId",OLD."branchId",OLD."userId",OLD."openingCash",OLD."openedAt",OLD."requestKey") THEN RAISE EXCEPTION 'Shift identity/closure is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pharmacy_shift_history BEFORE UPDATE OR DELETE ON "PharmacyShift" FOR EACH ROW EXECUTE FUNCTION pharmacy_shift_guard();
