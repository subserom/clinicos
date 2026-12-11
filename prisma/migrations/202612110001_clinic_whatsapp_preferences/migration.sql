ALTER TABLE "ClinicCommunicationSettings"
    ADD COLUMN "whatsappEnabled" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "followUpReminderEnabled" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "followUpReminderDaysBefore" INTEGER NOT NULL DEFAULT 2,
    ADD COLUMN "followUpReminderLocalTime" VARCHAR(5) NOT NULL DEFAULT '10:00',
    ADD CONSTRAINT "clinic_follow_up_reminder_days_range"
        CHECK ("followUpReminderDaysBefore" BETWEEN 1 AND 30),
    ADD CONSTRAINT "clinic_follow_up_reminder_local_time_valid"
        CHECK ("followUpReminderLocalTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
