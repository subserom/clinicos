-- Opt-in structured schedules: no guesses from historical free-text hours.
ALTER TABLE "ComplexDestination" ADD COLUMN "workSchedule" JSONB, ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ComplexQueue" ADD COLUMN "appointmentTime" TEXT CHECK("appointmentTime" IS NULL OR "appointmentTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
CREATE INDEX "ComplexQueue_destinationId_day_appointmentTime_idx" ON "ComplexQueue"("destinationId",day,"appointmentTime");
