-- Add optional unique usernames; preserve all existing identities and invitations.
ALTER TABLE "User" ADD COLUMN "username" TEXT;
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "Invitation" ADD COLUMN "username" TEXT;
ALTER TABLE "Invitation" ALTER COLUMN "email" DROP NOT NULL;
