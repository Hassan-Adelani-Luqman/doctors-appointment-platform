import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/prisma";
import { markAppointmentCompleted } from "@/actions/doctor";
import {
  asUser,
  credits,
  fd,
  mkAppointment,
  mkDoctor,
  mkPatient,
  resetDb,
  settle,
} from "./helpers.js";

const complete = (userId, appointmentId) =>
  asUser(userId, () => markAppointmentCompleted(fd({ appointmentId })));

describe("completing appointments", () => {
  beforeEach(async () => {
    await resetDb();
    await mkDoctor("doc");
    await mkDoctor("doc2");
    await mkPatient("p1", 0);
  });

  it("pays the doctor exactly once when completed several times at once", async () => {
    const appointment = await mkAppointment("p1", "doc", -60);

    const result = await settle([1, 2, 3, 4, 5].map(() => complete("doc", appointment.id)));

    expect(result.ok).toBe(1);
    expect(await credits("doc")).toBe(2);
  });

  it("does not pay twice for appointments paid at booking", async () => {
    const appointment = await mkAppointment("p1", "doc", -60, { doctorCredited: true });

    expect((await complete("doc", appointment.id)).success).toBe(true);
    expect(await credits("doc")).toBe(0);
    expect((await db.appointment.findUnique({ where: { id: appointment.id } })).status).toBe(
      "COMPLETED"
    );
  });

  it("cannot be done before the appointment ends", async () => {
    const appointment = await mkAppointment("p1", "doc", 24 * 60);

    expect((await complete("doc", appointment.id)).success).toBe(false);
    expect(await credits("doc")).toBe(0);
  });

  it("can only be done by the appointment's doctor", async () => {
    const appointment = await mkAppointment("p1", "doc", -60);

    expect((await complete("doc2", appointment.id)).success).toBe(false);
    expect((await complete("p1", appointment.id)).success).toBe(false);
    expect(await credits("doc2")).toBe(0);
  });
});
