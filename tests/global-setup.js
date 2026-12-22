import { execSync } from "node:child_process";

// Applies all migrations to the test database before the suite runs
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;

  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is not set. The tests empty every table, so they " +
        "need a database of their own, e.g.\n" +
        "  npm run test:db\n" +
        "  TEST_DATABASE_URL=postgresql://postgres:test@localhost:55432/medimeet_test npm test"
    );
  }

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  });
}
