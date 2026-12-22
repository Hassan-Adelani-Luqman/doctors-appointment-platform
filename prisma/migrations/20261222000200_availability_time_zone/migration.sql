-- AlterTable
-- Existing availability defaults to UTC, which matches how slots were
-- generated before on a server running in UTC (e.g. Vercel). Doctors can
-- re-save their availability to record their own time zone.
ALTER TABLE "Availability" ADD COLUMN     "timeZone" TEXT NOT NULL DEFAULT 'UTC';
