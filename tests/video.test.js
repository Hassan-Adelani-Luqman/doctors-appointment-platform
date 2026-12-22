import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getVideoCallAccess } from "@/lib/video";
import { asUser, mkAppointment, mkDoctor, mkPatient, resetDb, vonage } from "./helpers.js";

const call = (startInMinutes, extra = {}) =>
  mkAppointment("p1", "doc", startInMinutes, {
    videoSessionId: `sess-${startInMinutes}`,
    ...extra,
  });

const access = (userId, appointmentId) => asUser(userId, () => getVideoCallAccess(appointmentId));

describe("video call access", () => {
  beforeEach(async () => {
    vi.stubEnv("NEXT_PUBLIC_VONAGE_APPLICATION_ID", "test-app-id");
    await resetDb();
    await mkDoctor("doc");
    await mkPatient("p1");
    await mkPatient("p2");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("gives participants a server-generated token from 30 minutes before the start", async () => {
    const appointment = await call(10);

    const patient = await access("p1", appointment.id);
    expect(patient).toMatchObject({
      appId: "test-app-id",
      token: "tok-sess-10",
      sessionId: "sess-10",
      backHref: "/appointments",
    });
    // Valid until an hour after the scheduled end
    expect(vonage.lastTokenOpts.expireTime).toBe(
      Math.floor(appointment.endTime.getTime() / 1000) + 3600
    );

    const doctor = await access("doc", appointment.id);
    expect(doctor.token).toBeTruthy();
    expect(doctor.backHref).toBe("/doctor");
  });

  it("refuses everyone else", async () => {
    const appointment = await call(10);

    const outsider = await access("p2", appointment.id);
    expect(outsider.error).toBe("Appointment not found.");
    expect(outsider.token).toBeUndefined();
    const signedOut = await access(null, appointment.id);
    expect(signedOut.error).toBeTruthy();
    expect(signedOut.token).toBeUndefined();
  });

  it("only opens around the appointment time", async () => {
    expect((await access("p1", (await call(120)).id)).error).toMatch(/30 minutes before/);
    expect((await access("p1", (await call(-65)).id)).error).toBe("This appointment has ended.");
    // An overrunning consultation can still be rejoined
    expect((await access("p1", (await call(-45)).id)).token).toBeTruthy();
  });

  it("explains instead of failing when Vonage is not configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_VONAGE_APPLICATION_ID", "");
    const appointment = await call(10);

    const result = await access("p1", appointment.id);

    expect(result.error).toBe("Video calls are not available right now.");
    expect(result.token).toBeUndefined();
  });

  it("refuses cancelled appointments and missing IDs", async () => {
    const cancelled = await call(5, { status: "CANCELLED" });

    expect((await access("p1", cancelled.id)).error).toMatch(/not currently scheduled/);
    expect((await access("p1", undefined)).error).toBe("Appointment not found.");
  });
});
