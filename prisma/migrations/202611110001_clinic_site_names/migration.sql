-- Preserve all branch IDs and histories; distinguish same-name locations by address.
CREATE UNIQUE INDEX "Branch_organizationId_name_address_key" ON "Branch"("organizationId", "name", "address");
DROP INDEX "Branch_organizationId_name_key";
