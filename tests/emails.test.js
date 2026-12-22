import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/prisma";
import { bookAppointment, getAvailableTimeSlots } from "@/actions/appointments";
import { cancelAppointment } from "@/actions/doctor";
import { updateDoctorActiveStatus, updateDoctorStatus } from "@/actions/admin";
import {
  asUser,
  fd,
  mkAppointment,
  mkDoctor,
  mkPatient,
  mkUser,
  resetDb,
  sentEmails,
} from "./helpers.js";

const recipients = () => sentEmails.map((e) => e.to).sort();

describe("notification emails", () => {
  beforeEach(async () => {
    await resetDb();
    await mkUser("adm", "ADMIN");
    await mkDoctor("doc");
    await db.availability.updateMany({
      where: { doctorId: "doc" },
      data: { timeZone: "Africa/Lagos" },
    });
    await mkPatient("p1", 2);
  });

  it("confirms a booking to the patient and the doctor, in the doctor's time zone", async () => {
    const [slot] = (await getAvailableTimeSlots("doc")).days.flatMap((d) => d.slots);

    await asUser("p1", () =>
      bookAppointment(fd({ doctorId: "doc", startTime: slot.startTime, endTime: slot.endTime }))
    );

    expect(recipients()).toEqual(["doc@test.local", "p1@test.local"]);
    expect(sentEmails[0].text).toMatch(/Africa\/Lagos time/);
  });

  it("sends nothing when a booking fails", async () => {
    await db.user.update({ where: { id: "p1" }, data: { credits: 0 } });
    const [slot] = (await getAvailableTimeSlots("doc")).days.flatMap((d) => d.slots);

    await asUser("p1", () =>
      bookAppointment(fd({ doctorId: "doc", startTime: slot.startTime, endTime: slot.endTime }))
    );

    expect(sentEmails).toEqual([]);
  });

  it("tells the other party about a cancellation", async () => {
    const byPatient = await mkAppointment("p1", "doc", 24 * 60);
    await asUser("p1", () => cancelAppointment(fd({ appointmentId: byPatient.id })));
    expect(recipients()).toEqual(["doc@test.local"]);

    sentEmails.length = 0;
    const byDoctor = await mkAppointment("p1", "doc", 48 * 60);
    await asUser("doc", () => cancelAppointment(fd({ appointmentId: byDoctor.id })));
    expect(recipients()).toEqual(["p1@test.local"]);
    expect(sentEmails[0].text).toMatch(/refunded/);
  });

  it("tells applicants the outcome of their review", async () => {
    await mkUser("applicant", "DOCTOR", { verificationStatus: "PENDING" });

    await asUser("adm", () =>
      updateDoctorStatus(fd({ doctorId: "applicant", status: "REJECTED" }))
    );

    expect(recipients()).toEqual(["applicant@test.local"]);
    expect(sentEmails[0].subject).toMatch(/needs changes/);
  });

  it("links to the Vercel production URL when no app URL is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "medimeet.example");
    await mkUser("applicant", "DOCTOR", { verificationStatus: "PENDING" });

    await asUser("adm", () =>
      updateDoctorStatus(fd({ doctorId: "applicant", status: "VERIFIED" }))
    );
    vi.unstubAllEnvs();

    expect(sentEmails[0].text).toMatch("https://medimeet.example/doctor");
  });

  it("tells a suspended doctor and their patients", async () => {
    await mkPatient("p2", 0);
    await mkAppointment("p1", "doc", 24 * 60);
    await mkAppointment("p2", "doc", 48 * 60);

    await asUser("adm", () =>
      updateDoctorActiveStatus(fd({ doctorId: "doc", suspend: "true" }))
    );

    expect(recipients()).toEqual(["doc@test.local", "p1@test.local", "p2@test.local"]);
  });
});

describe("sending email", () => {
  const email = { to: "a@test.local", subject: "Hi", text: "Hello" };
  let sendEmail;

  beforeEach(async () => {
    ({ sendEmail } = await vi.importActual("@/lib/email"));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("is skipped when no provider is configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");

    await sendEmail(email);

    expect(fetch).not.toHaveBeenCalled();
  });

  it("posts the email to Resend", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "MediMeet <noreply@test.local>");

    await sendEmail(email);

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body)).toEqual({
      from: "MediMeet <noreply@test.local>",
      to: ["a@test.local"],
      subject: "Hi",
      text: "Hello",
    });
  });

  it("reports provider errors", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "MediMeet <noreply@test.local>");
    fetch.mockResolvedValueOnce(new Response("bad sender", { status: 422 }));

    await expect(sendEmail(email)).rejects.toThrow(/422/);
  });
});
