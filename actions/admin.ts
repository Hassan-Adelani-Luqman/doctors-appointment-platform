"use server";

import { db } from "@/lib/prisma";
import { ActionError, actionError, formString } from "@/lib/action-result";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { cancelAndRefund } from "@/lib/appointments";
import { doctorTimeZone } from "@/lib/doctors";
import { queueEmails } from "@/lib/email";
import {
  appointmentCancelledEmail,
  doctorReviewedEmail,
  doctorSuspendedEmail,
} from "@/lib/notifications";

/**
 * Verifies if current user has admin role
 */
export async function verifyAdmin() {
  const { userId } = await auth();

  if (!userId) {
    return false;
  }

  try {
    const user = await db.user.findUnique({
      where: {
        clerkUserId: userId,
      },
    });

    return user?.role === "ADMIN";
  } catch (error) {
    console.error("Failed to verify admin:", error);
    return false;
  }
}

/**
 * Gets all doctors with pending verification
 */
export async function getPendingDoctors() {
  const isAdmin = await verifyAdmin();
  if (!isAdmin) throw new Error("Unauthorized");

  try {
    const pendingDoctors = await db.user.findMany({
      where: {
        role: "DOCTOR",
        verificationStatus: "PENDING",
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return { doctors: pendingDoctors };
  } catch (error) {
    console.error("Failed to fetch pending doctors:", error);
    throw new Error("Failed to fetch pending doctors");
  }
}

/**
 * Gets all verified doctors, including suspended ones
 */
export async function getVerifiedDoctors() {
  const isAdmin = await verifyAdmin();
  if (!isAdmin) throw new Error("Unauthorized");

  try {
    const verifiedDoctors = await db.user.findMany({
      where: {
        role: "DOCTOR",
        verificationStatus: { in: ["VERIFIED", "SUSPENDED"] },
      },
      orderBy: {
        name: "asc",
      },
    });

    return { doctors: verifiedDoctors };
  } catch (error) {
    console.error("Failed to get verified doctors:", error);
    return { error: "Failed to fetch verified doctors" };
  }
}

/**
 * Updates a doctor's verification status
 */
export async function updateDoctorStatus(formData: FormData) {
  try {
    const isAdmin = await verifyAdmin();
    if (!isAdmin) throw new ActionError("Unauthorized");

    const doctorId = formString(formData, "doctorId");
    const status = formString(formData, "status");

    if (!doctorId || (status !== "VERIFIED" && status !== "REJECTED")) {
      throw new ActionError("Invalid input");
    }

    // Only doctors awaiting review can be approved or rejected
    const { count } = await db.user.updateMany({
      where: {
        id: doctorId,
        role: "DOCTOR",
        verificationStatus: "PENDING",
      },
      data: {
        verificationStatus: status,
      },
    });

    if (count === 0) {
      throw new ActionError("Doctor not found or already reviewed");
    }

    const doctor = await db.user.findUnique({
      where: { id: doctorId },
      select: { name: true, email: true },
    });
    if (doctor) queueEmails([doctorReviewedEmail(doctor, status)]);

    revalidatePath("/admin");
    return { success: true };
  } catch (error) {
    return actionError(error, "Failed to update doctor status");
  }
}

/**
 * Suspends or reinstates a doctor. Suspending cancels the doctor's scheduled
 * appointments and refunds the patients.
 */
export async function updateDoctorActiveStatus(formData: FormData) {
  try {
    const isAdmin = await verifyAdmin();
    if (!isAdmin) throw new ActionError("Unauthorized");

    const doctorId = formString(formData, "doctorId");
    const suspend = formString(formData, "suspend") === "true";

    if (!doctorId) {
      throw new ActionError("Doctor ID is required");
    }

    let cancelledAppointments = 0;

    if (suspend) {
      const cancelled = await db.$transaction(
        async (tx) => {
          // Lock the doctor's row: bookings take the same lock and re-check
          // the status, so none can be created while this runs
          await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${doctorId} FOR UPDATE`;

          const { count } = await tx.user.updateMany({
            where: {
              id: doctorId,
              role: "DOCTOR",
              verificationStatus: "VERIFIED",
            },
            data: {
              verificationStatus: "SUSPENDED",
            },
          });

          if (count === 0) {
            throw new ActionError("Doctor not found or not active");
          }

          const scheduled = await tx.appointment.findMany({
            where: {
              doctorId,
              status: "SCHEDULED",
            },
            include: {
              patient: { select: { name: true, email: true } },
            },
          });

          const cancelled = [];
          for (const appointment of scheduled) {
            if (await cancelAndRefund(tx, appointment)) cancelled.push(appointment);
          }
          return cancelled;
        },
        { timeout: 30000 }
      );

      cancelledAppointments = cancelled.length;

      // Tell the doctor and every patient whose appointment was cancelled
      const doctor = await db.user.findUnique({
        where: { id: doctorId },
        select: { name: true, email: true },
      });
      if (doctor) {
        const timeZone = await doctorTimeZone(doctorId);
        queueEmails([
          doctorSuspendedEmail(doctor, cancelled.length),
          ...cancelled.map((appointment) =>
            appointmentCancelledEmail(
              appointment,
              appointment.patient,
              "PATIENT",
              doctor,
              timeZone,
              "because the doctor is no longer available"
            )
          ),
        ]);
      }
    } else {
      const { count } = await db.user.updateMany({
        where: {
          id: doctorId,
          role: "DOCTOR",
          verificationStatus: "SUSPENDED",
        },
        data: {
          verificationStatus: "VERIFIED",
        },
      });

      if (count === 0) {
        throw new ActionError("Doctor not found or not suspended");
      }
    }

    revalidatePath("/admin");
    return { success: true, cancelledAppointments };
  } catch (error) {
    return actionError(error, "Failed to update doctor status");
  }
}

/**
 * Gets all pending payouts that need admin approval
 */
export async function getPendingPayouts() {
  const isAdmin = await verifyAdmin();
  if (!isAdmin) throw new Error("Unauthorized");

  try {
    const pendingPayouts = await db.payout.findMany({
      where: {
        status: "PROCESSING",
      },
      include: {
        doctor: {
          select: {
            id: true,
            name: true,
            email: true,
            specialty: true,
            credits: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return { payouts: pendingPayouts };
  } catch (error) {
    console.error("Failed to fetch pending payouts:", error);
    throw new Error("Failed to fetch pending payouts");
  }
}

/**
 * Approves a payout request and deducts credits from doctor's account
 */
export async function approvePayout(formData: FormData) {
  try {
    const isAdmin = await verifyAdmin();
    if (!isAdmin) throw new ActionError("Unauthorized");

    const payoutId = formString(formData, "payoutId");

    if (!payoutId) {
      throw new ActionError("Payout ID is required");
    }

    // Get admin user info
    const { userId } = await auth();
    if (!userId) throw new ActionError("Unauthorized");
    const admin = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    // Process the payout atomically: both steps below are conditional, so
    // two admins approving at once cannot deduct the credits twice
    await db.$transaction(async (tx) => {
      const payout = await tx.payout.findUnique({
        where: { id: payoutId },
      });

      // PROCESSING -> PROCESSED; matches no row if already processed
      const { count } = await tx.payout.updateMany({
        where: {
          id: payoutId,
          status: "PROCESSING",
        },
        data: {
          status: "PROCESSED",
          processedAt: new Date(),
          processedBy: admin?.id || "unknown",
        },
      });

      if (!payout || count === 0) {
        throw new ActionError("Payout request not found or already processed");
      }

      // Deduct credits only if the doctor still has enough
      const deducted = await tx.user.updateMany({
        where: {
          id: payout.doctorId,
          credits: { gte: payout.credits },
        },
        data: {
          credits: {
            decrement: payout.credits,
          },
        },
      });

      if (deducted.count === 0) {
        throw new ActionError(
          "Doctor doesn't have enough credits for this payout"
        );
      }

      // Create a transaction record for the deduction
      await tx.creditTransaction.create({
        data: {
          userId: payout.doctorId,
          amount: -payout.credits,
          type: "ADMIN_ADJUSTMENT",
        },
      });
    });

    revalidatePath("/admin");
    return { success: true };
  } catch (error) {
    return actionError(error, "Failed to approve payout");
  }
}
