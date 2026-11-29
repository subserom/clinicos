-- Metadata only: personal preferred published assignment. No clinical data moved.
CREATE TABLE "MedicalFormPreference" (
 "userId" UUID NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
 "organizationId" UUID NOT NULL, "branchId" UUID NOT NULL, "assignmentId" UUID,
 PRIMARY KEY ("userId","branchId"),
 FOREIGN KEY ("organizationId","branchId") REFERENCES "Branch"("organizationId",id) ON DELETE RESTRICT,
 FOREIGN KEY ("organizationId","branchId","assignmentId") REFERENCES "MedicalFormAssignment"("organizationId","branchId",id) ON DELETE RESTRICT
);
