import { beforeEach, describe, expect, it } from "vitest";
import { getVerifiedDoctor } from "@/lib/doctors";
import { getDoctorAppointments } from "@/actions/doctor";
import { getDoctorsBySpecialty } from "@/actions/doctors-listing";
import { asUser, mkAppointment, mkDoctor, mkPatient, mkUser, resetDb } from "./helpers.js";

describe("doctor lookups", () => {
  beforeEach(async () => {
    await resetDb();
    await mkDoctor("doc");
    await mkPatient("p1");
  });

  it("finds verified doctors only", async () => {
    await mkUser("rej", "DOCTOR", { verificationStatus: "REJECTED" });

    expect((await getVerifiedDoctor("doc"))?.id).toBe("doc");
    for (const id of ["nope", "rej", "p1", undefined]) {
      expect(await getVerifiedDoctor(id)).toBeNull();
    }
  });

  it("finds doctors by a decoded specialty name containing '&'", async () => {
    await mkDoctor("obgyn", { specialty: "Obstetrics & Gynecology" });
    const name = decodeURIComponent(encodeURIComponent("Obstetrics & Gynecology"));

    const { doctors } = await getDoctorsBySpecialty(name);

    expect(doctors.map((d) => d.id)).toEqual(["obgyn"]);
  });

  it("lists a doctor's upcoming and completed appointments, not cancelled ones", async () => {
    await mkAppointment("p1", "doc", -120, { status: "COMPLETED", notes: "Follow up" });
    await mkAppointment("p1", "doc", -60, { status: "CANCELLED" });
    await mkAppointment("p1", "doc", 24 * 60);

    const { appointments } = await asUser("doc", () => getDoctorAppointments());

    expect(appointments.map((a) => a.status)).toEqual(["SCHEDULED", "COMPLETED"]);
    expect(appointments[1].notes).toBe("Follow up");
  });

  it("sends only the patient fields the dashboard shows", async () => {
    await mkAppointment("p1", "doc", 24 * 60);

    const { appointments } = await asUser("doc", () => getDoctorAppointments());

    expect(Object.keys(appointments[0].patient).sort()).toEqual([
      "email",
      "id",
      "imageUrl",
      "name",
    ]);
  });
});
