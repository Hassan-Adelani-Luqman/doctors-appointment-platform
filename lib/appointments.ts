import "server-only";

import type { Appointment, Prisma } from "@prisma/client";
import { APPOINTMENT_CREDIT_COST } from "@/lib/credits";
import { db } from "@/lib/prisma";

/**
 * Cancels a scheduled appointment and refunds the patient, inside the
 * caller's transaction. Returns false, changing nothing, if the appointment
 * is no longer scheduled (for example a concurrent request already
 * cancelled or completed it), so a refund can never be applied twice.
 *
 * Appointments booked before doctors were paid on completion credited the
 * doctor at booking; for those the doctor's credits are taken back.
 */
export async function cancelAndRefund(
  tx: Prisma.TransactionClient,
  appointment: Appointment
): Promise<boolean> {
  // Lock the doctor's row first, matching the lock order used by booking and
  // suspension (doctor, then appointment and patient), to avoid deadlocks
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${appointment.doctorId} FOR UPDATE`;

  const doctorWasCredited = appointment.doctorCredited;

  // Conditionally flip SCHEDULED -> CANCELLED
  const { count } = await tx.appointment.updateMany({
    where: {
      id: appointment.id,
      status: "SCHEDULED",
      doctorCredited: doctorWasCredited,
    },
    data: {
      status: "CANCELLED",
      doctorCredited: false,
    },
  });

  if (count === 0) return false;

  const ledger: Prisma.CreditTransactionCreateManyInput[] = [
    {
      userId: appointment.patientId,
      amount: APPOINTMENT_CREDIT_COST,
      type: "APPOINTMENT_DEDUCTION",
    },
  ];

  if (doctorWasCredited) {
    await tx.user.update({
      where: { id: appointment.doctorId },
      data: { credits: { decrement: APPOINTMENT_CREDIT_COST } },
    });
    ledger.push({
      userId: appointment.doctorId,
      amount: -APPOINTMENT_CREDIT_COST,
      type: "APPOINTMENT_DEDUCTION",
    });
  }

  // Refund the patient
  await tx.user.update({
    where: { id: appointment.patientId },
    data: { credits: { increment: APPOINTMENT_CREDIT_COST } },
  });

  await tx.creditTransaction.createMany({ data: ledger });

  return true;
}

/**
 * Marks a scheduled appointment completed and pays the doctor, inside the
 * caller's transaction. Returns false, changing nothing, if the appointment
 * is no longer scheduled (for example it was completed or cancelled at the
 * same moment), so the doctor can never be paid twice.
 */
export async function completeAndPay(
  tx: Prisma.TransactionClient,
  appointment: Pick<Appointment, "id" | "doctorId">
): Promise<boolean> {
  // SCHEDULED -> COMPLETED
  const { count } = await tx.appointment.updateMany({
    where: {
      id: appointment.id,
      doctorId: appointment.doctorId,
      status: "SCHEDULED",
    },
    data: {
      status: "COMPLETED",
    },
  });

  if (count === 0) return false;

  // Pay the doctor unless they were already paid at booking (legacy)
  const paid = await tx.appointment.updateMany({
    where: {
      id: appointment.id,
      doctorCredited: false,
    },
    data: {
      doctorCredited: true,
    },
  });

  if (paid.count === 1) {
    await tx.user.update({
      where: { id: appointment.doctorId },
      data: { credits: { increment: APPOINTMENT_CREDIT_COST } },
    });

    await tx.creditTransaction.create({
      data: {
        userId: appointment.doctorId,
        amount: APPOINTMENT_CREDIT_COST,
        type: "APPOINTMENT_DEDUCTION",
      },
    });
  }

  return true;
}

/** How long after its end a forgotten appointment is completed automatically. */
export const AUTO_COMPLETE_AFTER_MS = 24 * 60 * 60 * 1000;

/** The most appointments one run completes, to stay within function limits. */
const AUTO_COMPLETE_BATCH = 500;

/**
 * Completes appointments the doctor never marked, once they ended more than
 * AUTO_COMPLETE_AFTER_MS ago, so the doctor is paid and the patient's held
 * credits are settled. Run daily by the Vercel cron job.
 * Returns how many appointments were completed.
 */
export async function autoCompleteAppointments(now = new Date()): Promise<number> {
  const overdue = await db.appointment.findMany({
    where: {
      status: "SCHEDULED",
      endTime: { lt: new Date(now.getTime() - AUTO_COMPLETE_AFTER_MS) },
    },
    select: { id: true, doctorId: true },
    orderBy: { endTime: "asc" },
    take: AUTO_COMPLETE_BATCH,
  });

  let completed = 0;
  for (const appointment of overdue) {
    // One transaction each, so one failure does not undo the others
    if (await db.$transaction((tx) => completeAndPay(tx, appointment))) {
      completed++;
    }
  }
  return completed;
}
