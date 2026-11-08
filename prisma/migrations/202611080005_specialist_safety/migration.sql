-- Bind idempotency keys to their submitted payload, without changing historical invoices.
ALTER TABLE "SystemInvoice" ADD COLUMN "requestHash" text;
-- Existing specialty owners can delegate the new system permissions. Other roles remain unchanged.
UPDATE "Role" r SET "permissions" = ARRAY(SELECT DISTINCT p FROM unnest(r."permissions" || ARRAY['pharmacy.sell','pharmacy.manage']) p)
FROM "Organization" o WHERE r."organizationId"=o.id AND r."systemKey"='owner' AND o."system"='PharmaOS';
UPDATE "Role" r SET "permissions" = ARRAY(SELECT DISTINCT p FROM unnest(r."permissions" || ARRAY['lab.requests','lab.results','lab.approve']) p)
FROM "Organization" o WHERE r."organizationId"=o.id AND r."systemKey"='owner' AND o."system"='LabOS';
