import { currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import { createUser, displayName, type ClerkProfile } from "@/lib/users";

// Names saved before missing first/last names were handled, e.g. "null null"
const isBrokenName = (name: string | null) =>
  !name || name === "null null" || name.startsWith("null ") || name.endsWith(" null");

/**
 * The signed-in user's row, created on their first visit. The Clerk webhook
 * keeps profiles up to date afterwards; this is the fallback for when it has
 * not arrived yet or is not configured.
 */
export const checkUser = async () => {
  const user = await currentUser();

  if (!user) {
    return null;
  }

  try {
    const profile: ClerkProfile = {
      clerkUserId: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      username: user.username,
      email:
        user.primaryEmailAddress?.emailAddress ??
        user.emailAddresses[0]?.emailAddress,
      imageUrl: user.imageUrl,
    };

    const loggedInUser = await db.user.findUnique({
      where: {
        clerkUserId: user.id,
      },
    });

    if (!loggedInUser) {
      return await createUser(profile);
    }

    // Repair names stored as "null null" by earlier versions
    if (isBrokenName(loggedInUser.name)) {
      return await db.user.update({
        where: { id: loggedInUser.id },
        data: { name: displayName(profile) },
      });
    }

    return loggedInUser;
  } catch (error) {
    console.error("Failed to load or create user:", error);
    return null;
  }
};
