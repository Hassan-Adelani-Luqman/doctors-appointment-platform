import { PrismaClient } from "@prisma/client";

// Reuse one client across hot reloads in development; creating a new one on
// every reload would exhaust database connections
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
