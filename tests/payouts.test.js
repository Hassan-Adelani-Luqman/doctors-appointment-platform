import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/prisma";
import { getDoctorEarnings, requestPayout } from "@/actions/payout";
import { approvePayout, updateDoctorStatus } from "@/actions/admin";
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

const request = (doctorId, paypalEmail = "doc@pay.test") =>
  asUser(doctorId, () => requestPayout(fd({ paypalEmail })));

describe("payouts", () => {
  beforeEach(async () => {
    await resetDb();
    await mkUser("adm", "ADMIN");
    await mkDoctor("doc", { credits: 10 });
  });

  it("creates one payout when requested several times at once, in cents", async () => {
    const result = await settle([1, 2, 3, 4, 5].map(() => request("doc")));

    expect(result.ok).toBe(1);
    const payouts = await db.payout.findMany({ where: { doctorId: "doc" } });
    expect(payouts).toHaveLength(1);
    expect(payouts[0]).toMatchObject({
      credits: 10,
      amountCents: 10000,
      platformFeeCents: 2000,
      netAmountCents: 8000,
    });
  });

  it("is only available to verified doctors", async () => {
    await mkUser("pend", "DOCTOR", { verificationStatus: "PENDING", credits: 5 });

    expect((await request("pend")).success).toBe(false);
  });

  it("requires a valid PayPal email", async () => {
    expect((await request("doc", "not-an-email")).success).toBe(false);
  });

  it("deducts the credits once when several admins approve at once", async () => {
    await request("doc");
    const payout = await db.payout.findFirst({ where: { doctorId: "doc" } });

    const result = await settle(
      [1, 2, 3].map(() => asUser("adm", () => approvePayout(fd({ payoutId: payout.id }))))
    );

    expect(result.ok).toBe(1);
    expect(await credits("doc")).toBe(0);
  });

  it("can only be approved by an admin", async () => {
    await request("doc");
    const payout = await db.payout.findFirst({ where: { doctorId: "doc" } });

    const result = await asUser("doc", () => approvePayout(fd({ payoutId: payout.id })));

    expect(result).toEqual({ success: false, error: "Unauthorized" });
  });
});

describe("reviewing doctors", () => {
  beforeEach(async () => {
    await resetDb();
    await mkUser("adm", "ADMIN");
  });

  const review = (doctorId, status) =>
    asUser("adm", () => updateDoctorStatus(fd({ doctorId, status })));

  it("reviews an application once", async () => {
    await mkUser("applicant", "DOCTOR", { verificationStatus: "PENDING" });

    expect((await review("applicant", "VERIFIED")).success).toBe(true);
    expect((await review("applicant", "REJECTED")).success).toBe(false);
  });

  it("cannot verify a patient account", async () => {
    await mkPatient("p1");

    expect((await review("p1", "VERIFIED")).success).toBe(false);
  });

  it("only accepts VERIFIED or REJECTED", async () => {
    await mkUser("applicant", "DOCTOR", { verificationStatus: "PENDING" });

    expect((await review("applicant", "SUSPENDED")).success).toBe(false);
  });
});

describe("earnings", () => {
  beforeEach(async () => {
    await resetDb();
    await mkDoctor("doc");
    await mkPatient("p1");
  });

  it("counts completed appointments, by when they took place", async () => {
    const now = new Date();
    const twoMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 15, 12));
    const minutesAgo = (date) => (date.getTime() - Date.now()) / 60000 - 30;

    // Booked two months ago, held this month: counts for this month
    await mkAppointment("p1", "doc", -31, { status: "COMPLETED", createdAt: twoMonthsAgo });
    await mkAppointment("p1", "doc", -32, { status: "COMPLETED" });
    await mkAppointment("p1", "doc", minutesAgo(twoMonthsAgo), { status: "COMPLETED" });
    await mkAppointment("p1", "doc", -31, { status: "CANCELLED" });

    const { earnings } = await asUser("doc", () => getDoctorEarnings());

    // 3 completed x 2 credits x $8, independent of the current balance
    expect(earnings.totalEarnings).toBe(48);
    expect(earnings.availableCredits).toBe(0);
    expect(earnings.completedAppointments).toBe(3);
    expect(earnings.thisMonthEarnings).toBe(32);
    // Over the 3 months since the first completed appointment
    expect(earnings.averageEarningsPerMonth).toBe(16);
  });
});
