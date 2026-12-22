// Seeds demo data for local development: `npx prisma db seed`
//
// - Six verified demo doctors with daily hours, so the doctor listing and
//   booking flow can be tried straight away. They are fictional and cannot
//   sign in, so nobody will join their video calls.
// - Optionally makes an existing user an admin: set ADMIN_EMAIL to the email
//   of an account that has signed in at least once.
//
// Safe to run repeatedly: demo doctors are updated, not duplicated.
import { PrismaClient } from "@prisma/client";
import { TZDate } from "@date-fns/tz";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data with NODE_ENV=production.");
  process.exit(1);
}

const db = new PrismaClient();

const DEMO_DOCTORS = [
  { slug: "amara-okafor", name: "Amara Okafor", specialty: "General Medicine", experience: 12, timeZone: "Africa/Lagos" },
  { slug: "james-whitfield", name: "James Whitfield", specialty: "Cardiology", experience: 18, timeZone: "Europe/London" },
  { slug: "priya-raman", name: "Priya Raman", specialty: "Dermatology", experience: 8, timeZone: "Asia/Kolkata" },
  { slug: "sofia-martinez", name: "Sofia Martinez", specialty: "Pediatrics", experience: 10, timeZone: "America/New_York" },
  { slug: "kenji-watanabe", name: "Kenji Watanabe", specialty: "Neurology", experience: 15, timeZone: "Asia/Tokyo" },
  { slug: "leila-haddad", name: "Leila Haddad", specialty: "Psychiatry", experience: 9, timeZone: "Europe/Paris" },
];

/** An instant whose wall-clock time in the zone is hour:00. */
const wallClock = (hour, timeZone) =>
  new Date(new TZDate(2026, 0, 15, hour, 0, timeZone).getTime());

async function seedDoctors() {
  for (const doctor of DEMO_DOCTORS) {
    const profile = {
      name: doctor.name,
      email: `demo-${doctor.slug}@example.com`,
      role: "DOCTOR",
      verificationStatus: "VERIFIED",
      specialty: doctor.specialty,
      experience: doctor.experience,
      credentialUrl: `https://example.com/credentials/${doctor.slug}.pdf`,
      description: `Demo ${doctor.specialty.toLowerCase()} specialist with ${doctor.experience} years of experience. This profile is sample data for local development.`,
    };

    const user = await db.user.upsert({
      where: { clerkUserId: `seed_${doctor.slug}` },
      create: { clerkUserId: `seed_${doctor.slug}`, ...profile },
      update: profile,
    });

    // 09:00-17:00 every day in the doctor's own time zone
    await db.$transaction([
      db.availability.deleteMany({ where: { doctorId: user.id } }),
      db.availability.create({
        data: {
          doctorId: user.id,
          startTime: wallClock(9, doctor.timeZone),
          endTime: wallClock(17, doctor.timeZone),
          timeZone: doctor.timeZone,
        },
      }),
    ]);
  }

  console.log(`Seeded ${DEMO_DOCTORS.length} demo doctors.`);
}

async function promoteAdmin(email) {
  const user = await db.user.findUnique({ where: { email } });

  if (!user) {
    console.warn(`No user with email ${email}. Sign in once, then seed again.`);
    return;
  }

  if (user.role !== "UNASSIGNED" && user.role !== "ADMIN") {
    console.warn(
      `${email} is already a ${user.role.toLowerCase()}; use a separate account as admin.`
    );
    return;
  }

  await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  console.log(`${email} is now an admin.`);
}

try {
  await seedDoctors();
  if (process.env.ADMIN_EMAIL) {
    await promoteAdmin(process.env.ADMIN_EMAIL.trim());
  }
} finally {
  await db.$disconnect();
}
