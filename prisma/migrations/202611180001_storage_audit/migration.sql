-- Additive: legacy bytes and audit history are neither rewritten nor deleted.
ALTER TABLE "ClinicalAttachment" ALTER COLUMN "contentBase64" DROP NOT NULL;
ALTER TABLE "ClinicalAttachment" ADD COLUMN "storageKind" TEXT NOT NULL DEFAULT 'legacy', ADD COLUMN "storageKey" TEXT, ADD COLUMN "byteSize" INTEGER, ADD COLUMN sha256 TEXT, ADD COLUMN "requestKey" UUID;
ALTER TABLE "ClinicalAttachment" ADD CONSTRAINT attachment_storage_shape CHECK (
 ("storageKind"='legacy' AND "contentBase64" IS NOT NULL AND "storageKey" IS NULL) OR
 ("storageKind" IN ('local','s3') AND "contentBase64" IS NULL AND "storageKey" IS NOT NULL AND "byteSize" IS NOT NULL AND sha256 IS NOT NULL AND "byteSize">0 AND "byteSize"<=18000 AND length(sha256)=64)
);
CREATE UNIQUE INDEX "ClinicalAttachment_storageKey_key" ON "ClinicalAttachment"("storageKey");
CREATE UNIQUE INDEX "ClinicalAttachment_branchId_requestKey_key" ON "ClinicalAttachment"("branchId","requestKey");
ALTER TABLE "AuditLog" ADD COLUMN "branchId" UUID, ADD COLUMN outcome TEXT NOT NULL DEFAULT 'success' CHECK(outcome IN ('success','failure','denied'));
ALTER TABLE "AuditLog" ADD CONSTRAINT audit_scoped_branch FOREIGN KEY("organizationId","branchId") REFERENCES "Branch"("organizationId",id) ON DELETE RESTRICT;
CREATE INDEX "AuditLog_organizationId_branchId_createdAt_idx" ON "AuditLog"("organizationId","branchId","createdAt");
