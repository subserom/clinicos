CREATE TABLE "ClinicDataCopy" (
  "id" UUID PRIMARY KEY,
  "organizationId" UUID NOT NULL REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "senderId" UUID NOT NULL REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "recipientId" UUID NOT NULL REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "payload" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3)
);
CREATE INDEX "ClinicDataCopy_organizationId_expiresAt_idx" ON "ClinicDataCopy" ("organizationId", "expiresAt");
CREATE INDEX "ClinicDataCopy_recipientId_expiresAt_idx" ON "ClinicDataCopy" ("recipientId", "expiresAt");
CREATE INDEX "ClinicDataCopy_expiresAt_idx" ON "ClinicDataCopy" ("expiresAt");
