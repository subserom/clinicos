-- Preserve the original unlimited-period snapshot; record its effective close separately.
CREATE TABLE "PlatformPeriodEnd" (
 "periodId" uuid PRIMARY KEY REFERENCES "PlatformPeriod"("id") ON DELETE RESTRICT,
 "endsOn" text NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER platform_period_ends_immutable BEFORE UPDATE OR DELETE ON "PlatformPeriodEnd" FOR EACH ROW EXECUTE FUNCTION protect_platform_history();
