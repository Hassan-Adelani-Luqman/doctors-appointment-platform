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
import { APPOINTMENT_CREDIT_COST } from "@/lib/credits";
import { cancelAndRefund } from "@/lib/appointments";
import { doctorTimeZone } from "@/lib/doctors";
import { queueEmails } from "@/lib/email";
import { appointmentCancelledEmail } from "@/lib/notifications";

const MAX_NOTES_LENGTH = 5000;
const RECENT_COMPLETED_LIMIT = 50;

/** True if the value is an IANA time zone the runtime knows, e.g. "Africa/Lagos". */
function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Set doctor's availability slots
 */
export async function setAvailabilitySlots(formData: FormData) {
  try {
    const { userId } = await auth();

    if (!userId) {
      throw new ActionError("Unauthorized");
    }

    // Get the doctor
    const doctor = await db.user.findUnique({
      where: {
        clerkUserId: userId,
        role: "DOCTOR",
      },
    });

    if (!doctor) {
      throw new ActionError("Doctor not found");
    }

    // Get form data
    const startTime = new Date(formString(formData, "startTime"));
    const endTime = new Date(formString(formData, "endTime"));
    const timeZone = formString(formData, "timeZone") || "UTC";

    // Validate input
    if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
      throw new ActionError("Start time and end time are required");
    }

    if (startTime >= endTime) {
      throw new ActionError("Start time must be before end time");
    }

    if (!isValidTimeZone(timeZone)) {
      throw new ActionError("Invalid time zone");
    }

    // Replace the doctor's availability (one daily window per doctor)
    const newSlot = await db.$transaction(async (tx) => {
      await tx.availability.deleteMany({
        where: {
          doctorId: doctor.id,
        },
      });

      return tx.availability.create({
        data: {
          doctorId: doctor.id,
          startTime,
          endTime,
          timeZone,
          status: "AVAILABLE",
        },
      });
    });

    revalidatePath("/doctor");
    return { success: true, slot: newSlot };
  } catch (error) {
    return actionError(error, "Failed to update availability");
  }
}

/**
 * Get doctor's current availability slots
 */
export async function getDoctorAvailability() {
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

    const availabilitySlots = await db.availability.findMany({
      where: {
        doctorId: doctor.id,
      },
      orderBy: {
        startTime: "asc",
      },
    });

    return { slots: availabilitySlots };
  } catch (error) {
    throw new Error("Failed to fetch availability slots " + errorMessage(error));
  }
}

/**
 * Get doctor's upcoming appointments and their most recent completed ones
 */

export async function getDoctorAppointments() {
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

    // Only the patient fields the dashboard shows
    const include = {
      patient: {
        select: { id: true, name: true, email: true, imageUrl: true },
      },
    };

    const [upcoming, completed] = await Promise.all([
      db.appointment.findMany({
        where: { doctorId: doctor.id, status: "SCHEDULED" },
        include,
        orderBy: { startTime: "asc" },
      }),
      db.appointment.findMany({
        where: { doctorId: doctor.id, status: "COMPLETED" },
        include,
        orderBy: { startTime: "desc" },
        take: RECENT_COMPLETED_LIMIT,
      }),
    ]);

    const appointments = [...upcoming, ...completed];

    return { appointments };
  } catch (error) {
    throw new Error("Failed to fetch appointments " + errorMessage(error));
  }
}

/**
 * Cancel an appointment (can be done by both doctor and patient)
 */
export async function cancelAppointment(formData: FormData) {
  try {
    const { userId } = await auth();

    if (!userId) {
      throw new ActionError("Unauthorized");
    }

    const user = await db.user.findUnique({
      where: {
        clerkUserId: userId,
      },
    });

    if (!user) {
      throw new ActionError("User not found");
    }

    const appointmentId = formString(formData, "appointmentId");

    if (!appointmentId) {
      throw new ActionError("Appointment ID is required");
    }

    // Find the appointment with both patient and doctor details
    const appointment = await db.appointment.findUnique({
      where: {
        id: appointmentId,
      },
      include: {
        patient: true,
        doctor: true,
      },
    });

    if (!appointment) {
      throw new ActionError("Appointment not found");
    }

    // Verify the user is either the doctor or the patient for this appointment
    if (appointment.doctorId !== user.id && appointment.patientId !== user.id) {
      throw new ActionError("You are not authorized to cancel this appointment");
    }

    // Only scheduled appointments can be cancelled (and refunded)
    if (appointment.status !== "SCHEDULED") {
      throw new ActionError("Only scheduled appointments can be cancelled");
    }

    // Patients cannot cancel (and get refunded) once the appointment has
    // started. Doctors still can, e.g. to refund a patient after a no-show
    // on the doctor's side; the cost then falls on the doctor.
    const isPatient = appointment.patientId === user.id;
    if (isPatient && new Date() >= new Date(appointment.startTime)) {
      throw new ActionError(
        "Appointments can no longer be cancelled once they have started"
      );
    }

    const cancelled = await db.$transaction((tx) =>
      cancelAndRefund(tx, appointment)
    );

    // A concurrent request already cancelled or completed it
    if (!cancelled) {
      throw new ActionError("Only scheduled appointments can be cancelled");
    }

    // Tell the other party
    queueEmails([
      isPatient
        ? appointmentCancelledEmail(
            appointment,
            appointment.doctor,
            "DOCTOR",
            appointment.patient,
            await doctorTimeZone(appointment.doctorId),
            "by the patient"
          )
        : appointmentCancelledEmail(
            appointment,
            appointment.patient,
            "PATIENT",
            appointment.doctor,
            await doctorTimeZone(appointment.doctorId),
            "by the doctor"
          ),
    ]);

    // Determine which path to revalidate based on user role
    if (user.role === "DOCTOR") {
      revalidatePath("/doctor");
    } else if (user.role === "PATIENT") {
      revalidatePath("/appointments");
    }

    return { success: true };
  } catch (error) {
    return actionError(error, "Failed to cancel appointment");
  }
}

