import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/prisma";
import { bookAppointment, getAvailableTimeSlots } from "@/actions/appointments";
import {
  asUser,
  credits,
  fd,
  mkDoctor,
  mkPatient,
  resetDb,
  settle,
  vonage,
} from "./helpers.js";

const book = (patientId, slot, extra = {}) =>
  asUser(patientId, () =>
    bookAppointment(
      fd({
        doctorId: "doc",
        startTime: slot.startTime,
        endTime: slot.endTime,
        description: "",
        ...extra,
      })
    )
  );

const openSlots = async () =>
  (await getAvailableTimeSlots("doc")).days.flatMap((day) => day.slots);

const shift = (iso, minutes) =>
  new Date(new Date(iso).getTime() + minutes * 60000).toISOString();

describe("booking", () => {
  beforeEach(async () => {
    await resetDb();
    await mkDoctor("doc");
  });

  it("gives a slot to exactly one of several patients booking it at once", async () => {
    const patients = ["p1", "p2", "p3", "p4", "p5"];
    for (const id of patients) await mkPatient(id, 2);
    const [slot] = await openSlots();
    vonage.holdSessions(patients.length);

    const result = await settle(patients.map((id) => book(id, slot)));

    expect(result.ok).toBe(1);
    expect(result.errors.every((e) => /already booked|not available/.test(e))).toBe(true);
    expect(
      await db.appointment.count({ where: { startTime: new Date(slot.startTime) } })
    ).toBe(1);
    const remaining = await Promise.all(patients.map(credits));
    expect(remaining.reduce((a, b) => a + b)).toBe(8);
  });

  it("does not let a patient overdraw by booking several slots at once", async () => {
    await mkPatient("p1", 2);
    const [a, b, c] = await openSlots();
    vonage.holdSessions(3);

    const result = await settle([a, b, c].map((slot) => book("p1", slot)));

    expect(result.ok).toBe(1);
    expect(await credits("p1")).toBe(0);
  });

  it("holds the credits instead of paying the doctor at booking", async () => {
    await mkPatient("p1", 2);
    const [slot] = await openSlots();

    expect((await book("p1", slot)).success).toBe(true);
    expect(await credits("doc")).toBe(0);
    expect(await credits("p1")).toBe(0);
  });

  it("removes a booked slot from the list", async () => {
    await mkPatient("p1", 2);
    const [slot] = await openSlots();
    await book("p1", slot);

    expect((await openSlots()).some((s) => s.startTime === slot.startTime)).toBe(false);
  });

  it("only accepts slots the server offers", async () => {
    await mkPatient("p1", 10);
    const [slot] = await openSlots();

    const result = await settle([
      book("p1", { startTime: shift(slot.startTime, 10), endTime: shift(slot.endTime, 10) }),
      book("p1", { startTime: slot.startTime, endTime: shift(slot.endTime, 600) }),
      book("p1", {
        startTime: shift(slot.startTime, -3 * 24 * 60),
        endTime: shift(slot.endTime, -3 * 24 * 60),
      }),
      book("p1", { startTime: "garbage", endTime: "nope" }),
    ]);

    expect(result.ok).toBe(0);
    expect(await credits("p1")).toBe(10);
  });

  it("rejects patients without enough credits", async () => {
    await mkPatient("p1", 1);
    const [slot] = await openSlots();

    const result = await book("p1", slot);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Insufficient credits/);
  });

  it("rejects overly long descriptions", async () => {
    await mkPatient("p1", 2);
    const [slot] = await openSlots();

    const result = await book("p1", slot, { description: "x".repeat(1001) });

    expect(result.success).toBe(false);
    expect(await credits("p1")).toBe(2);
  });

  it("hides internal errors and takes no credits when something fails", async () => {
    await mkPatient("p1", 6);
    const [slot] = await openSlots();
    vonage.fail = true;

    const result = await book("p1", slot);

    expect(result).toEqual({ success: false, error: "Failed to book appointment" });
    expect(await credits("p1")).toBe(6);
  });
});
