-- Widen only; preserve every legacy byte, object reference and clinical link.
ALTER TABLE "ClinicalAttachment" DROP CONSTRAINT attachment_storage_shape;
ALTER TABLE "ClinicalAttachment" ADD CONSTRAINT attachment_storage_shape CHECK (
 ("storageKind"='legacy' AND "contentBase64" IS NOT NULL AND "storageKey" IS NULL) OR
 ("storageKind" IN ('local','s3') AND "contentBase64" IS NULL AND "storageKey" IS NOT NULL AND "byteSize" IS NOT NULL AND sha256 IS NOT NULL AND "byteSize">0 AND "byteSize"<=5242880 AND length(sha256)=64)
);
ALTER TABLE "LabAttachment" DROP CONSTRAINT "LabAttachment_byteSize_check";
ALTER TABLE "LabAttachment" ADD CONSTRAINT "LabAttachment_byteSize_check" CHECK("byteSize">0 AND "byteSize"<=5242880);
