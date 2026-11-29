ALTER TABLE "User" ADD COLUMN "active" boolean NOT NULL DEFAULT true, ADD COLUMN "mustChangePassword" boolean NOT NULL DEFAULT false, ADD COLUMN "lastLoginAt" timestamptz;
ALTER TABLE "Organization" ADD COLUMN "system" text NOT NULL DEFAULT 'ClinicOS', ADD COLUMN "governorate" text NOT NULL DEFAULT '', ADD COLUMN "phone" text NOT NULL DEFAULT '', ADD COLUMN "accessEnabled" boolean NOT NULL DEFAULT true, ADD COLUMN "labSpecialties" text[] NOT NULL DEFAULT '{}';
UPDATE "Organization" SET "system"='ClinicOS+' WHERE "clientType"='medical_complex';
ALTER TABLE "Organization" ADD CONSTRAINT "organization_system" CHECK ("system" IN ('ClinicOS','ClinicOS+','PharmaOS','LabOS'));
ALTER TABLE "Membership" ADD COLUMN "labScopes" text[] NOT NULL DEFAULT '{}';
CREATE TABLE "PlatformPeriod" (
 "id" uuid PRIMARY KEY, "organizationId" uuid NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT,
 "planName" text NOT NULL, "kind" text NOT NULL CHECK ("kind" IN ('free','weekly','monthly','yearly','custom')),
 "trial" boolean NOT NULL DEFAULT false, "startsOn" text NOT NULL, "endsOn" text,
 "price" integer NOT NULL CHECK ("price">=0), "requestKey" text NOT NULL UNIQUE, "createdAt" timestamptz NOT NULL DEFAULT now(),
 CHECK ("endsOn" IS NULL OR "endsOn">="startsOn"), CHECK ("kind"<>'free' OR "price"=0)
);
CREATE INDEX ON "PlatformPeriod"("organizationId","startsOn");
CREATE TABLE "PlatformReceipt" (
 "id" uuid PRIMARY KEY, "organizationId" uuid NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT,
 "periodId" uuid NOT NULL REFERENCES "PlatformPeriod"("id") ON DELETE RESTRICT,
 "amount" integer NOT NULL CHECK ("amount">0), "receivedOn" text NOT NULL, "method" text NOT NULL,
 "requestKey" text NOT NULL UNIQUE, "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON "PlatformReceipt"("organizationId","receivedOn");
CREATE TABLE "PlatformEvent" (
 "id" uuid PRIMARY KEY, "actorId" uuid NOT NULL, "actorName" text NOT NULL, "organizationId" uuid REFERENCES "Organization"("id") ON DELETE RESTRICT,
 "action" text NOT NULL, "before" jsonb, "after" jsonb, "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON "PlatformEvent"("createdAt");
CREATE TABLE "PlatformConfig" ("id" text PRIMARY KEY DEFAULT 'platform', "value" jsonb NOT NULL, "version" integer NOT NULL DEFAULT 0);
CREATE FUNCTION protect_platform_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Platform history is append only'; END $$;
CREATE TRIGGER platform_events_immutable BEFORE UPDATE OR DELETE ON "PlatformEvent" FOR EACH ROW EXECUTE FUNCTION protect_platform_history();
CREATE TRIGGER platform_receipts_immutable BEFORE UPDATE OR DELETE ON "PlatformReceipt" FOR EACH ROW EXECUTE FUNCTION protect_platform_history();
CREATE TRIGGER platform_periods_immutable BEFORE UPDATE OR DELETE ON "PlatformPeriod" FOR EACH ROW EXECUTE FUNCTION protect_platform_history();
