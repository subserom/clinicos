-- Additive clinical schema. Existing patient/account/organization data is preserved.
CREATE TABLE "ClinicProfile" (
  "branchId" UUID NOT NULL,
  CONSTRAINT "ClinicProfile_pkey" PRIMARY KEY ("branchId"),
  "organizationId" UUID NOT NULL,
  "doctorName" TEXT NOT NULL DEFAULT '',
  "specialty" TEXT NOT NULL DEFAULT '',
  "address" TEXT NOT NULL DEFAULT '',
  "phone" TEXT NOT NULL DEFAULT '',
  "logo" TEXT NOT NULL DEFAULT '',
  "workdays" INTEGER[] NOT NULL DEFAULT ARRAY[0,1,2,3,4,6]::INTEGER[],
  "opensAt" TEXT NOT NULL DEFAULT '16:00',
  "closesAt" TEXT NOT NULL DEFAULT '21:00',
  "holidays" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "capacity" INTEGER NOT NULL DEFAULT 40,
  "latePriority" TEXT NOT NULL DEFAULT 'number',
  "defaultFee" INTEGER NOT NULL DEFAULT 0,
  "services" JSONB NOT NULL DEFAULT '[]',
  "printFooter" TEXT NOT NULL DEFAULT '',
  "version" INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX "ClinicProfile_organizationId_branchId_key" ON "ClinicProfile" ("organizationId", "branchId");

CREATE TABLE "Patient" (
  "id" UUID NOT NULL,
  CONSTRAINT "Patient_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "fileNumber" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL DEFAULT '',
  "birthDate" TEXT,
  "sex" TEXT NOT NULL DEFAULT 'unspecified',
  "address" TEXT NOT NULL DEFAULT '',
  "allergyStatus" TEXT NOT NULL DEFAULT 'unknown',
  "allergies" TEXT NOT NULL DEFAULT '',
  "chronicConditions" TEXT NOT NULL DEFAULT '',
  "currentMedications" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "Patient_branchId_id_key" ON "Patient" ("branchId", "id");

CREATE UNIQUE INDEX "Patient_branchId_fileNumber_key" ON "Patient" ("branchId", "fileNumber");

CREATE INDEX "Patient_organizationId_branchId_name_idx" ON "Patient" ("organizationId", "branchId", "name");

CREATE TABLE "QueueEntry" (
  "id" UUID NOT NULL,
  CONSTRAINT "QueueEntry_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "day" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'booked',
  "arrivedAt" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "QueueEntry_branchId_id_key" ON "QueueEntry" ("branchId", "id");

CREATE UNIQUE INDEX "QueueEntry_branchId_day_number_key" ON "QueueEntry" ("branchId", "day", "number");

CREATE INDEX "QueueEntry_branchId_day_status_idx" ON "QueueEntry" ("branchId", "day", "status");

CREATE TABLE "Visit" (
  "id" UUID NOT NULL,
  CONSTRAINT "Visit_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "queueId" UUID NOT NULL,
  "doctorId" UUID NOT NULL,
  "doctorName" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT '',
  "examination" TEXT NOT NULL DEFAULT '',
  "diagnosis" TEXT NOT NULL DEFAULT '',
  "plan" TEXT NOT NULL DEFAULT '',
  "prescription" TEXT NOT NULL DEFAULT '',
  "followUpPeriod" TEXT NOT NULL DEFAULT '',
  "followUpDay" TEXT,
  "serviceName" TEXT NOT NULL DEFAULT '',
  "fee" INTEGER NOT NULL DEFAULT 0,
  "discount" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  "completedDay" TEXT
);

CREATE UNIQUE INDEX "Visit_queueId_key" ON "Visit" ("queueId");

CREATE UNIQUE INDEX "Visit_branchId_id_key" ON "Visit" ("branchId", "id");

CREATE UNIQUE INDEX "Visit_branchId_queueId_key" ON "Visit" ("branchId", "queueId");

CREATE INDEX "Visit_branchId_completedDay_idx" ON "Visit" ("branchId", "completedDay");

CREATE INDEX "Visit_branchId_patientId_completedAt_idx" ON "Visit" ("branchId", "patientId", "completedAt");

CREATE TABLE "VisitMaterial" (
  "id" UUID NOT NULL,
  CONSTRAINT "VisitMaterial_pkey" PRIMARY KEY ("id"),
  "branchId" UUID NOT NULL,
  "visitId" UUID NOT NULL,
  "itemId" UUID NOT NULL,
  "quantity" INTEGER NOT NULL,
  "unitCost" INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX "VisitMaterial_visitId_itemId_key" ON "VisitMaterial" ("visitId", "itemId");

CREATE TABLE "VisitCorrection" (
  "id" UUID NOT NULL,
  CONSTRAINT "VisitCorrection_pkey" PRIMARY KEY ("id"),
  "visitId" UUID NOT NULL,
  "doctorId" UUID NOT NULL,
  "doctorName" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "FollowUp" (
  "id" UUID NOT NULL,
  CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "visitId" UUID NOT NULL,
  "period" TEXT NOT NULL,
  "requestedDay" TEXT,
  "bookedQueueId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "FollowUp_visitId_key" ON "FollowUp" ("visitId");

CREATE UNIQUE INDEX "FollowUp_branchId_visitId_key" ON "FollowUp" ("branchId", "visitId");

CREATE INDEX "FollowUp_branchId_bookedQueueId_idx" ON "FollowUp" ("branchId", "bookedQueueId");

CREATE TABLE "InventoryItem" (
  "id" UUID NOT NULL,
  CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "unitCost" INTEGER NOT NULL,
  "lowThreshold" INTEGER NOT NULL DEFAULT 5,
  "expiresOn" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "InventoryItem_branchId_id_key" ON "InventoryItem" ("branchId", "id");

CREATE TABLE "ClinicExpense" (
  "id" UUID NOT NULL,
  CONSTRAINT "ClinicExpense_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "description" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "dueOn" TEXT NOT NULL,
  "employeeId" UUID,
  "month" TEXT,
  "salaryKey" TEXT,
  "requestKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "ClinicExpense_branchId_id_key" ON "ClinicExpense" ("branchId", "id");

CREATE UNIQUE INDEX "ClinicExpense_branchId_salaryKey_key" ON "ClinicExpense" ("branchId", "salaryKey");

CREATE UNIQUE INDEX "ClinicExpense_branchId_requestKey_key" ON "ClinicExpense" ("branchId", "requestKey");

CREATE TABLE "ClinicPayment" (
  "id" UUID NOT NULL,
  CONSTRAINT "ClinicPayment_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "visitId" UUID NOT NULL,
  "amount" INTEGER NOT NULL,
  "receivedOn" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "ClinicPayment_branchId_requestKey_key" ON "ClinicPayment" ("branchId", "requestKey");

CREATE INDEX "ClinicPayment_branchId_receivedOn_idx" ON "ClinicPayment" ("branchId", "receivedOn");

CREATE TABLE "ExpensePayment" (
  "id" UUID NOT NULL,
  CONSTRAINT "ExpensePayment_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "expenseId" UUID NOT NULL,
  "amount" INTEGER NOT NULL,
  "paidOn" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "ExpensePayment_branchId_requestKey_key" ON "ExpensePayment" ("branchId", "requestKey");

CREATE INDEX "ExpensePayment_branchId_paidOn_idx" ON "ExpensePayment" ("branchId", "paidOn");

CREATE TABLE "ClinicalAttachment" (
  "id" UUID NOT NULL,
  CONSTRAINT "ClinicalAttachment_pkey" PRIMARY KEY ("id"),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "filename" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "contentBase64" TEXT NOT NULL,
  "uploadedBy" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "ClinicalAttachment_branchId_patientId_idx" ON "ClinicalAttachment" ("branchId", "patientId");

ALTER TABLE "ClinicProfile" ADD CONSTRAINT "ClinicProfile_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Patient" ADD CONSTRAINT "Patient_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_branchId_patientId_fkey" FOREIGN KEY ("branchId", "patientId") REFERENCES "Patient" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Visit" ADD CONSTRAINT "Visit_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Visit" ADD CONSTRAINT "Visit_branchId_patientId_fkey" FOREIGN KEY ("branchId", "patientId") REFERENCES "Patient" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Visit" ADD CONSTRAINT "Visit_branchId_queueId_fkey" FOREIGN KEY ("branchId", "queueId") REFERENCES "QueueEntry" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "VisitMaterial" ADD CONSTRAINT "VisitMaterial_branchId_visitId_fkey" FOREIGN KEY ("branchId", "visitId") REFERENCES "Visit" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "VisitMaterial" ADD CONSTRAINT "VisitMaterial_branchId_itemId_fkey" FOREIGN KEY ("branchId", "itemId") REFERENCES "InventoryItem" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "VisitCorrection" ADD CONSTRAINT "VisitCorrection_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_branchId_patientId_fkey" FOREIGN KEY ("branchId", "patientId") REFERENCES "Patient" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_branchId_visitId_fkey" FOREIGN KEY ("branchId", "visitId") REFERENCES "Visit" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicExpense" ADD CONSTRAINT "ClinicExpense_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicPayment" ADD CONSTRAINT "ClinicPayment_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicPayment" ADD CONSTRAINT "ClinicPayment_branchId_visitId_fkey" FOREIGN KEY ("branchId", "visitId") REFERENCES "Visit" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ExpensePayment" ADD CONSTRAINT "ExpensePayment_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ExpensePayment" ADD CONSTRAINT "ExpensePayment_branchId_expenseId_fkey" FOREIGN KEY ("branchId", "expenseId") REFERENCES "ClinicExpense" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicalAttachment" ADD CONSTRAINT "ClinicalAttachment_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch" ("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicalAttachment" ADD CONSTRAINT "ClinicalAttachment_branchId_patientId_fkey" FOREIGN KEY ("branchId", "patientId") REFERENCES "Patient" ("branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Protect queue allocation and the single active consultation at the database boundary.
CREATE UNIQUE INDEX "QueueEntry_one_current" ON "QueueEntry" ("branchId") WHERE status='in_progress';
CREATE UNIQUE INDEX "QueueEntry_one_active_booking" ON "QueueEntry" ("branchId","patientId",day) WHERE status IN ('booked','arrived','in_progress');
ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_status_check" CHECK (status IN ('booked','arrived','in_progress','completed','cancelled','no_show'));
ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_number_check" CHECK (number>0);
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_allergy_check" CHECK ("allergyStatus" IN ('unknown','none','known'));
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_file_check" CHECK ("fileNumber">0);
ALTER TABLE "ClinicProfile" ADD CONSTRAINT "ClinicProfile_capacity_check" CHECK (capacity BETWEEN 1 AND 500 AND "defaultFee">=0 AND "latePriority" IN ('number','arrival'));
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_fee_check" CHECK (fee>=0 AND discount>=0 AND discount<=fee);
ALTER TABLE "VisitMaterial" ADD CONSTRAINT "VisitMaterial_quantity_check" CHECK (quantity>0 AND "unitCost">=0);
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_balance_check" CHECK (quantity>=0 AND "unitCost">=0 AND "lowThreshold">=0);
ALTER TABLE "ClinicPayment" ADD CONSTRAINT "ClinicPayment_amount_check" CHECK (amount>0);
ALTER TABLE "ClinicExpense" ADD CONSTRAINT "ClinicExpense_amount_check" CHECK (amount>=0);
ALTER TABLE "ExpensePayment" ADD CONSTRAINT "ExpensePayment_amount_check" CHECK (amount>0);

CREATE FUNCTION clinicos_preserve_completed_visit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Visits cannot be deleted'; END IF;
  IF OLD."completedAt" IS NOT NULL AND
    (NEW."organizationId",NEW."branchId",NEW."patientId",NEW."queueId",NEW."doctorId",NEW."doctorName",NEW.reason,NEW.examination,NEW.diagnosis,NEW.plan,NEW.prescription,NEW."followUpPeriod",NEW."followUpDay",NEW.fee,NEW."serviceName",NEW."completedAt",NEW."completedDay",NEW.version)
    IS DISTINCT FROM
    (OLD."organizationId",OLD."branchId",OLD."patientId",OLD."queueId",OLD."doctorId",OLD."doctorName",OLD.reason,OLD.examination,OLD.diagnosis,OLD.plan,OLD.prescription,OLD."followUpPeriod",OLD."followUpDay",OLD.fee,OLD."serviceName",OLD."completedAt",OLD."completedDay",OLD.version)
    THEN RAISE EXCEPTION 'Completed clinical content is immutable; append a correction'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Visit_preserve_completed" BEFORE UPDATE OR DELETE ON "Visit" FOR EACH ROW EXECUTE FUNCTION clinicos_preserve_completed_visit();
CREATE FUNCTION clinicos_append_only_record() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Append-only record'; END $$;
CREATE TRIGGER "VisitCorrection_append_only" BEFORE UPDATE OR DELETE ON "VisitCorrection" FOR EACH ROW EXECUTE FUNCTION clinicos_append_only_record();
CREATE TRIGGER "ClinicPayment_append_only" BEFORE UPDATE OR DELETE ON "ClinicPayment" FOR EACH ROW EXECUTE FUNCTION clinicos_append_only_record();
CREATE TRIGGER "ExpensePayment_append_only" BEFORE UPDATE OR DELETE ON "ExpensePayment" FOR EACH ROW EXECUTE FUNCTION clinicos_append_only_record();
CREATE FUNCTION clinicos_preserve_consumption() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Visit" WHERE id=OLD."visitId" AND "completedAt" IS NOT NULL) THEN RAISE EXCEPTION 'Completed consumption is immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "VisitMaterial_preserve_completed" BEFORE UPDATE OR DELETE ON "VisitMaterial" FOR EACH ROW EXECUTE FUNCTION clinicos_preserve_consumption();

-- Existing clinic owners receive operational permissions. Secretaries only receive
-- registration/queue access; no medical or financial permission is inferred.
UPDATE "Role" SET permissions=ARRAY(SELECT DISTINCT unnest(permissions || ARRAY['patients.manage','queue.manage','clinical.manage','finance.manage'])) WHERE "systemKey"='owner';
UPDATE "Role" SET permissions=ARRAY(SELECT DISTINCT unnest(permissions || ARRAY['patients.manage','queue.manage'])) WHERE "systemKey"='receptionist';
INSERT INTO "Role" (id,"organizationId",name,"systemKey",permissions)
SELECT gen_random_uuid(),id,'Doctor','doctor',ARRAY['workspace.view','patients.manage','queue.manage','clinical.manage','finance.manage','settings.manage'] FROM "Organization";
