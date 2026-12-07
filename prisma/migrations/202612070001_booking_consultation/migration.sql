ALTER TABLE "QueueEntry"
  ADD COLUMN "consultationFee" INTEGER,
  ADD COLUMN "consultationPaymentMethod" TEXT,
  ADD CONSTRAINT "QueueEntry_consultation_check" CHECK (
    ("consultationFee" IS NULL AND "consultationPaymentMethod" IS NULL)
    OR ("consultationFee" IS NOT NULL AND "consultationFee" BETWEEN 0 AND 1000000000
        AND "consultationPaymentMethod" IS NOT NULL
        AND "consultationPaymentMethod" IN ('cash', 'card'))
  );
