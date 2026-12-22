-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "doctorCredited" BOOLEAN NOT NULL DEFAULT false;

-- Before this change doctors were credited when an appointment was booked.
-- Mark those appointments as already paid so completing them does not pay
-- the doctor twice, and cancelling them still takes the credits back.
-- (Cancelled appointments were already debited from the doctor.)
UPDATE "Appointment" SET "doctorCredited" = true WHERE "status" IN ('SCHEDULED', 'COMPLETED');