/**
 * Add notes to an appointment
 */
export async function addAppointmentNotes(formData: FormData) {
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

    const appointmentId = formString(formData, "appointmentId");
    const notes = formString(formData, "notes");

    if (!appointmentId || !notes) {
      throw new ActionError("Appointment ID and notes are required");
    }

    if (notes.length > MAX_NOTES_LENGTH) {
      throw new ActionError(
        `Notes cannot exceed ${MAX_NOTES_LENGTH} characters`
      );
    }

    // Verify the appointment belongs to this doctor
    const appointment = await db.appointment.findUnique({
      where: {
        id: appointmentId,
        doctorId: doctor.id,
      },
    });

    if (!appointment) {
      throw new ActionError("Appointment not found");
    }

    // Update the appointment notes
    const updatedAppointment = await db.appointment.update({
      where: {
        id: appointmentId,
      },
      data: {
        notes,
      },
    });

    revalidatePath("/doctor");
    return { success: true, appointment: updatedAppointment };
  } catch (error) {
    return actionError(error, "Failed to save notes");
  }
}

/**
 * Mark an appointment as completed (only by doctor after end time)
 */
export async function markAppointmentCompleted(formData: FormData) {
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

    const appointmentId = formString(formData, "appointmentId");

    if (!appointmentId) {
      throw new ActionError("Appointment ID is required");
    }

    // Find the appointment
    const appointment = await db.appointment.findUnique({
      where: {
        id: appointmentId,
        doctorId: doctor.id, // Ensure appointment belongs to this doctor
      },
      include: {
        patient: true,
      },
    });

    if (!appointment) {
      throw new ActionError("Appointment not found or not authorized");
    }

    // Check if appointment is currently scheduled
    if (appointment.status !== "SCHEDULED") {
      throw new ActionError("Only scheduled appointments can be marked as completed");
    }

    // Check if current time is after the appointment end time
    const now = new Date();
    const appointmentEndTime = new Date(appointment.endTime);

    if (now < appointmentEndTime) {
      throw new ActionError(
        "Cannot mark appointment as completed before the scheduled end time"
      );
    }

    // Mark completed and pay the doctor, atomically and exactly once
    const updatedAppointment = await db.$transaction(async (tx) => {
      // SCHEDULED -> COMPLETED; matches no row if a concurrent request
      // already completed or cancelled it
      const { count } = await tx.appointment.updateMany({
        where: {
          id: appointmentId,
          doctorId: doctor.id,
          status: "SCHEDULED",
        },
        data: {
          status: "COMPLETED",
        },
      });

      if (count === 0) {
        throw new ActionError(
          "Only scheduled appointments can be marked as completed"
        );
      }

      // Pay the doctor unless they were already paid at booking (legacy)
      const paid = await tx.appointment.updateMany({
        where: {
          id: appointmentId,
          doctorCredited: false,
        },
        data: {
          doctorCredited: true,
        },
      });

      if (paid.count === 1) {
        await tx.user.update({
          where: { id: doctor.id },
          data: { credits: { increment: APPOINTMENT_CREDIT_COST } },
        });

        await tx.creditTransaction.create({
          data: {
            userId: doctor.id,
            amount: APPOINTMENT_CREDIT_COST,
            type: "APPOINTMENT_DEDUCTION",
          },
        });
      }

      return tx.appointment.findUnique({ where: { id: appointmentId } });
    });

    revalidatePath("/doctor");
    return { success: true, appointment: updatedAppointment };
  } catch (error) {
    return actionError(error, "Failed to mark appointment as completed");
  }
}
