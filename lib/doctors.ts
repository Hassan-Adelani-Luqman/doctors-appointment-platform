import "server-only";

import { cache } from "react";
import { db } from "@/lib/prisma";

/**
 * A verified doctor by ID, or null. Wrapped in React cache() so the profile
 * page's metadata, layout and page share one query per request.
 */
export const getVerifiedDoctor = cache(async (doctorId: unknown) => {
  if (typeof doctorId !== "string" || !doctorId) return null;

  return db.user.findFirst({
    where: {
      id: doctorId,
      role: "DOCTOR",
      verificationStatus: "VERIFIED",
    },
  });
});
