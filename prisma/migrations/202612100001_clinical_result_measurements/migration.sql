ALTER TABLE "ClinicalOrderResult"
  ADD COLUMN "numericValue" DOUBLE PRECISION,
  ADD COLUMN "unit" TEXT,
  ADD CONSTRAINT "ClinicalOrderResult_measurement_pair"
    CHECK (("numericValue" IS NULL) = ("unit" IS NULL));
