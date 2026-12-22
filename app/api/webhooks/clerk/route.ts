import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { UserJSON } from "@clerk/nextjs/server";
import type { NextRequest } from "next/server";
import { removeUser, syncUser, type ClerkProfile } from "@/lib/users";

/**
 * Clerk webhook: keeps our users table in step with Clerk when users sign up,
 * change their profile or delete their account. Subscribe to user.created,
 * user.updated and user.deleted, and set CLERK_WEBHOOK_SIGNING_SECRET.
 */
export async function POST(request: NextRequest) {
  let event;
  try {
    // Checks the svix signature against CLERK_WEBHOOK_SIGNING_SECRET
    event = await verifyWebhook(request);
  } catch (error) {
    console.error("Rejected Clerk webhook:", error);
    return new Response("Invalid webhook", { status: 400 });
  }

  try {
    switch (event.type) {
      case "user.created":
      case "user.updated":
        await syncUser(profileFromWebhook(event.data));
        break;
      case "user.deleted":
        if (event.data.id) await removeUser(event.data.id);
        break;
    }
  } catch (error) {
    // A non-2xx response makes Clerk retry the delivery later
    console.error(`Failed to handle Clerk webhook ${event.type}:`, error);
    return new Response("Failed to process webhook", { status: 500 });
  }

  return new Response("OK");
}

function profileFromWebhook(user: UserJSON): ClerkProfile {
  const primaryEmail =
    user.email_addresses.find((e) => e.id === user.primary_email_address_id) ??
    user.email_addresses[0];

  return {
    clerkUserId: user.id,
    firstName: user.first_name,
    lastName: user.last_name,
    username: user.username,
    email: primaryEmail?.email_address,
    imageUrl: user.image_url,
  };
}
