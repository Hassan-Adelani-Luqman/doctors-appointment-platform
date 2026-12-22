import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/prisma";
import { setAvailabilitySlots, addAppointmentNotes } from "@/actions/doctor";
import { bookAppointment, getAvailableTimeSlots } from "@/actions/appointments";
import { asUser, fd, mkAppointment, mkPatient, mkUser, resetDb } from "./helpers.js";

// 09:00-17:00 in Tokyo is 00:00-08:00 UTC
const tokyoHours = {
  startTime: "2026-12-22T00:00:00.000Z",
  endTime: "2026-12-22T08:00:00.000Z",
  timeZone: "Asia/Tokyo",
};

const tokyoClock = (iso) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));

describe(`availability (process TZ=${process.env.TZ ?? "system"})`, () => {
  beforeEach(async () => {
    await resetDb();
    await mkUser("tokyo", "DOCTOR", { verificationStatus: "VERIFIED", specialty: "Cardiology" });
  });

  const save = (hours) => asUser("tokyo", () => setAvailabilitySlots(fd(hours)));
  const days = async () => (await getAvailableTimeSlots("tokyo")).days;

  it("stores the doctor's time zone", async () => {
    expect((await save(tokyoHours)).success).toBe(true);
    expect((await db.availability.findFirst({ where: { doctorId: "tokyo" } })).timeZone).toBe(
      "Asia/Tokyo"
    );
  });

  it("offers slots within the doctor's local hours", async () => {
    await save(tokyoHours);
    const slots = (await days()).flatMap((day) => day.slots);

    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) {
      expect(tokyoClock(slot.startTime) >= "09:00").toBe(true);
      expect(tokyoClock(slot.endTime) <= "17:00").toBe(true);
    }
  });

  it("offers 16 half-hour slots on each full day, keyed by the doctor's date", async () => {
    await save(tokyoHours);
    const result = await days();

    expect(result.slice(1).every((day) => day.slots.length === 16)).toBe(true);
    expect(result[0].date).toBe(
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date())
    );
  });

  it("books a slot in the doctor's time zone", async () => {
    await save(tokyoHours);
    await mkPatient("p1", 2);
    const slot = (await days())[1].slots[3];

    const result = await asUser("p1", () =>
      bookAppointment(fd({ doctorId: "tokyo", startTime: slot.startTime, endTime: slot.endTime }))
    );

    expect(result.success).toBe(true);
  });

  it("rejects unknown time zones and reversed hours", async () => {
    expect(await save({ ...tokyoHours, timeZone: "Mars/Olympus" })).toEqual({
      success: false,
      error: "Invalid time zone",
    });
    expect(
      (await save({ ...tokyoHours, startTime: tokyoHours.endTime, endTime: tokyoHours.startTime }))
        .success
    ).toBe(false);
  });

  it("shows no slots, rather than an error, before hours are set", async () => {
    expect(await days()).toEqual([]);
  });

  it("limits the length of appointment notes", async () => {
    await mkPatient("p1");
    const appointment = await mkAppointment("p1", "tokyo", 24 * 60);

    const result = await asUser("tokyo", () =>
      addAppointmentNotes(fd({ appointmentId: appointment.id, notes: "x".repeat(5001) }))
    );

    expect(result.success).toBe(false);
  });
});
