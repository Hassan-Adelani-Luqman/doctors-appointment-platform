import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/prisma";
import { POST } from "@/app/api/webhooks/clerk/route";
import { createUser } from "@/lib/users";
import { mkAppointment, mkDoctor, mkPatient, resetDb } from "./helpers.js";

const clerkUser = (id, extra = {}) => ({
  id,
  first_name: "Ada",
  last_name: "Lovelace",
  username: null,
  image_url: "https://img.test/ada.png",
  primary_email_address_id: "e2",
  email_addresses: [
    { id: "e1", email_address: `old-${id}@mail.test` },
    { id: "e2", email_address: `${id}@mail.test` },
  ],
  ...extra,
});

const deliver = (type, data, signature = "valid") =>
  POST(
    new Request("http://localhost/api/webhooks/clerk", {
      method: "POST",
      headers: { "x-test-signature": signature },
      body: JSON.stringify({ type, data }),
    })
  );

const byClerkId = (clerkUserId) => db.user.findUnique({ where: { clerkUserId } });

describe("Clerk user webhook", () => {
  beforeEach(resetDb);

  it("creates users on sign-up with their primary email", async () => {
    const response = await deliver("user.created", clerkUser("u1"));

    expect(response.status).toBe(200);
    const user = await byClerkId("u1");
    expect(user).toMatchObject({ name: "Ada Lovelace", email: "u1@mail.test", role: "UNASSIGNED" });
    expect(await db.creditTransaction.count({ where: { userId: user.id } })).toBe(1);
  });

  it("updates the profile without touching role or credits", async () => {
    await mkPatient("p1", 7);

    await deliver(
      "user.updated",
      clerkUser("clerk_p1", { first_name: "Grace", last_name: "Hopper" })
    );

    expect(await byClerkId("clerk_p1")).toMatchObject({
      name: "Grace Hopper",
      email: "clerk_p1@mail.test",
      role: "PATIENT",
      credits: 7,
    });
  });

  it("rejects deliveries without a valid signature", async () => {
    const response = await deliver("user.created", clerkUser("u1"), "forged");

    expect(response.status).toBe(400);
    expect(await byClerkId("u1")).toBeNull();
  });

  it("deletes users who have no history", async () => {
    await deliver("user.created", clerkUser("u1"));

    await deliver("user.deleted", { id: "u1", deleted: true });

    expect(await byClerkId("u1")).toBeNull();
  });

  it("keeps users with appointments but frees their email for a new account", async () => {
    await mkDoctor("doc");
    await mkPatient("p1");
    await mkAppointment("p1", "doc", -60, { status: "COMPLETED" });

    await deliver("user.deleted", { id: "clerk_p1", deleted: true });

    const kept = await db.user.findUnique({ where: { id: "p1" } });
    expect(kept.email).toBe("deleted-p1@deleted.invalid");
    expect(await db.appointment.count({ where: { patientId: "p1" } })).toBe(1);

    // The same person signs up again with the same email
    await deliver("user.created", clerkUser("new-clerk-id", {
      primary_email_address_id: "e1",
      email_addresses: [{ id: "e1", email_address: "p1@test.local" }],
    }));
    expect((await byClerkId("new-clerk-id"))?.email).toBe("p1@test.local");
  });

  it("creates one row when the webhook and a page render race", async () => {
    const profile = {
      clerkUserId: "racer",
      firstName: "Ada",
      lastName: null,
      username: null,
      email: "racer@mail.test",
      imageUrl: null,
    };

    const users = await Promise.all([createUser(profile), createUser(profile), createUser(profile)]);

    expect(new Set(users.map((u) => u.id)).size).toBe(1);
    expect(await db.user.count({ where: { clerkUserId: "racer" } })).toBe(1);
  });
});
