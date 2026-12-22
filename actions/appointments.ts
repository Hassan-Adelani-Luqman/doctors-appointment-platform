"use server";

import { db } from "@/lib/prisma";
import type { User } from "@prisma/client";
import {
  ActionError,
  actionError,
  errorMessage,
  formString,
} from "@/lib/action-result";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { APPOINTMENT_CREDIT_COST } from "@/lib/credits";
import { createVideoSession } from "@/lib/video";
import { doctorTimeZone, getVerifiedDoctor } from "@/lib/doctors";
import { queueEmails } from "@/lib/email";
import { appointmentBookedEmails } from "@/lib/notifications";
import { format } from "date-fns";
import { TZDate } from "@date-fns/tz";

const MAX_DESCRIPTION_LENGTH = 1000;

/**
 * Book a new appointment with a doctor
 */
export async function bookAppointment(formData: FormData) {
  try {
    const { userId } = await auth();

    if (!userId) {
      throw new ActionError("Unauthorized");
    }

    // Get the patient user
    const patient = await db.user.findUnique({
      where: {
        clerkUserId: userId,
        role: "PATIENT",
      },
    });

    if (!patient) {
      throw new ActionError("Patient not found");
    }

    // Parse form data
    const doctorId = formString(formData, "doctorId");
    const rawStart = formString(formData, "startTime");
    const rawEnd = formString(formData, "endTime");
    const startTime = new Date(rawStart);
    const endTime = new Date(rawEnd);
    const patientDescription = formString(formData, "description") || null;

    // Validate input (note: an invalid Date object is truthy, so check NaN)
    if (
      !doctorId ||
      !rawStart ||
      !rawEnd ||
      isNaN(startTime.getTime()) ||
      isNaN(endTime.getTime())
    ) {
      throw new ActionError("Doctor, start time, and end time are required");
    }

    if (
      patientDescription &&
      patientDescription.length > MAX_DESCRIPTION_LENGTH
    ) {
      throw new ActionError(
        `Description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters`
      );
    }

    // Check if the doctor exists and is verified
    const doctor = await db.user.findUnique({
      where: {
        id: doctorId,
        role: "DOCTOR",
        verificationStatus: "VERIFIED",
      },
    });

    if (!doctor) {
      throw new ActionError("Doctor not found or not verified");
    }

    // The requested slot must be one the server itself offers: in the future,
    // 30 minutes long, inside the doctor's availability, and not already booked.
    const availableDays = await buildAvailableDays(doctor);
    const isOfferedSlot = availableDays.some((day) =>
      day.slots.some(
        (slot) =>
          slot.startTime === startTime.toISOString() &&
          slot.endTime === endTime.toISOString()
      )
    );

    if (!isOfferedSlot) {
      throw new ActionError("This time slot is not available");
    }

    // Fail fast before creating a video session (re-checked atomically below)
    if (patient.credits < APPOINTMENT_CREDIT_COST) {
      throw new ActionError("Insufficient credits to book an appointment");
    }

    // Create a new Vonage Video API session. Done outside the transaction
    // because it is an external call; if booking fails afterwards the unused
    // session simply expires.
    const sessionId = await createVideoSession();

    // Check availability, take the patient's credits and create the
    // appointment atomically
    const appointment = await db.$transaction(async (tx) => {
      // Lock the doctor's row so concurrent bookings for this doctor run one
      // at a time; the overlap check below then cannot race. Re-check the
      // doctor's status under the lock, so a booking cannot slip in while an
      // admin is suspending the doctor.
      const [lockedDoctor] = await tx.$queryRaw<{ status: string }[]>`
        SELECT "verificationStatus"::text AS "status" FROM "User"
        WHERE "id" = ${doctor.id} FOR UPDATE
      `;

      if (lockedDoctor?.status !== "VERIFIED") {
        throw new ActionError("This doctor is not accepting appointments");
      }

      // Reject if any scheduled appointment overlaps [startTime, endTime)
      const overlappingAppointment = await tx.appointment.findFirst({
        where: {
          doctorId: doctor.id,
          status: "SCHEDULED",
          startTime: { lt: endTime },
          endTime: { gt: startTime },
        },
      });

      if (overlappingAppointment) {
        throw new ActionError("This time slot is already booked");
      }

      // Deduct credits only if the patient still has enough. The condition is
      // evaluated atomically, so concurrent bookings cannot overdraw.
      const { count } = await tx.user.updateMany({
        where: {
          id: patient.id,
          credits: { gte: APPOINTMENT_CREDIT_COST },
        },
        data: {
          credits: { decrement: APPOINTMENT_CREDIT_COST },
        },
      });

      if (count === 0) {
        throw new ActionError("Insufficient credits to book an appointment");
      }

      // The doctor is paid when the appointment is completed, not now
      await tx.creditTransaction.create({
        data: {
          userId: patient.id,
          amount: -APPOINTMENT_CREDIT_COST,
          type: "APPOINTMENT_DEDUCTION",
        },
      });

      return tx.appointment.create({
        data: {
          patientId: patient.id,
          doctorId: doctor.id,
          startTime,
          endTime,
          patientDescription,
          status: "SCHEDULED",
          videoSessionId: sessionId, // Store the Vonage session ID
        },
      });
    });

    queueEmails(
      appointmentBookedEmails(
        appointment,
        patient,
        doctor,
        await doctorTimeZone(doctor.id)
      )
    );

    revalidatePath("/appointments");
    return { success: true, appointment: appointment };
  } catch (error) {
    return actionError(error, "Failed to book appointment");
  }
}

