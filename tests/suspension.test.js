import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/prisma";
import { getPendingDoctors, getVerifiedDoctors, updateDoctorActiveStatus } from "@/actions/admin";
import { bookAppointment, getAvailableTimeSlots } from "@/actions/appointments";
import {
  asUser,
  credits,
  fd,
  mkAppointment,
  mkDoctor,
  mkPatient,
  mkUser,
  resetDb,
  settle,
} from "./helpers.js";

const setSuspended = (doctorId, suspend) =>
  asUser("adm", () => updateDoctorActiveStatus(fd({ doctorId, suspend: String(suspend) })));

const status = async (id) => (await db.user.findUnique({ where: { id } })).verificationStatus;

describe("suspending doctors", () => {
  beforeEach(async () => {
    await resetDb();
    await mkUser("adm", "ADMIN");
    await mkDoctor("doc", { credits: 2 });
    for (const id of ["p1", "p2", "p3"]) await mkPatient(id, 0);
  });

  it("cancels and refunds scheduled appointments, leaving completed ones", async () => {
    await mkAppointment("p1", "doc", 30 * 60);
    // Booked before doctors were paid on completion: the doctor was paid
    await mkAppointment("p2", "doc", 31 * 60, { doctorCredited: true });
    await mkAppointment("p3", "doc", -48 * 60, { status: "COMPLETED", doctorCredited: true });

    const result = await setSuspended("doc", true);

    expect(result).toEqual({ success: true, cancelledAppointments: 2 });
    expect(await status("doc")).toBe("SUSPENDED");
    expect(await credits("p1")).toBe(2);
    expect(await credits("p2")).toBe(2);
    expect(await credits("p3")).toBe(0);
    expect(await credits("doc")).toBe(0);
    expect(await db.appointment.count({ where: { doctorId: "doc", status: "SCHEDULED" } })).toBe(0);
    expect(await db.appointment.count({ where: { doctorId: "doc", status: "COMPLETED" } })).toBe(1);
  });

  it("does not refund twice when suspended again", async () => {
    await mkAppointment("p1", "doc", 30 * 60);
    await setSuspended("doc", true);

    expect((await setSuspended("doc", true)).success).toBe(false);
    expect(await credits("p1")).toBe(2);
  });

  it("lists suspended doctors under Manage Doctors, not the review queue", async () => {
    await setSuspended("doc", true);

    const pending = await asUser("adm", () => getPendingDoctors());
    const managed = await asUser("adm", () => getVerifiedDoctors());

    expect(pending.doctors.some((d) => d.id === "doc")).toBe(false);
    expect(managed.doctors.find((d) => d.id === "doc")?.verificationStatus).toBe("SUSPENDED");
  });

  it("blocks bookings with a suspended doctor", async () => {
    await setSuspended("doc", true);
    await mkPatient("booker", 10);
    const start = new Date(Date.now() + 24 * 3600 * 1000);

    const result = await asUser("booker", () =>
      bookAppointment(
        fd({
          doctorId: "doc",
          startTime: start.toISOString(),
          endTime: new Date(start.getTime() + 30 * 60000).toISOString(),
        })
      )
    );

    expect(result.success).toBe(false);
    expect(await credits("booker")).toBe(10);
  });

  it("leaves nothing booked when bookings race a suspension", async () => {
    const slots = (await getAvailableTimeSlots("doc")).days.flatMap((d) => d.slots).slice(0, 4);
    const bookers = ["b1", "b2", "b3", "b4"];
    for (const id of bookers) await mkPatient(id, 2);

    await settle([
      ...slots.map((slot, i) =>
        asUser(bookers[i], () =>
          bookAppointment(fd({ doctorId: "doc", startTime: slot.startTime, endTime: slot.endTime }))
        )
      ),
      setSuspended("doc", true),
    ]);

    expect(await db.appointment.count({ where: { doctorId: "doc", status: "SCHEDULED" } })).toBe(0);
    const remaining = await Promise.all(bookers.map(credits));
    expect(remaining.reduce((a, b) => a + b)).toBe(8);
  });

  it("reinstates suspended doctors only", async () => {
    await mkUser("applicant", "DOCTOR", { verificationStatus: "PENDING" });
    await setSuspended("doc", true);

    expect((await setSuspended("doc", false)).success).toBe(true);
    expect(await status("doc")).toBe("VERIFIED");
    expect((await setSuspended("applicant", false)).success).toBe(false);
  });

  it("backfill migration marks previously verified PENDING doctors as SUSPENDED", async () => {
    await mkAppointment("p1", "doc", -48 * 60, { status: "COMPLETED" });
    await db.user.update({ where: { id: "doc" }, data: { verificationStatus: "PENDING" } });
    await mkUser("fresh", "DOCTOR", { verificationStatus: "PENDING" });

    await db.$executeRawUnsafe(
      readFileSync(
        "prisma/migrations/20261222000500_backfill_suspended_doctors/migration.sql",
        "utf8"
      )
    );

    expect(await status("doc")).toBe("SUSPENDED");
    expect(await status("fresh")).toBe("PENDING");
  });
});
