ALTER TABLE "User" ADD COLUMN "developerDemoKey" TEXT;
CREATE UNIQUE INDEX "User_developerDemoKey_key" ON "User"("developerDemoKey");
ALTER TABLE "Session" ADD COLUMN "developerDemo" BOOLEAN NOT NULL DEFAULT false;
