ALTER TABLE "Patient"
 ADD COLUMN "ageValue" INTEGER,
 ADD COLUMN "ageUnit" TEXT,
 ADD COLUMN "ageRecordedOn" TEXT,
 ADD COLUMN "maritalStatus" TEXT,
 ADD COLUMN "occupation" TEXT,
 ADD COLUMN "registrationNotes" TEXT NOT NULL DEFAULT '',
 ADD CONSTRAINT "Patient_recorded_age_check" CHECK (("ageValue" IS NULL AND "ageUnit" IS NULL) OR ("ageValue" IS NOT NULL AND "ageUnit" IS NOT NULL AND "ageValue" >= 0 AND (("ageUnit" = 'years' AND "ageValue" <= 125) OR ("ageUnit" = 'months' AND "ageValue" <= 1500))));
ALTER TABLE "QueueEntry"
 ADD COLUMN "appointmentTime" TEXT,
 ADD COLUMN "visitType" TEXT NOT NULL DEFAULT 'initial',
 ADD COLUMN "bookingNote" TEXT NOT NULL DEFAULT '';
CREATE TABLE "ClinicBookingRequest" (
 "branchId" UUID NOT NULL,
 "requestKey" UUID NOT NULL,
 "requestHash" TEXT NOT NULL,
 "queueId" UUID NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("branchId", "requestKey"),
 FOREIGN KEY ("branchId", "queueId") REFERENCES "QueueEntry"("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
