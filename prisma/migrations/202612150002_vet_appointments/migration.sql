-- AlterTable
ALTER TABLE "VetClinicProfile" ADD COLUMN     "bookingMode" TEXT NOT NULL DEFAULT 'both';

-- CreateTable
CREATE TABLE "VetAppointmentRequest" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,

    CONSTRAINT "VetAppointmentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetAppointmentCounter" (
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "day" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL,

    CONSTRAINT "VetAppointmentCounter_pkey" PRIMARY KEY ("organizationId","branchId","day")
);

-- CreateTable
CREATE TABLE "VetAppointment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "animalId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "doctorId" UUID,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "day" TEXT NOT NULL,
    "time" TEXT,
    "number" INTEGER NOT NULL,
    "visitType" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "priorityRank" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,
    "fee" INTEGER NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'booked',
    "version" INTEGER NOT NULL DEFAULT 0,
    "calledAt" TIMESTAMP(3),

    CONSTRAINT "VetAppointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetAppointmentEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "VetAppointmentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VetAppointmentRequest_organizationId_branchId_id_key" ON "VetAppointmentRequest"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetAppointmentRequest_organizationId_branchId_requestKey_key" ON "VetAppointmentRequest"("organizationId", "branchId", "requestKey");

-- CreateIndex
CREATE INDEX "VetAppointment_organizationId_branchId_day_status_number_idx" ON "VetAppointment"("organizationId", "branchId", "day", "status", "number");

-- CreateIndex
CREATE INDEX "VetAppointment_organizationId_branchId_animalId_day_idx" ON "VetAppointment"("organizationId", "branchId", "animalId", "day");

-- CreateIndex
CREATE INDEX "VetAppointment_organizationId_branchId_ownerId_day_idx" ON "VetAppointment"("organizationId", "branchId", "ownerId", "day");

-- CreateIndex
CREATE INDEX "VetAppointment_organizationId_branchId_requestId_idx" ON "VetAppointment"("organizationId", "branchId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "VetAppointment_organizationId_branchId_id_key" ON "VetAppointment"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "VetAppointment_organizationId_branchId_day_number_key" ON "VetAppointment"("organizationId", "branchId", "day", "number");

-- CreateIndex
CREATE UNIQUE INDEX "VetAppointmentEvent_organizationId_branchId_appointmentId_v_key" ON "VetAppointmentEvent"("organizationId", "branchId", "appointmentId", "version");

-- AddForeignKey
ALTER TABLE "VetAppointmentRequest" ADD CONSTRAINT "VetAppointmentRequest_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAppointmentCounter" ADD CONSTRAINT "VetAppointmentCounter_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAppointment" ADD CONSTRAINT "VetAppointment_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "VetClinicProfile"("organizationId", "branchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAppointment" ADD CONSTRAINT "VetAppointment_organizationId_branchId_requestId_fkey" FOREIGN KEY ("organizationId", "branchId", "requestId") REFERENCES "VetAppointmentRequest"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAppointment" ADD CONSTRAINT "VetAppointment_organizationId_branchId_animalId_fkey" FOREIGN KEY ("organizationId", "branchId", "animalId") REFERENCES "Animal"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAppointment" ADD CONSTRAINT "VetAppointment_organizationId_branchId_ownerId_fkey" FOREIGN KEY ("organizationId", "branchId", "ownerId") REFERENCES "AnimalOwner"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAppointment" ADD CONSTRAINT "VetAppointment_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetAppointmentEvent" ADD CONSTRAINT "VetAppointmentEvent_organizationId_branchId_appointmentId_fkey" FOREIGN KEY ("organizationId", "branchId", "appointmentId") REFERENCES "VetAppointment"("organizationId", "branchId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "VetClinicProfile" ADD CONSTRAINT "VetClinicProfile_bookingMode_check"
  CHECK ("bookingMode" IN ('both', 'sequence', 'timed'));

ALTER TABLE "VetAppointment" ADD CONSTRAINT "VetAppointment_valid_state"
  CHECK ("status" IN ('booked', 'arrived', 'called', 'in_progress', 'completed', 'cancelled', 'no_show')),
  ADD CONSTRAINT "VetAppointment_valid_values" CHECK ("fee" >= 0 AND "number" > 0 AND "version" >= 0);

CREATE UNIQUE INDEX "VetAppointment_one_active_per_animal_day"
  ON "VetAppointment" ("organizationId", "branchId", "animalId", "day")
  WHERE "status" IN ('booked', 'arrived', 'called', 'in_progress');
