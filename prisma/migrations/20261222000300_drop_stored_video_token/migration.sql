-- Video call tokens are now generated per request on the server and never
-- stored. Drop the column and the tokens it holds.
-- AlterTable
ALTER TABLE "Appointment" DROP COLUMN "videoSessionToken";
