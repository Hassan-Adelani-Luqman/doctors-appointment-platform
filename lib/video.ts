import "server-only";

import { auth } from "@clerk/nextjs/server";
import { Auth } from "@vonage/auth";
import { Vonage } from "@vonage/server-sdk";
import { db } from "@/lib/prisma";

// Initialize Vonage Video API client
const vonage = new Vonage(
  new Auth({
    applicationId: process.env.NEXT_PUBLIC_VONAGE_APPLICATION_ID,
    // Hosting dashboards often store the key on one line with literal "\n"
    // escapes; turn those back into newlines
    privateKey: process.env.VONAGE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  }),
  {}
);

// Participants can join from 30 minutes before the start until 30 minutes
// after the scheduled end (for consultations that overrun)
const JOIN_BEFORE_MS = 30 * 60 * 1000;
const JOIN_AFTER_END_MS = 30 * 60 * 1000;
// Tokens stay valid for an hour after the scheduled end
const TOKEN_AFTER_END_SECONDS = 60 * 60;

/**
 * Create a Vonage Video API session for a new appointment.
 * @returns {Promise<string>} the session ID
 */
export async function createVideoSession() {
  // Routed (media through Vonage's servers) is the SDK default. The old
  // { mediaMode: "routed" } sent an invalid p2p.preference value: the SDK
  // expects MediaMode.ROUTED, whose value is "disabled".
  const session = await vonage.video.createSession();
  return session.sessionId;
}

/**
 * Check that the signed-in user may join the video call for an appointment
 * right now, and if so generate a token for it.
 *
 * Runs on the server when the video call page renders, so the token is never
 * put in a URL, logged, or stored.
 *
 * @returns {Promise<
 *   | { error: string }
 *   | { appId: string, sessionId: string, token: string, backHref: string }
 * >}
 */
/** Either why the user cannot join, or what the call page needs to connect. */
export type VideoCallAccess =
  | { error: string; backHref?: string }
  | {
      error?: undefined;
      appId: string;
      sessionId: string;
      token: string;
      backHref: string;
    };

export async function getVideoCallAccess(
  appointmentId: unknown
): Promise<VideoCallAccess> {
  const { userId } = await auth();

  if (!userId) {
    return { error: "Please sign in to join this call." };
  }

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });

  if (!user) {
    return { error: "User not found." };
  }

  const backHref = user.role === "DOCTOR" ? "/doctor" : "/appointments";

  const appointment =
    typeof appointmentId === "string"
      ? await db.appointment.findUnique({ where: { id: appointmentId } })
      : null;

  // Same message whether the appointment does not exist or belongs to
  // someone else, so appointment IDs cannot be probed
  if (
    !appointment ||
    (appointment.doctorId !== user.id && appointment.patientId !== user.id)
  ) {
    return { error: "Appointment not found.", backHref };
  }

  if (appointment.status !== "SCHEDULED" || !appointment.videoSessionId) {
    return { error: "This appointment is not currently scheduled.", backHref };
  }

  const now = Date.now();

  if (now < appointment.startTime.getTime() - JOIN_BEFORE_MS) {
    return {
      error: "The call will be available 30 minutes before the scheduled time.",
      backHref,
    };
  }

  if (now > appointment.endTime.getTime() + JOIN_AFTER_END_MS) {
    return { error: "This appointment has ended.", backHref };
  }

  const token = vonage.video.generateClientToken(appointment.videoSessionId, {
    role: "publisher", // Both doctor and patient can publish streams
    expireTime:
      Math.floor(appointment.endTime.getTime() / 1000) +
      TOKEN_AFTER_END_SECONDS,
    data: JSON.stringify({
      name: user.name,
      role: user.role,
      userId: user.id,
    }),
  });

  const appId = process.env.NEXT_PUBLIC_VONAGE_APPLICATION_ID;
  if (!appId) {
    console.error("NEXT_PUBLIC_VONAGE_APPLICATION_ID is not set");
    return { error: "Video calls are not available right now.", backHref };
  }

  return {
    appId,
    sessionId: appointment.videoSessionId,
    token,
    backHref,
  };
}
