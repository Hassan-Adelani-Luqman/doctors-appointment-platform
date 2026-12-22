"use server";

import { db } from "@/lib/prisma";
import { ActionError, actionError, formString } from "@/lib/action-result";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { APPOINTMENT_CREDIT_COST } from "@/lib/credits";
import { Vonage } from "@vonage/server-sdk";
import { addDays, addMinutes, format, isBefore, endOfDay } from "date-fns";
import { Auth } from "@vonage/auth";

// Initialize Vonage Video API client
const credentials = new Auth({
  applicationId: process.env.NEXT_PUBLIC_VONAGE_APPLICATION_ID,
  privateKey: process.env.VONAGE_PRIVATE_KEY,
});
const options = {};
const vonage = new Vonage(credentials, options);

const MAX_DESCRIPTION_LENGTH = 1000;

/**
 * Book a new appointment with a doctor
 */
export async function bookAppointment(formData) {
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

    // Check availability, move credits and create the appointment atomically
    const appointment = await db.$transaction(async (tx) => {
      // Lock the doctor's row so concurrent bookings for this doctor run one
      // at a time; the overlap check below then cannot race.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${doctor.id} FOR UPDATE`;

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

      await tx.user.update({
        where: { id: doctor.id },
        data: {
          credits: { increment: APPOINTMENT_CREDIT_COST },
        },
      });

      await tx.creditTransaction.createMany({
        data: [
          {
            userId: patient.id,
            amount: -APPOINTMENT_CREDIT_COST,
            type: "APPOINTMENT_DEDUCTION",
          },
          {
            userId: doctor.id,
            amount: APPOINTMENT_CREDIT_COST,
            type: "APPOINTMENT_DEDUCTION",
          },
        ],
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

    revalidatePath("/appointments");
    return { success: true, appointment: appointment };
  } catch (error) {
    return actionError(error, "Failed to book appointment");
  }
}

/**
 * Generate a Vonage Video API session
 */
async function createVideoSession() {
  try {
    const session = await vonage.video.createSession({ mediaMode: "routed" });
    return session.sessionId;
  } catch (error) {
    throw new Error("Failed to create video session: " + error.message);
  }
}

/**
 * Generate a token for a video session
 * This will be called when either doctor or patient is about to join the call
 */
export async function generateVideoToken(formData) {
  const { userId } = await auth();

  if (!userId) {
    throw new Error("Unauthorized");
  }

  try {
    const user = await db.user.findUnique({
      where: {
        clerkUserId: userId,
      },
    });

    if (!user) {
      throw new Error("User not found");
    }

    const appointmentId = formData.get("appointmentId");

    if (!appointmentId) {
      throw new Error("Appointment ID is required");
    }

    // Find the appointment and verify the user is part of it
    const appointment = await db.appointment.findUnique({
      where: {
        id: appointmentId,
      },
    });

    if (!appointment) {
      throw new Error("Appointment not found");
    }

    // Verify the user is either the doctor or the patient for this appointment
    if (appointment.doctorId !== user.id && appointment.patientId !== user.id) {
      throw new Error("You are not authorized to join this call");
    }

    // Verify the appointment is scheduled
    if (appointment.status !== "SCHEDULED") {
      throw new Error("This appointment is not currently scheduled");
    }

    // Verify the appointment is within a valid time range (e.g., starting 5 minutes before scheduled time)
    const now = new Date();
    const appointmentTime = new Date(appointment.startTime);
    const timeDifference = (appointmentTime - now) / (1000 * 60); // difference in minutes

    if (timeDifference > 30) {
      throw new Error(
        "The call will be available 30 minutes before the scheduled time"
      );
    }

    // Generate a token for the video session
    // Token expires 2 hours after the appointment start time
    const appointmentEndTime = new Date(appointment.endTime);
    const expirationTime =
      Math.floor(appointmentEndTime.getTime() / 1000) + 60 * 60; // 1 hour after end time

    // Use user's name and role as connection data
    const connectionData = JSON.stringify({
      name: user.name,
      role: user.role,
      userId: user.id,
    });

    // Generate the token with appropriate role and expiration
    const token = vonage.video.generateClientToken(appointment.videoSessionId, {
      role: "publisher", // Both doctor and patient can publish streams
      expireTime: expirationTime,
      data: connectionData,
    });

    // Update the appointment with the token
    await db.appointment.update({
      where: {
        id: appointmentId,
      },
      data: {
        videoSessionToken: token,
      },
    });

    return {
      success: true,
      videoSessionId: appointment.videoSessionId,
      token: token,
    };
  } catch (error) {
    console.error("Failed to generate video token:", error);
    throw new Error("Failed to generate video token:" + error.message);
  }
}

/**
 * Get doctor by ID
 */
export async function getDoctorById(doctorId) {
  try {
    const doctor = await db.user.findUnique({
      where: {
        id: doctorId,
        role: "DOCTOR",
        verificationStatus: "VERIFIED",
      },
    });

    if (!doctor) {
      throw new Error("Doctor not found");
    }

    return { doctor };
  } catch (error) {
    console.error("Failed to fetch doctor:", error);
    throw new Error("Failed to fetch doctor details");
  }
}

/**
 * Get available time slots for booking for the next 4 days
 */
export async function getAvailableTimeSlots(doctorId) {
  try {
    // Validate doctor existence and verification
    const doctor = await db.user.findUnique({
      where: {
        id: doctorId,
        role: "DOCTOR",
        verificationStatus: "VERIFIED",
      },
    });

    if (!doctor) {
      throw new Error("Doctor not found or not verified");
    }

    return { days: await buildAvailableDays(doctor) };
  } catch (error) {
    console.error("Failed to fetch available slots:", error);
    throw new Error("Failed to fetch available time slots: " + error.message);
  }
}

/**
 * Build the bookable 30-minute slots for a verified doctor over the next 4 days.
 * Used both to show slots and to validate bookings, so a booking can only
 * succeed for a slot the server would actually offer. Not exported, so it is
 * not callable as a server action.
 */
async function buildAvailableDays(doctor) {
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

  // Get the next 4 days
  const now = new Date();
  const days = [now, addDays(now, 1), addDays(now, 2), addDays(now, 3)];

  // Fetch existing appointments for the doctor over the next 4 days
  const lastDay = endOfDay(days[3]);
  const existingAppointments = await db.appointment.findMany({
    where: {
      doctorId: doctor.id,
      status: "SCHEDULED",
      startTime: {
        lte: lastDay,
      },
    },
  });

  const availableSlotsByDay = {};

  // For each of the next 4 days, generate available slots
  for (const day of days) {
    const dayString = format(day, "yyyy-MM-dd");
    availableSlotsByDay[dayString] = [];

    // Create a copy of the availability start/end times for this day
    const availabilityStart = new Date(availability.startTime);
    const availabilityEnd = new Date(availability.endTime);

    // Set the day to the current day we're processing
    availabilityStart.setFullYear(
      day.getFullYear(),
      day.getMonth(),
      day.getDate()
    );
    availabilityEnd.setFullYear(
      day.getFullYear(),
      day.getMonth(),
      day.getDate()
    );

    let current = new Date(availabilityStart);
    const end = new Date(availabilityEnd);

    while (
      isBefore(addMinutes(current, 30), end) ||
      +addMinutes(current, 30) === +end
    ) {
      const next = addMinutes(current, 30);

      // Skip past slots
      if (isBefore(current, now)) {
        current = next;
        continue;
      }

      const overlaps = existingAppointments.some((appointment) => {
        const aStart = new Date(appointment.startTime);
        const aEnd = new Date(appointment.endTime);

        return (
          (current >= aStart && current < aEnd) ||
          (next > aStart && next <= aEnd) ||
          (current <= aStart && next >= aEnd)
        );
      });

      if (!overlaps) {
        availableSlotsByDay[dayString].push({
          startTime: current.toISOString(),
          endTime: next.toISOString(),
          formatted: `${format(current, "h:mm a")} - ${format(
            next,
            "h:mm a"
          )}`,
          day: format(current, "EEEE, MMMM d"),
        });
      }

      current = next;
    }
  }

  // Convert to array of slots grouped by day for easier consumption by the UI
  const result = Object.entries(availableSlotsByDay).map(([date, slots]) => ({
    date,
    displayDate:
      slots.length > 0
        ? slots[0].day
        : format(new Date(date), "EEEE, MMMM d"),
    slots,
  }));

  return result;
}
