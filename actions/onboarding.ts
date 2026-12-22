"use server";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/prisma";
import { ActionError, actionError, formString } from "@/lib/action-result";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { doctorFormSchema } from "@/lib/schema";
import { SPECIALTIES } from "@/lib/specialities";

/**
 * Validates a doctor application server-side with the same schema the form
 * uses. Throws an ActionError with the first problem found.
 */
function parseDoctorProfile(formData: FormData) {
  const parsed = doctorFormSchema.safeParse({
    specialty: formData.get("specialty"),
    experience: Number(formData.get("experience")),
    credentialUrl: formData.get("credentialUrl"),
    description: formData.get("description"),
  });

  if (!parsed.success) {
    throw new ActionError(parsed.error.issues[0]?.message || "Invalid input");
  }

  if (!SPECIALTIES.some((s) => s.name === parsed.data.specialty)) {
    throw new ActionError("Invalid specialty");
  }

  return parsed.data;
}

/**
 * Sets the user's role and related information
 */
export async function setUserRole(formData: FormData) {
  try {
    const { userId } = await auth();

    if (!userId) {
      throw new ActionError("Unauthorized");
    }

    // Find user in our database
    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new ActionError("User not found");

    // A role can only be chosen once. Without this, a patient could switch to
    // DOCTOR (turning purchased credits into "earned" credits) or a verified
    // doctor could reset their own verification.
    if (user.role !== "UNASSIGNED") {
      throw new ActionError("Your role has already been set");
    }

    const role = formString(formData, "role");

    if (role !== "PATIENT" && role !== "DOCTOR") {
      throw new ActionError("Invalid role selection");
    }

    let data: Prisma.UserUpdateManyMutationInput;

    if (role === "PATIENT") {
      data = { role: "PATIENT" };
    } else {
      data = {
        role: "DOCTOR",
        ...parseDoctorProfile(formData),
        verificationStatus: "PENDING",
      };
    }

    // Conditional on the role still being UNASSIGNED, so two concurrent
    // requests cannot both set a role
    const { count } = await db.user.updateMany({
      where: {
        clerkUserId: userId,
        role: "UNASSIGNED",
      },
      data,
    });

    if (count === 0) {
      throw new ActionError("Your role has already been set");
    }

    revalidatePath("/");
    return {
      success: true,
      redirect: role === "PATIENT" ? "/doctors" : "/doctor/verification",
    };
  } catch (error) {
    return actionError(error, "Failed to update your profile");
  }
}

/**
 * Lets a doctor whose application is pending or was rejected update their
 * details and send the application back for review. Verified and suspended
 * doctors cannot use this.
 */
export async function resubmitDoctorApplication(formData: FormData) {
  try {
    const { userId } = await auth();

    if (!userId) {
      throw new ActionError("Unauthorized");
    }

    const profile = parseDoctorProfile(formData);

    // Conditional on the current status, so a doctor who was verified or
    // suspended in the meantime is not sent back to the review queue
    const { count } = await db.user.updateMany({
      where: {
        clerkUserId: userId,
        role: "DOCTOR",
        verificationStatus: { in: ["PENDING", "REJECTED"] },
      },
      data: {
        ...profile,
        verificationStatus: "PENDING",
      },
    });

    if (count === 0) {
      throw new ActionError("Your application can no longer be changed");
    }

    revalidatePath("/doctor/verification");
    revalidatePath("/admin");
    return { success: true, redirect: "/doctor/verification" };
  } catch (error) {
    return actionError(error, "Failed to update your application");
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
