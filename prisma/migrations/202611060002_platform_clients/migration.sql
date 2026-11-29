ALTER TABLE "Organization" ADD COLUMN "clientType" TEXT;
ALTER TABLE "Organization" ADD COLUMN "specialty" TEXT;
ALTER TABLE "Organization" ADD COLUMN "ownerAccountId" UUID;
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_ownerAccountId_fkey" FOREIGN KEY ("ownerAccountId") REFERENCES "User"("id") ON DELETE RESTRICT;
CREATE INDEX "Organization_clientType_createdAt_idx" ON "Organization"("clientType", "createdAt");
