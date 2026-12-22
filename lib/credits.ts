import "server-only";

import { auth } from "@clerk/nextjs/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/prisma";

// Each appointment costs 2 credits
export const APPOINTMENT_CREDIT_COST = 2;

// Monthly credit allocation per Clerk Billing plan
const PLAN_CREDITS = {
  free_user: 0,
  standard: 10,
  premium: 24,
};

/** Current allocation period as "YYYY-MM" in UTC. */
function currentAllocationPeriod() {
  return new Date().toISOString().slice(0, 7);
}

/**
 * Tops up the signed-in patient's monthly plan credits.
 *
 * Idempotent: a user receives at most their current plan's monthly credits
 * per calendar month (UTC), however often this runs, concurrently or across
 * plan switches. Upgrading mid-month tops up the difference; switching back
 * and forth gains nothing. The unique (userId, allocationPeriod, packageId)
 * constraint stops concurrent requests from allocating the same plan twice.
 *
 * Lives outside "use server" files on purpose: it must never be callable as a
 * server action.
 *
 * @returns the (possibly updated) user, or null
 */
export async function allocateMonthlyCredits() {
  const { userId, has } = await auth();

  if (!userId) {
    return null;
  }

  try {
    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    // Only patients receive plan credits
    if (!user || user.role !== "PATIENT") {
      return user;
    }

    const plan = has({ plan: "premium" })
      ? "premium"
      : has({ plan: "standard" })
      ? "standard"
      : has({ plan: "free_user" })
      ? "free_user"
      : null;

    if (!plan) {
      return user;
    }

    const allocationPeriod = currentAllocationPeriod();

    const { _sum } = await db.creditTransaction.aggregate({
      where: {
        userId: user.id,
        type: "CREDIT_PURCHASE",
        allocationPeriod,
      },
      _sum: { amount: true },
    });

    const creditsToAllocate = PLAN_CREDITS[plan] - (_sum.amount ?? 0);

    if (creditsToAllocate <= 0) {
      return user;
    }

    return await db.$transaction(async (tx) => {
      // Throws P2002 if this plan was already allocated this period
      await tx.creditTransaction.create({
        data: {
          userId: user.id,
          amount: creditsToAllocate,
          type: "CREDIT_PURCHASE",
          packageId: plan,
          allocationPeriod,
        },
      });

      return tx.user.update({
        where: { id: user.id },
        data: { credits: { increment: creditsToAllocate } },
      });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      // A concurrent request already allocated this period's credits
      return db.user.findUnique({ where: { clerkUserId: userId } });
    }

    console.error("Failed to allocate monthly credits:", error);
    return null;
  }
}
