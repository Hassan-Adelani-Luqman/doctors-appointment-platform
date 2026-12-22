"use server";

import { db } from "@/lib/prisma";

/**
 * Get verified doctors in a specialty, given its decoded name
 */
export async function getDoctorsBySpecialty(specialty: string) {
  try {
    const doctors = await db.user.findMany({
      where: {
        role: "DOCTOR",
        verificationStatus: "VERIFIED",
        specialty,
      },
      orderBy: {
        name: "asc",
      },
    });

    return { doctors };
  } catch (error) {
    console.error("Failed to fetch doctors by specialty:", error);
    return { error: "Failed to fetch doctors" };
  }
}
