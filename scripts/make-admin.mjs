// Makes an existing user an admin: npm run make-admin -- you@example.com
//
// The user must have signed in to the app at least once. Uses DATABASE_URL,
// so point it at the database you want to change, e.g. production:
//   DATABASE_URL="<production url>" npm run make-admin -- you@example.com
import { PrismaClient } from "@prisma/client";

const email = process.argv[2]?.trim();

if (!email) {
  console.error("Usage: npm run make-admin -- you@example.com");
  process.exit(1);
}

const db = new PrismaClient();

try {
  const user = await db.user.findUnique({ where: { email } });

  if (!user) {
    console.error(`No user with email ${email}. Sign in to the app once, then try again.`);
    process.exitCode = 1;
  } else if (user.role === "ADMIN") {
    console.log(`${email} is already an admin.`);
  } else if (user.role !== "UNASSIGNED") {
    // Turning a patient or doctor into an admin would strand their
    // appointments, credits or payouts; use a separate account
    console.error(
      `${email} is a ${user.role.toLowerCase()}. Use a separate account as admin.`
    );
    process.exitCode = 1;
  } else {
    await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
    console.log(`${email} is now an admin.`);
  }
} finally {
  await db.$disconnect();
}
