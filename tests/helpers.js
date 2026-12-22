import { AsyncLocalStorage } from "node:async_hooks";
import { db } from "@/lib/prisma";

/** The signed-in Clerk session the mocked auth() reports. */
export const session = new AsyncLocalStorage();

/** Runs fn as the user with this ID (null = signed out), on a Clerk plan. */
export const asUser = (id, fn, plan) =>
  session.run({ userId: id ? `clerk_${id}` : null, plan }, fn);

/** Runs fn with a Clerk profile, for code that calls currentUser(). */
export const asClerkUser = (clerkUser, fn) =>
  session.run({ userId: clerkUser.id, clerkUser }, fn);

/** Emails queued by the code under test (the mock records them). */
export const sentEmails = [];

/** Controls and records the mocked Vonage client. */
export const vonage = {
  fail: false,
  lastTokenOpts: null,
  sessions: 0,
  barrier: null,
  /**
   * Makes the next n session requests wait for each other. Bookings create
   * their session just before their transaction, so this lines concurrent
   * bookings up to enter their transactions at the same moment.
   */
  holdSessions(n) {
    let release;
    const released = new Promise((resolve) => (release = resolve));
    vonage.barrier = { remaining: n, release, released };
  },
  video: {
    createSession: async () => {
      if (vonage.fail) {
        throw new Error("vonage internal: 500 upstream secret detail");
      }
      const barrier = vonage.barrier;
      if (barrier) {
        if (--barrier.remaining === 0) {
          vonage.barrier = null;
          barrier.release();
        }
        await barrier.released;
      }
      return { sessionId: `sess-${++vonage.sessions}` };
    },
    generateClientToken: (sessionId, opts) => {
      vonage.lastTokenOpts = { sessionId, ...opts };
      return `tok-${sessionId}`;
    },
  },
};

export function fd(values) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.append(key, value);
  }
  return formData;
}

/**
 * Runs action calls concurrently. Actions report failures as
 * { success: false, error }, so a thrown error fails the test.
 */
export async function settle(promises) {
  const results = await Promise.all(promises);
  return {
    ok: results.filter((r) => r?.success !== false).length,
    errors: results.filter((r) => r?.success === false).map((r) => r.error),
  };
}

export const credits = async (id) =>
  (await db.user.findUnique({ where: { id } })).credits;

export async function resetDb() {
  await db.$executeRawUnsafe(
    'TRUNCATE "User", "Appointment", "Availability", "CreditTransaction", "Payout" CASCADE'
  );
  vonage.fail = false;
  vonage.lastTokenOpts = null;
  vonage.barrier = null;
  sentEmails.length = 0;
}

export const mkUser = (id, role, extra = {}) =>
  db.user.create({
    data: {
      id,
      clerkUserId: `clerk_${id}`,
      email: `${id}@test.local`,
      name: id,
      role,
      credits: 0,
      ...extra,
    },
  });

export const mkPatient = (id, credits = 2) =>
  mkUser(id, "PATIENT", { credits });

/** A verified doctor available 00:00-23:30 UTC every day. */
export async function mkDoctor(id, extra = {}) {
  const doctor = await mkUser(id, "DOCTOR", {
    verificationStatus: "VERIFIED",
    specialty: "Cardiology",
    experience: 5,
    ...extra,
  });
  await db.availability.create({
    data: {
      doctorId: id,
      startTime: new Date("2026-01-01T00:00:00Z"),
      endTime: new Date("2026-01-01T23:30:00Z"),
      timeZone: "UTC",
    },
  });
  return doctor;
}

const MINUTE = 60 * 1000;

/** Creates an appointment starting this many minutes from now. */
export const mkAppointment = (patientId, doctorId, startInMinutes, extra = {}) =>
  db.appointment.create({
    data: {
      patientId,
      doctorId,
      startTime: new Date(Date.now() + startInMinutes * MINUTE),
      endTime: new Date(Date.now() + (startInMinutes + 30) * MINUTE),
      ...extra,
    },
  });
