import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/prisma";
import { resubmitDoctorApplication, setUserRole } from "@/actions/onboarding";
import { checkUser } from "@/lib/checkUser";
import {
  asClerkUser,
  asUser,
  fd,
  mkDoctor,
  mkPatient,
  mkUser,
  resetDb,
  settle,
} from "./helpers.js";

const application = {
  specialty: "Cardiology",
  experience: "7",
  credentialUrl: "https://example.com/degree.pdf",
  description: "Twenty years of general cardiology practice.",
};

const role = (id) => db.user.findUnique({ where: { id } });

describe("choosing a role", () => {
  beforeEach(resetDb);

  it("lets a new user become a patient once", async () => {
    await mkUser("u1", "UNASSIGNED");

    expect((await asUser("u1", () => setUserRole(fd({ role: "PATIENT" })))).success).toBe(true);
    const again = await asUser("u1", () => setUserRole(fd({ role: "DOCTOR", ...application })));

    expect(again.success).toBe(false);
    expect((await role("u1")).role).toBe("PATIENT");
  });

  it("sets only one role when requested several times at once", async () => {
    await mkUser("u1", "UNASSIGNED");

    const result = await settle([
      asUser("u1", () => setUserRole(fd({ role: "PATIENT" }))),
      asUser("u1", () => setUserRole(fd({ role: "DOCTOR", ...application }))),
      asUser("u1", () => setUserRole(fd({ role: "PATIENT" }))),
    ]);

    expect(result.ok).toBe(1);
  });

  it("validates doctor applications on the server", async () => {
    await mkUser("u1", "UNASSIGNED");

    const results = await settle([
      asUser("u1", () =>
        setUserRole(fd({ role: "DOCTOR", ...application, credentialUrl: "javascript:alert(1)" }))
      ),
      asUser("u1", () => setUserRole(fd({ role: "DOCTOR", ...application, specialty: "Alchemy" }))),
      asUser("u1", () => setUserRole(fd({ role: "ADMIN" }))),
    ]);

    expect(results.ok).toBe(0);
    expect((await role("u1")).role).toBe("UNASSIGNED");
  });
});

describe("resubmitting a doctor application", () => {
  beforeEach(resetDb);

  it("sends a rejected application back for review with the new details", async () => {
    await mkUser("rej", "DOCTOR", { verificationStatus: "REJECTED", specialty: "Dermatology" });

    const result = await asUser("rej", () => resubmitDoctorApplication(fd(application)));

    const doctor = await role("rej");
    expect(result.success).toBe(true);
    expect(doctor.verificationStatus).toBe("PENDING");
    expect(doctor.experience).toBe(7);
    expect(doctor.credentialUrl).toBe(application.credentialUrl);
  });

  it("validates the resubmission", async () => {
    await mkUser("rej", "DOCTOR", { verificationStatus: "REJECTED" });

    const result = await asUser("rej", () =>
      resubmitDoctorApplication(fd({ ...application, credentialUrl: "javascript:alert(1)" }))
    );

    expect(result.success).toBe(false);
  });

  it("cannot send a verified doctor back to review", async () => {
    await mkDoctor("doc");

    expect((await asUser("doc", () => resubmitDoctorApplication(fd(application)))).success).toBe(
      false
    );
    expect((await role("doc")).verificationStatus).toBe("VERIFIED");
  });

  it("cannot turn a patient into a doctor", async () => {
    await mkPatient("p1");

    expect((await asUser("p1", () => resubmitDoctorApplication(fd(application)))).success).toBe(
      false
    );
    expect((await role("p1")).role).toBe("PATIENT");
  });
});

describe("syncing users from Clerk", () => {
  beforeEach(resetDb);

  const clerkProfile = (id, extra = {}) => ({
    id,
    firstName: null,
    lastName: null,
    username: null,
    imageUrl: "",
    emailAddresses: [{ emailAddress: `${id}@mail.test` }],
    primaryEmailAddress: { emailAddress: `${id}@mail.test` },
    ...extra,
  });

  it("names a user without first or last name after their email", async () => {
    const user = await asClerkUser(clerkProfile("noname"), () => checkUser());

    expect(user.name).toBe("noname");
  });

  it("uses the first name alone when there is no last name", async () => {
    const user = await asClerkUser(clerkProfile("ada", { firstName: "Ada" }), () => checkUser());

    expect(user.name).toBe("Ada");
  });

  it("repairs names saved as 'null null'", async () => {
    await db.user.create({
      data: { clerkUserId: "broken", email: "broken@mail.test", name: "null null" },
    });

    const user = await asClerkUser(clerkProfile("broken", { username: "drwho" }), () =>
      checkUser()
    );

    expect(user.name).toBe("drwho");
  });
});
