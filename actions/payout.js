"use server";

import { db } from "@/lib/prisma";
import { ActionError, actionError, formString } from "@/lib/action-result";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import z from "zod";

const CREDIT_VALUE = 10; // $10 per credit total
const PLATFORM_FEE_PER_CREDIT = 2; // $2 platform fee
const DOCTOR_EARNINGS_PER_CREDIT = 8; // $8 to doctor

/**
 * Request payout for all remaining credits
 */
export async function requestPayout(formData) {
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
      const [locked] = await tx.$queryRaw`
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
          amount: creditCount * CREDIT_VALUE,
          credits: creditCount,
          platformFee: creditCount * PLATFORM_FEE_PER_CREDIT,
          netAmount: creditCount * DOCTOR_EARNINGS_PER_CREDIT,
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
    throw new Error("Failed to fetch payouts: " + error.message);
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

    // Get all completed appointments for this doctor
    const completedAppointments = await db.appointment.findMany({
      where: {
        doctorId: doctor.id,
        status: "COMPLETED",
      },
    });

    // Calculate this month's completed appointments
    const currentMonth = new Date();
    currentMonth.setDate(1);
    currentMonth.setHours(0, 0, 0, 0);

    const thisMonthAppointments = completedAppointments.filter(
      (appointment) => new Date(appointment.createdAt) >= currentMonth
    );

    // Use doctor's actual credits from the user model
    const totalEarnings = doctor.credits * DOCTOR_EARNINGS_PER_CREDIT; // $8 per credit to doctor

    // Calculate this month's earnings (2 credits per appointment * $8 per credit)
    const thisMonthEarnings =
      thisMonthAppointments.length * 2 * DOCTOR_EARNINGS_PER_CREDIT;

    // Simple average per month calculation
    const averageEarningsPerMonth =
      totalEarnings > 0
        ? totalEarnings / Math.max(1, new Date().getMonth() + 1)
        : 0;

    // Get current credit balance for payout calculations
    const availableCredits = doctor.credits;
    const availablePayout = availableCredits * DOCTOR_EARNINGS_PER_CREDIT;

    return {
      earnings: {
        totalEarnings,
        thisMonthEarnings,
        completedAppointments: completedAppointments.length,
        averageEarningsPerMonth,
        availableCredits,
        availablePayout,
      },
    };
  } catch (error) {
    throw new Error("Failed to fetch doctor earnings: " + error.message);
  }
}
