-- AlterTable
ALTER TABLE "CreditTransaction" ADD COLUMN     "allocationPeriod" TEXT;

-- Backfill: tag existing monthly plan allocations with their (UTC) month so
-- users are not allocated a second time this month after deploy. Only the
-- earliest row per (user, month, plan) is tagged, so duplicates created by the
-- old race condition cannot violate the unique index below.
UPDATE "CreditTransaction" AS ct
SET "allocationPeriod" = to_char(d."createdAt", 'YYYY-MM')
FROM (
  SELECT
    "id",
    "createdAt",
    row_number() OVER (
      PARTITION BY "userId", to_char("createdAt", 'YYYY-MM'), "packageId"
      ORDER BY "createdAt"
    ) AS rn
  FROM "CreditTransaction"
  WHERE "type" = 'CREDIT_PURCHASE' AND "packageId" IS NOT NULL
) AS d
WHERE ct."id" = d."id" AND d.rn = 1;

-- CreateIndex
CREATE UNIQUE INDEX "CreditTransaction_userId_allocationPeriod_packageId_key" ON "CreditTransaction"("userId", "allocationPeriod", "packageId");
