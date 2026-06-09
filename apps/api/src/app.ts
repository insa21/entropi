import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { AppError } from "@entropi/shared";
import { orderRoutes } from "./routes/orders";
import { settlementRoutes } from "./routes/settlement";

// =============================================================
// Fastify Application Factory
//
// Separated from server.ts so it can be imported in tests
// without starting an HTTP server.
// =============================================================

export async function buildApp(): Promise<FastifyInstance> {
  const isDev = process.env["NODE_ENV"] === "development";
  const app = Fastify({
    logger: isDev
      ? { level: "info" }
      : { level: process.env["LOG_LEVEL"] ?? "info" },
    trustProxy: true,
  });

  // ── Security middleware ──────────────────────────────────────
  await app.register(helmet, {
    contentSecurityPolicy: false, // Disabled for API
  });

  await app.register(cors, {
    origin: process.env["ALLOWED_ORIGINS"]?.split(",") ?? "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
      "X-Correlation-Id",
    ],
  });

  await app.register(rateLimit, {
    max: 1000,
    timeWindow: "1 minute",
  });

  // ── Health check ─────────────────────────────────────────────
  app.get("/health", async () => ({
    status: "ok",
    timestamp: new Date().toISOString(),
    version: process.env["npm_package_version"] ?? "1.0.0",
  }));

  // ── Routes ───────────────────────────────────────────────────
  await app.register(orderRoutes, { prefix: "/api/v1" });
  await app.register(settlementRoutes, { prefix: "/api/v1" });

  // ── Global Error Handler ─────────────────────────────────────
  app.setErrorHandler(async (error, _req, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        success: false,
        error: {
          code: error.code,
          message: error.message,
        },
      });
    }

    // Zod validation errors
    if (error.name === "ZodError") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: JSON.parse(error.message),
        },
      });
    }

    // Fastify validation errors
    if (error.statusCode === 400) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "BAD_REQUEST",
          message: error.message,
        },
      });
    }

    // Log unexpected errors
    app.log.error(error, "Unhandled error");

    return reply.status(500).send({
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message:
          process.env["NODE_ENV"] === "production"
            ? "An internal error occurred"
            : error.message,
      },
    });
  });

  // ── Not found handler ────────────────────────────────────────
  app.setNotFoundHandler(async (_req, reply) => {
    return reply.status(404).send({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "Route not found",
      },
    });
  });

  return app;
}
