// Stand-ins for the services the server code talks to: Clerk, Next's cache
// and Vonage. Everything else, including the database, is real.
import { vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", async () => {
  const { session } = await import("./helpers.js");
  return {
    auth: async () => {
      const s = session.getStore() ?? {};
      return {
        userId: s.userId ?? null,
        has: ({ plan }) => plan === s.plan,
      };
    },
    currentUser: async () => session.getStore()?.clerkUser ?? null,
  };
});

vi.mock("@vonage/auth", () => ({ Auth: class {} }));

vi.mock("@vonage/server-sdk", async () => {
  const { vonage } = await import("./helpers.js");
  return {
    Vonage: class {
      constructor() {
        this.video = vonage.video;
      }
    },
  };
});

// The real module contains JSX icons; only the names matter here
vi.mock("@/lib/specialities", () => ({
  SPECIALTIES: [
    "General Medicine",
    "Cardiology",
    "Dermatology",
    "Obstetrics & Gynecology",
    "Other",
  ].map((name) => ({ name, description: name })),
}));

// Webhook signatures: requests carrying x-test-signature: valid are accepted
vi.mock("@clerk/nextjs/webhooks", () => ({
  verifyWebhook: async (request) => {
    if (request.headers.get("x-test-signature") !== "valid") {
      throw new Error("Invalid signature");
    }
    return request.json();
  },
}));

// Emails are recorded instead of sent; see sentEmails in helpers.js
vi.mock("@/lib/email", async (importOriginal) => {
  const actual = await importOriginal();
  const { sentEmails } = await import("./helpers.js");
  return {
    ...actual,
    queueEmails: (emails) => sentEmails.push(...emails),
  };
});
