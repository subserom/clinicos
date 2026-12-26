CREATE TABLE "PharmacyOperationDraft" (
  "id" UUID PRIMARY KEY,
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('count', 'purchase')),
  "actorId" UUID NOT NULL,
  "payload" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0 CHECK ("version" >= 0),
  "finalizedId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PharmacyOperationDraft_branch_fkey" FOREIGN KEY ("organizationId", "branchId")
    REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PharmacyOperationDraft_scope_idx"
  ON "PharmacyOperationDraft"("organizationId", "branchId", "kind", "finalizedId", "updatedAt");
