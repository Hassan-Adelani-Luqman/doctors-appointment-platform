import "server-only";

import type { Appointment, Prisma } from "@prisma/client";
import { APPOINTMENT_CREDIT_COST } from "@/lib/credits";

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
