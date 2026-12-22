import { currentUser, type User } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";

/**
 * A display name from the Clerk profile: first and last name when set,
 * otherwise the username or the local part of the email address.
 */
export function clerkDisplayName(
  user: Pick<User, "firstName" | "lastName" | "username">,
  email: string | undefined
) {
  const fullName = [user.firstName, user.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");

  return fullName || user.username || email?.split("@")[0] || "User";
}

// Names saved before missing first/last names were handled, e.g. "null null"
const isBrokenName = (name: string | null) =>
  !name || name === "null null" || name.startsWith("null ") || name.endsWith(" null");

export const checkUser = async () => {
  const user = await currentUser();

  if (!user) {
    return null;
  }

  try {
    const loggedInUser = await db.user.findUnique({
      where: {
        clerkUserId: user.id,
      },
    });

    const email =
      user.primaryEmailAddress?.emailAddress ??
      user.emailAddresses[0]?.emailAddress;
    const name = clerkDisplayName(user, email);

    if (loggedInUser) {
      // Repair names stored as "null null" by earlier versions
      if (isBrokenName(loggedInUser.name)) {
        return await db.user.update({
          where: { id: loggedInUser.id },
          data: { name },
        });
      }
      return loggedInUser;
    }

    const newUser = await db.user.create({
      data: {
        clerkUserId: user.id,
        name,
        imageUrl: user.imageUrl,
        email,
        transactions: {
          create: {
            type: "CREDIT_PURCHASE",
            packageId: "free_user",
            amount: 0,
          },
        },
      },
    });

    return newUser;
  } catch (error) {
    console.error("Failed to load or create user:", error);
    return null;
  }
};
