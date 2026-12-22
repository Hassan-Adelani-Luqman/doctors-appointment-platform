import { beforeEach, describe, expect, it } from "vitest";
import { allocateMonthlyCredits } from "@/lib/credits";
import { asUser, credits, mkDoctor, mkPatient, resetDb } from "./helpers.js";

const allocate = (userId, plan) => asUser(userId, () => allocateMonthlyCredits(), plan);

describe("monthly credit allocation", () => {
  beforeEach(async () => {
    await resetDb();
    await mkPatient("sub", 0);
  });

  it("allocates once when requested several times at once", async () => {
    await Promise.all([1, 2, 3, 4, 5].map(() => allocate("sub", "premium")));

    expect(await credits("sub")).toBe(24);
  });

  it("gives nothing extra for switching plans back and forth", async () => {
    await allocate("sub", "premium");
    await allocate("sub", "standard");
    await allocate("sub", "premium");

    expect(await credits("sub")).toBe(24);
  });

  it("tops up to the new plan's amount on upgrade", async () => {
    await allocate("sub", "standard");
    expect(await credits("sub")).toBe(10);

    const user = await allocate("sub", "premium");

    expect(await credits("sub")).toBe(24);
    expect(user.credits).toBe(24);
  });

  it("gives doctors no plan credits", async () => {
    await mkDoctor("doc");

    await allocate("doc", "premium");

    expect(await credits("doc")).toBe(0);
  });
});
