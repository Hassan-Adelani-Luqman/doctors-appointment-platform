import "server-only";

import { format } from "date-fns";
import { TZDate } from "@date-fns/tz";
import type { Email } from "@/lib/email";

type Person = { name: string | null; email: string };
type Doctor = Person & { specialty?: string | null };
type Slot = { startTime: Date; endTime: Date };

const SIGN_OFF = "\n\nThe MediMeet team";

/** The app's public URL: NEXT_PUBLIC_APP_URL, else Vercel's production URL. */
function appUrl(): string | undefined {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (configured) return configured;

  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return vercelHost ? `https://${vercelHost}` : undefined;
}

/** A link into the app, or nothing if its URL is unknown. */
function link(label: string, path: string): string {
  const base = appUrl();
  return base ? `\n\n${label}: ${base}${path}` : "";
}

/** e.g. "Tuesday, December 23 at 9:00 AM (Africa/Lagos time)" */
function when(slot: Slot, timeZone: string): string {
  const start = new TZDate(slot.startTime, timeZone);
  return `${format(start, "EEEE, MMMM d 'at' h:mm a")} (${timeZone} time)`;
}

const hello = (person: Person) => `Hello ${person.name ?? "there"},`;

export function doctorReviewedEmail(
  doctor: Person,
  status: "VERIFIED" | "REJECTED"
): Email {
  if (status === "VERIFIED") {
    return {
      to: doctor.email,
      subject: "Your MediMeet doctor account is verified",
      text:
        `${hello(doctor)}\n\nGood news: your application has been approved. ` +
        "Set your availability so patients can start booking consultations with you." +
        link("Open your dashboard", "/doctor") +
        SIGN_OFF,
    };
  }

  return {
    to: doctor.email,
    subject: "Your MediMeet application needs changes",
    text:
      `${hello(doctor)}\n\nWe reviewed your application and couldn't approve it yet. ` +
      "Common reasons are unclear credential documents or missing details. " +
      "You can update your application and resubmit it for review." +
      link("Update your application", "/doctor/update-profile") +
      SIGN_OFF,
  };
}

export function appointmentBookedEmails(
  slot: Slot,
  patient: Person,
  doctor: Doctor,
  timeZone: string
): Email[] {
  const time = when(slot, timeZone);
  return [
    {
      to: patient.email,
      subject: `Appointment booked with Dr. ${doctor.name}`,
      text:
        `${hello(patient)}\n\nYour video consultation with Dr. ${doctor.name}` +
        `${doctor.specialty ? ` (${doctor.specialty})` : ""} is booked for ${time}. ` +
        "You can join the call from your appointments page 30 minutes before it starts." +
        link("Your appointments", "/appointments") +
        SIGN_OFF,
    },
    {
      to: doctor.email,
      subject: `New appointment with ${patient.name}`,
      text:
        `${hello(doctor)}\n\n${patient.name} has booked a video consultation with you ` +
        `for ${time}.` +
        link("Your dashboard", "/doctor") +
        SIGN_OFF,
    },
  ];
}

/**
 * Tells the recipient that an appointment was cancelled and, for patients,
 * that their credits were refunded.
 */
export function appointmentCancelledEmail(
  slot: Slot,
  recipient: Person,
  recipientRole: "PATIENT" | "DOCTOR",
  otherParty: Person,
  timeZone: string,
  reason?: string
): Email {
  const withWhom =
    recipientRole === "PATIENT" ? `Dr. ${otherParty.name}` : otherParty.name;

  return {
    to: recipient.email,
    subject: `Appointment with ${withWhom} cancelled`,
    text:
      `${hello(recipient)}\n\nYour appointment with ${withWhom} on ` +
      `${when(slot, timeZone)} has been cancelled${reason ? ` ${reason}` : ""}.` +
      (recipientRole === "PATIENT"
        ? " The credits you paid have been refunded to your account." +
          link("Book another consultation", "/doctors")
        : "") +
      SIGN_OFF,
  };
}

export function doctorSuspendedEmail(doctor: Person, cancelledAppointments: number): Email {
  return {
    to: doctor.email,
    subject: "Your MediMeet doctor account has been suspended",
    text:
      `${hello(doctor)}\n\nYour doctor account has been suspended by our team, ` +
      "so patients can't book appointments with you for now." +
      (cancelledAppointments > 0
        ? ` Your ${cancelledAppointments} scheduled appointment${cancelledAppointments === 1 ? " was" : "s were"} cancelled and the patients refunded.`
        : "") +
      " Please contact our support team if you have questions." +
      SIGN_OFF,
  };
}
