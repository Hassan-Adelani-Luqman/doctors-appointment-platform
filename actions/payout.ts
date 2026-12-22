"use server";

import { db } from "@/lib/prisma";
import {
  ActionError,
  actionError,
  errorMessage,
  formString,
} from "@/lib/action-result";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import z from "zod";
import { TZDate } from "@date-fns/tz";
import { APPOINTMENT_CREDIT_COST } from "@/lib/credits";

const CREDIT_VALUE = 10; // $10 per credit total
const PLATFORM_FEE_PER_CREDIT = 2; // $2 platform fee
const DOCTOR_EARNINGS_PER_CREDIT = 8; // $8 to doctor

// Payout amounts are stored as integer cents, never floats
const CENTS_PER_DOLLAR = 100;

/**
 * Request payout for all remaining credits
 */
export async function requestPayout(formData: FormData) {
  try {
    const { userId } = await auth();

    if (!userId) {
      throw new ActionError("Unauthorized");
    }

    const doctor = await db.user.findUnique({
      where: {
        clerkUserId: userId,
        role: "DOCTOR",
      },
    });

    if (!doctor) {
      throw new ActionError("Doctor not found");
    }

    // Only verified doctors may cash out credits
    if (doctor.verificationStatus !== "VERIFIED") {
      throw new ActionError("Only verified doctors can request payouts");
    }

    const paypalEmail = formString(formData, "paypalEmail");

    if (!paypalEmail) {
      throw new ActionError("PayPal email is required");
    }

    if (!z.string().email().safeParse(paypalEmail).success) {
      throw new ActionError("Please enter a valid PayPal email");
    }

    const payout = await db.$transaction(async (tx) => {
      // Lock the doctor's row so concurrent requests cannot both pass the
      // "no pending payout" check, and read the balance under the lock
      const [locked] = await tx.$queryRaw<{ credits: number }[]>`
        SELECT "credits" FROM "User" WHERE "id" = ${doctor.id} FOR UPDATE
      `;

      // Check if doctor has any pending payout requests
      const existingPendingPayout = await tx.payout.findFirst({
        where: {
          doctorId: doctor.id,
          status: "PROCESSING",
        },
      });

      if (existingPendingPayout) {
        throw new ActionError(
          "You already have a pending payout request. Please wait for it to be processed."
        );
      }

      const creditCount = locked.credits;

      if (creditCount < 1) {
        throw new ActionError("No credits available for payout");
      }

      // Create payout request
      return tx.payout.create({
        data: {
          doctorId: doctor.id,
          amountCents: creditCount * CREDIT_VALUE * CENTS_PER_DOLLAR,
          credits: creditCount,
          platformFeeCents:
            creditCount * PLATFORM_FEE_PER_CREDIT * CENTS_PER_DOLLAR,
          netAmountCents:
            creditCount * DOCTOR_EARNINGS_PER_CREDIT * CENTS_PER_DOLLAR,
          paypalEmail,
          status: "PROCESSING",
        },
      });
    });

    revalidatePath("/doctor");
    return { success: true, payout };
  } catch (error) {
    return actionError(error, "Failed to request payout");
  }
}

/**
 * Get doctor's payout history
 */
export async function getDoctorPayouts() {
  const { userId } = await auth();

  if (!userId) {
    throw new Error("Unauthorized");
  }

  try {
    const doctor = await db.user.findUnique({
      where: {
        clerkUserId: userId,
        role: "DOCTOR",
      },
    });

    if (!doctor) {
      throw new Error("Doctor not found");
    }

    const payouts = await db.payout.findMany({
      where: {
        doctorId: doctor.id,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return { payouts };
  } catch (error) {
    throw new Error("Failed to fetch payouts: " + errorMessage(error));
  }
}

/**
 * Get doctor's earnings summary
 */
export async function getDoctorEarnings() {
  const { userId } = await auth();

  if (!userId) {
    throw new Error("Unauthorized");
  }

  try {
    const doctor = await db.user.findUnique({
      where: {
        clerkUserId: userId,
        role: "DOCTOR",
      },
    });

    if (!doctor) {
      throw new Error("Doctor not found");
    }

    // Month boundaries follow the doctor's own time zone (from their
    // availability), so "this month" matches the doctor's calendar
    const availability = await db.availability.findFirst({
      where: { doctorId: doctor.id },
      select: { timeZone: true },
    });
    const timeZone = availability?.timeZone || "UTC";
    const now = new TZDate(Date.now(), timeZone);
    const monthStart = new TZDate(now.getFullYear(), now.getMonth(), 1, timeZone);

    // Earnings are counted from completed appointments (the doctor is paid
    // on completion), so they do not drop when credits are paid out.
    // Appointments are dated by when they took place.
    const completed = { doctorId: doctor.id, status: "COMPLETED" } as const;
    const [completedCount, thisMonthCount, firstCompleted] = await Promise.all([
      db.appointment.count({ where: completed }),
      db.appointment.count({
        where: { ...completed, endTime: { gte: new Date(monthStart.getTime()) } },
      }),
      db.appointment.findFirst({
        where: completed,
        orderBy: { endTime: "asc" },
        select: { endTime: true },
      }),
    ]);

    const earningsPerAppointment =
      APPOINTMENT_CREDIT_COST * DOCTOR_EARNINGS_PER_CREDIT;
    const totalEarnings = completedCount * earningsPerAppointment;
    const thisMonthEarnings = thisMonthCount * earningsPerAppointment;

    // Average over the months since the first completed appointment,
    // counting both the first and the current month
    let averageEarningsPerMonth = 0;
    if (firstCompleted) {
      const first = new TZDate(firstCompleted.endTime, timeZone);
      const months =
        (now.getFullYear() - first.getFullYear()) * 12 +
        (now.getMonth() - first.getMonth()) +
        1;
      averageEarningsPerMonth = totalEarnings / Math.max(1, months);
    }

    // Current credit balance for payout calculations
    const availableCredits = doctor.credits;
    const availablePayout = availableCredits * DOCTOR_EARNINGS_PER_CREDIT;

    return {
      earnings: {
        totalEarnings,
        thisMonthEarnings,
        completedAppointments: completedCount,
        averageEarningsPerMonth,
        availableCredits,
        availablePayout,
      },
    };
  } catch (error) {
    throw new Error("Failed to fetch doctor earnings: " + errorMessage(error));
  }
}
