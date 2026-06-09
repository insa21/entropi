import { PrismaClient } from "@prisma/client";

// =============================================================
// Database Singleton
// In production, use a single PrismaClient instance.
// In test environments, create a fresh instance per test suite.
// =============================================================

declare global {
  // Allow global `prisma` variable in dev to prevent hot-reload issues
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log:
      process.env["NODE_ENV"] === "development"
        ? ["query", "warn", "error"]
        : ["warn", "error"],
    errorFormat: "minimal",
  });
}

export const prisma: PrismaClient =
  process.env["NODE_ENV"] === "production"
    ? createPrismaClient()
    : (global.__prisma ?? (global.__prisma = createPrismaClient()));

export type { PrismaClient };
