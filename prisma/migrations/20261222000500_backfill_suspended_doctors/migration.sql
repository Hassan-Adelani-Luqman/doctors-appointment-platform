-- Suspending a doctor used to set their status back to PENDING, which put
-- them in the verification queue. A PENDING doctor with appointments or
-- payouts must have been verified at some point, so mark those SUSPENDED.
-- (Separate migration: Postgres cannot use a new enum value in the same
-- transaction that adds it.)
UPDATE "User" u
SET "verificationStatus" = 'SUSPENDED'
WHERE u."role" = 'DOCTOR'
  AND u."verificationStatus" = 'PENDING'
  AND (
    EXISTS (SELECT 1 FROM "Appointment" a WHERE a."doctorId" = u."id")
    OR EXISTS (SELECT 1 FROM "Payout" p WHERE p."doctorId" = u."id")
  );
