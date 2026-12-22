import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/prisma";
import { autoCompleteAppointments } from "@/lib/appointments";
import { markAppointmentCompleted } from "@/actions/doctor";
import { GET } from "@/app/api/cron/complete-appointments/route";
import {
  asUser,
  credits,
  fd,
  mkAppointment,
  mkDoctor,
  mkPatient,
  resetDb,
} from "./helpers.js";

const HOUR = 60;
const status = async (id) => (await db.appointment.findUnique({ where: { id } })).status;

describe("auto-completing forgotten appointments", () => {
  beforeEach(async () => {
    await resetDb();
    await mkDoctor("doc");
    await mkPatient("p1", 0);
  });

  it("completes appointments a day after they ended and pays the doctor", async () => {
    const overdue = await mkAppointment("p1", "doc", -26 * HOUR);
    const recent = await mkAppointment("p1", "doc", -2 * HOUR);
    const upcoming = await mkAppointment("p1", "doc", 24 * HOUR);

    expect(await autoCompleteAppointments()).toBe(1);

    expect(await status(overdue.id)).toBe("COMPLETED");
    expect(await status(recent.id)).toBe("SCHEDULED");
    expect(await status(upcoming.id)).toBe("SCHEDULED");
    expect(await credits("doc")).toBe(2);
  });

  it("leaves cancelled appointments and does not pay twice for legacy ones", async () => {
    const cancelled = await mkAppointment("p1", "doc", -48 * HOUR, { status: "CANCELLED" });
    const legacy = await mkAppointment("p1", "doc", -48 * HOUR, { doctorCredited: true });

    expect(await autoCompleteAppointments()).toBe(1);

    expect(await status(cancelled.id)).toBe("CANCELLED");
    expect(await status(legacy.id)).toBe("COMPLETED");
    expect(await credits("doc")).toBe(0);
  });

  it("pays once when the doctor completes it at the same moment", async () => {
    const overdue = await mkAppointment("p1", "doc", -26 * HOUR);

    await Promise.all([
      autoCompleteAppointments(),
      asUser("doc", () => markAppointmentCompleted(fd({ appointmentId: overdue.id }))),
      autoCompleteAppointments(),
    ]);

    expect(await status(overdue.id)).toBe("COMPLETED");
    expect(await credits("doc")).toBe(2);
  });
});

describe("auto-complete cron route", () => {
  const call = (authorization) =>
    GET(
      new Request("http://localhost/api/cron/complete-appointments", {
        headers: authorization ? { authorization } : {},
      })
    );

  beforeEach(async () => {
    await resetDb();
    await mkDoctor("doc");
    await mkPatient("p1", 0);
    await mkAppointment("p1", "doc", -26 * HOUR);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("runs for Vercel's cron with the right secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");

    const response = await call("Bearer s3cret");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ completed: 1 });
  });

  it("refuses other callers", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");

    expect((await call()).status).toBe(401);
    expect((await call("Bearer guess")).status).toBe(401);
    expect(await credits("doc")).toBe(0);
  });

  it("refuses to run when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");

    expect((await call("Bearer ")).status).toBe(503);
    expect(await credits("doc")).toBe(0);
  });
});
