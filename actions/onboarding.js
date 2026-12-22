"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { doctorFormSchema } from "@/lib/schema";
import { SPECIALTIES } from "@/lib/specialities";

/**
 * Sets the user's role and related information
 */
export async function setUserRole(formData) {
  const { userId } = await auth();

  if (!userId) {
    throw new Error("Unauthorized");
  }

  // Find user in our database
  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });

  if (!user) throw new Error("User not found in database");

  // A role can only be chosen once. Without this, a patient could switch to
  // DOCTOR (turning purchased credits into "earned" credits) or a verified
  // doctor could reset their own verification.
  if (user.role !== "UNASSIGNED") {
    throw new Error("Your role has already been set");
  }

  const role = formData.get("role");

  if (!role || !["PATIENT", "DOCTOR"].includes(role)) {
    throw new Error("Invalid role selection");
  }

  try {
    // For patient role - simple update
    if (role === "PATIENT") {
      await db.user.update({
        where: {
          clerkUserId: userId,
        },
        data: {
          role: "PATIENT",
        },
      });

      revalidatePath("/");
      return { success: true, redirect: "/doctors" };
    }

    // For doctor role - need additional information
    if (role === "DOCTOR") {
      // Validate inputs server-side with the same schema the form uses
      const parsed = doctorFormSchema.safeParse({
        specialty: formData.get("specialty"),
        experience: Number(formData.get("experience")),
        credentialUrl: formData.get("credentialUrl"),
        description: formData.get("description"),
      });

      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || "Invalid input");
      }

      if (!SPECIALTIES.some((s) => s.name === parsed.data.specialty)) {
        throw new Error("Invalid specialty");
      }

      const { specialty, experience, credentialUrl, description } =
        parsed.data;

      await db.user.update({
        where: {
          clerkUserId: userId,
        },
        data: {
          role: "DOCTOR",
          specialty,
          experience,
          credentialUrl,
          description,
          verificationStatus: "PENDING",
        },
      });

      revalidatePath("/");
      return { success: true, redirect: "/doctor/verification" };
    }
  } catch (error) {
    console.error("Failed to set user role:", error);
    throw new Error(`Failed to update user profile: ${error.message}`);
  }
}

/**
 * Gets the current user's complete profile information
 */
export async function getCurrentUser() {
  const { userId } = await auth();

  if (!userId) {
    return null;
  }

  try {
    const user = await db.user.findUnique({
      where: {
        clerkUserId: userId,
      },
    });

    return user;
  } catch (error) {
    console.error("Failed to get user information:", error);
    return null;
  }
}
