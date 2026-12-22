// Vercel's build command (see vercel.json): applies database migrations,
// then builds the app.
//
// Migrations run only for production deployments, so a pull request's
// preview can never change the production database before it is merged.
// Set MIGRATE_ON_BUILD=true on a preview environment that has a database
// of its own to migrate it too.
//
// Migrations use DIRECT_URL when set: pooled connection strings (such as
// Neon's "-pooler" host) suit the app's serverless functions, but Prisma
// Migrate needs a direct connection.
import { execSync } from "node:child_process";

const env = process.env;
const run = (command, extraEnv = {}) =>
  execSync(command, { stdio: "inherit", env: { ...env, ...extraEnv } });

if (env.VERCEL_ENV === "production" || env.MIGRATE_ON_BUILD === "true") {
  console.log("Applying database migrations...");
  run("npx prisma migrate deploy", {
    DATABASE_URL: env.DIRECT_URL || env.DATABASE_URL,
  });
} else {
  console.log(
    `Skipping migrations for the ${env.VERCEL_ENV ?? "local"} environment ` +
      "(set MIGRATE_ON_BUILD=true to run them)."
  );
}

run("npx next build");
