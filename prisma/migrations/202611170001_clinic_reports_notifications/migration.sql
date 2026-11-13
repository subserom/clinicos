-- Preserve existing expense-payment history. NULL means its method was not recorded.
ALTER TABLE "ExpensePayment" ADD COLUMN method TEXT CHECK(method IN ('cash','card','transfer'));
CREATE UNIQUE INDEX "ClinicalOrderEvent_organizationId_branchId_id_key" ON "ClinicalOrderEvent"("organizationId","branchId",id);
CREATE TABLE "ClinicNotificationState" (
 "userId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
 "eventId" UUID NOT NULL,
 "organizationId" UUID NOT NULL,
 "branchId" UUID NOT NULL,
 "readAt" TIMESTAMP(3),
 "archivedAt" TIMESTAMP(3),
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY("userId","eventId"),
 FOREIGN KEY("organizationId","branchId","eventId") REFERENCES "ClinicalOrderEvent"("organizationId","branchId",id) ON DELETE RESTRICT
);
CREATE INDEX "ClinicNotificationState_organizationId_branchId_userId_idx" ON "ClinicNotificationState"("organizationId","branchId","userId");
CREATE FUNCTION guard_clinic_notification_state() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (NEW."userId",NEW."eventId",NEW."organizationId",NEW."branchId") IS DISTINCT FROM (OLD."userId",OLD."eventId",OLD."organizationId",OLD."branchId") THEN RAISE EXCEPTION 'Notification identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clinic_notification_state_identity BEFORE UPDATE ON "ClinicNotificationState" FOR EACH ROW EXECUTE FUNCTION guard_clinic_notification_state();
