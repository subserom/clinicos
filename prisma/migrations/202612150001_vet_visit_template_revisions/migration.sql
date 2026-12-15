CREATE TABLE "VetVisitTemplateRevision" (
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "version" INTEGER NOT NULL CHECK ("version" > 0),
    "configuration" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID NOT NULL,
    CONSTRAINT "VetVisitTemplateRevision_pkey" PRIMARY KEY ("organizationId", "branchId", "version"),
    CONSTRAINT "VetVisitTemplateRevision_organizationId_branchId_fkey"
      FOREIGN KEY ("organizationId", "branchId")
      REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE
);
