import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/prisma";
import { cancelAppointment } from "@/actions/doctor";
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

const cancel = (userId, appointmentId) =>
  asUser(userId, () => cancelAppointment(fd({ appointmentId })));

describe("cancelling appointments", () => {
  beforeEach(async () => {
    await resetDb();
    await mkDoctor("doc");
    await mkPatient("p1", 0);
    await mkPatient("other", 0);
  });

  it("refunds exactly once when cancelled several times at once", async () => {
    const appointment = await mkAppointment("p1", "doc", 24 * 60);

    const result = await settle([1, 2, 3, 4, 5].map(() => cancel("p1", appointment.id)));

    expect(result.ok).toBe(1);
    expect(await credits("p1")).toBe(2);
    expect(await credits("doc")).toBe(0);
    expect((await cancel("p1", appointment.id)).success).toBe(false);
  });

  it("stops patients cancelling once the appointment has started", async () => {
    const appointment = await mkAppointment("p1", "doc", -10);

    const result = await cancel("p1", appointment.id);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/started/);
  });

  it("still lets the doctor cancel a started appointment", async () => {
    const appointment = await mkAppointment("p1", "doc", -10);

    expect((await cancel("doc", appointment.id)).success).toBe(true);
    expect(await credits("p1")).toBe(2);
    expect(await credits("doc")).toBe(0);
  });

  it("only lets the doctor and patient cancel", async () => {
    const appointment = await mkAppointment("p1", "doc", 24 * 60);

    expect((await cancel("other", appointment.id)).success).toBe(false);
    expect((await db.appointment.findUnique({ where: { id: appointment.id } })).status).toBe(
      "SCHEDULED"
    );
  });

  it("does not refund completed appointments", async () => {
    const appointment = await mkAppointment("p1", "doc", -60, { status: "COMPLETED" });

    expect((await cancel("p1", appointment.id)).success).toBe(false);
    expect(await credits("p1")).toBe(0);
  });

  it("takes back the doctor's credits for appointments paid at booking", async () => {
    await db.user.update({ where: { id: "doc" }, data: { credits: 2 } });
    const appointment = await mkAppointment("p1", "doc", 24 * 60, { doctorCredited: true });

    expect((await cancel("p1", appointment.id)).success).toBe(true);
    expect(await credits("p1")).toBe(2);
    expect(await credits("doc")).toBe(0);
  });
});
