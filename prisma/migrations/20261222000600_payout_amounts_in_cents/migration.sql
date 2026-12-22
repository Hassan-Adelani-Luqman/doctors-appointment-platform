-- Store payout amounts as integer cents instead of floating-point dollars.
-- Columns are renamed and converted in place, keeping existing payouts.
ALTER TABLE "Payout" RENAME COLUMN "amount" TO "amountCents";
ALTER TABLE "Payout" RENAME COLUMN "platformFee" TO "platformFeeCents";
ALTER TABLE "Payout" RENAME COLUMN "netAmount" TO "netAmountCents";

ALTER TABLE "Payout"
  ALTER COLUMN "amountCents" TYPE INTEGER USING ROUND("amountCents" * 100)::INTEGER,
  ALTER COLUMN "platformFeeCents" TYPE INTEGER USING ROUND("platformFeeCents" * 100)::INTEGER,
  ALTER COLUMN "netAmountCents" TYPE INTEGER USING ROUND("netAmountCents" * 100)::INTEGER;