/**
 * Get available time slots for booking for the next 4 days
 */
export async function getAvailableTimeSlots(doctorId: string) {
  try {
    // Validate doctor existence and verification
    const doctor = await getVerifiedDoctor(doctorId);

    if (!doctor) {
      throw new Error("Doctor not found or not verified");
    }

    try {
      return { days: await buildAvailableDays(doctor) };
    } catch (error) {
      // A doctor who has not set their hours yet simply has no slots
      if (error instanceof ActionError) return { days: [] };
      throw error;
    }
  } catch (error) {
    console.error("Failed to fetch available slots:", error);
    throw new Error("Failed to fetch available time slots: " + errorMessage(error));
  }
}

const SLOT_MINUTES = 30;
const BOOKING_WINDOW_DAYS = 4;

/**
 * Build the bookable 30-minute slots for a verified doctor over the next 4 days.
 * Used both to show slots and to validate bookings, so a booking can only
 * succeed for a slot the server would actually offer. Not exported, so it is
 * not callable as a server action.
 *
 * The doctor's hours are interpreted as wall-clock times in the doctor's own
 * time zone, so slots do not depend on the server's time zone and stay at the
 * same local time across daylight-saving changes.
 */
async function buildAvailableDays(doctor: User) {
  // Fetch a single availability record
  const availability = await db.availability.findFirst({
    where: {
      doctorId: doctor.id,
      status: "AVAILABLE",
    },
  });

  if (!availability) {
    throw new ActionError("No availability set by doctor");
  }

  const timeZone = availability.timeZone || "UTC";

  // Working hours as minutes after midnight, in the doctor's time zone
  const toWallClockMinutes = (date: Date) => {
    const local = new TZDate(date, timeZone);
    return local.getHours() * 60 + local.getMinutes();
  };
  const startMinutes = toWallClockMinutes(availability.startTime);
  let endMinutes = toWallClockMinutes(availability.endTime);
  if (endMinutes <= startMinutes) {
    endMinutes += 24 * 60; // hours cross midnight
  }

  const now = new Date();
  const today = new TZDate(now, timeZone);
  const [year, month, date] = [
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  ];

  // Existing appointments that could overlap the booking window
  const windowEnd = new TZDate(
    year,
    month,
    date + BOOKING_WINDOW_DAYS + 1,
    timeZone
  );
  const existingAppointments = await db.appointment.findMany({
    where: {
      doctorId: doctor.id,
      status: "SCHEDULED",
      startTime: { lt: windowEnd },
      endTime: { gt: now },
    },
  });

  const slotMs = SLOT_MINUTES * 60 * 1000;
  const days = [];

  for (let i = 0; i < BOOKING_WINDOW_DAYS; i++) {
    // Midnight plus N minutes on day i, resolved in the doctor's time zone
    // (TZDate normalises overflow and applies the right UTC offset for DST)
    const dayStart = new TZDate(year, month, date + i, 0, startMinutes, timeZone);
    const dayEnd = new TZDate(year, month, date + i, 0, endMinutes, timeZone);
    const calendarDay = new TZDate(year, month, date + i, timeZone);

    const slots = [];

    for (
      let t = dayStart.getTime();
      t + slotMs <= dayEnd.getTime();
      t += slotMs
    ) {
      // Plain Dates: TZDate#toISOString would include an offset, and slot
      // ISO strings must match what bookAppointment compares against
      const slotStart = new Date(t);
      const slotEnd = new Date(t + slotMs);

      // Skip past slots
      if (slotStart < now) continue;

      const overlaps = existingAppointments.some(
        (appointment) =>
          slotStart < appointment.endTime && slotEnd > appointment.startTime
      );

      if (!overlaps) {
        slots.push({
          startTime: slotStart.toISOString(),
          endTime: slotEnd.toISOString(),
        });
      }
    }

    days.push({
      date: format(calendarDay, "yyyy-MM-dd"), // the doctor's calendar day
      displayDate: format(calendarDay, "EEEE, MMMM d"),
      slots,
    });
  }

  return days;
}
