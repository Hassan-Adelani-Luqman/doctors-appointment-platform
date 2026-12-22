import "server-only";

import { Prisma, type User } from "@prisma/client";
import { db } from "@/lib/prisma";

/** The parts of a Clerk user that are stored in our database. */
export type ClerkProfile = {
  clerkUserId: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  email: string | undefined;
  imageUrl: string | null;
};

/**
 * A display name from the Clerk profile: first and last name when set,
 * otherwise the username or the local part of the email address.
 */
export function displayName(
  profile: Pick<ClerkProfile, "firstName" | "lastName" | "username" | "email">
): string {
  const fullName = [profile.firstName, profile.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");

  return fullName || profile.username || profile.email?.split("@")[0] || "User";
}

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/** Creates the user's row on first sign-in, with the free plan recorded. */
export async function createUser(profile: ClerkProfile): Promise<User> {
  if (!profile.email) {
    throw new Error(`Clerk user ${profile.clerkUserId} has no email address`);
  }

  try {
    return await db.user.create({
      data: {
        clerkUserId: profile.clerkUserId,
        name: displayName(profile),
        imageUrl: profile.imageUrl,
        email: profile.email,
        transactions: {
          create: {
            type: "CREDIT_PURCHASE",
            packageId: "free_user",
            amount: 0,
          },
        },
      },
    });
  } catch (error) {
    // Created at the same moment by the other path (page render or webhook)
    if (isUniqueViolation(error)) {
      const existing = await db.user.findUnique({
        where: { clerkUserId: profile.clerkUserId },
      });
      if (existing) return existing;
    }
    throw error;
  }
}

/**
 * Creates or updates a user from Clerk. Only profile fields are written;
 * role, credits and doctor details are never touched.
 */
export async function syncUser(profile: ClerkProfile): Promise<User> {
  const existing = await db.user.findUnique({
    where: { clerkUserId: profile.clerkUserId },
  });

  if (!existing) {
    return createUser(profile);
  }

  return db.user.update({
    where: { id: existing.id },
    data: {
      name: displayName(profile),
      imageUrl: profile.imageUrl,
      ...(profile.email ? { email: profile.email } : {}),
    },
  });
}

/**
 * Handles a user deleting their Clerk account. Users with no appointments or
 * payouts are deleted. Others are kept so the other party's history stays
 * intact, but their email and Clerk ID are released, so the same person can
 * sign up again.
 */
export async function removeUser(clerkUserId: string): Promise<void> {
  const user = await db.user.findUnique({
    where: { clerkUserId },
    include: {
      _count: {
        select: {
          patientAppointments: true,
          doctorAppointments: true,
          payouts: true,
        },
      },
    },
  });

  if (!user) return;

  const { patientAppointments, doctorAppointments, payouts } = user._count;

  if (patientAppointments + doctorAppointments + payouts === 0) {
    await db.user.delete({ where: { id: user.id } });
    return;
  }

  await db.user.update({
    where: { id: user.id },
    data: {
      clerkUserId: `deleted_${user.clerkUserId}`,
      email: `deleted-${user.id}@deleted.invalid`,
      imageUrl: null,
    },
  });
}
