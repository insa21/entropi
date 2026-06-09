import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { v4 as uuidv4 } from "uuid";
import {
  CreateOrderSchema,
  PayOrderSchema,
  RefundOrderSchema,
  AppError,
  OrderNotFoundError,
} from "@entropi/shared";
import { OrderService } from "../domain/order-service";
import { EventStore, eventStore } from "../infrastructure/event-store";
import { Ledger, ledger } from "../infrastructure/ledger";
import { stripeMock } from "../infrastructure/stripe-mock";
import { projectionHandler } from "../infrastructure/projection-handler";
import { prisma } from "../infrastructure/database";

// Dependency injection — create service with real dependencies
const orderService = new OrderService(
  eventStore,
  ledger,
  stripeMock,
  projectionHandler,
  prisma
);

export async function orderRoutes(fastify: FastifyInstance): Promise<void> {
  // ── POST /orders ─────────────────────────────────────────────
  // Create a new order. Idempotent: same orderId returns existing order.
  // Idempotency-Key header is recommended (falls back to orderId).
  fastify.post(
    "/orders",
    {
      schema: {
        body: {
          type: "object",
          required: ["orderId", "customerId", "amount", "paymentMethod"],
          properties: {
            orderId: { type: "string", format: "uuid" },
            customerId: { type: "string", format: "uuid" },
            amount: { type: "string", pattern: "^\\d+(\\.\\d{1,4})?$" },
            paymentMethod: {
              type: "string",
              enum: ["card", "bank_transfer", "crypto"],
            },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Body: z.infer<typeof CreateOrderSchema>;
        Headers: { "idempotency-key"?: string };
      }>,
      reply: FastifyReply
    ) => {
      const body = CreateOrderSchema.parse(req.body);

      // Idempotency-Key header is used as correlation key for order creation.
      // If not provided, orderId itself is the idempotency guarantor.
      const correlationId =
        (req.headers["idempotency-key"] as string | undefined) ??
        req.headers["x-correlation-id"] as string ??
        uuidv4();

      const event = await orderService.createOrder({
        orderId: body.orderId,
        customerId: body.customerId,
        amount: body.amount,
        paymentMethod: body.paymentMethod,
        correlationId,
      });

      const order = await orderService.getOrder(body.orderId);

      return reply.status(201).send({
        success: true,
        data: order,
      });
    }
  );

  // ── POST /orders/:id/pay ──────────────────────────────────────
  // Process payment. Requires Idempotency-Key header (enforced).
  fastify.post(
    "/orders/:id/pay",
    {
      schema: {
        headers: {
          type: "object",
          required: ["idempotency-key"],
          properties: {
            "idempotency-key": { type: "string", minLength: 1, maxLength: 255 },
          },
        },
        params: {
          type: "object",
          properties: { id: { type: "string" } },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { id: string };
        Headers: { "idempotency-key": string };
      }>,
      reply: FastifyReply
    ) => {
      const idempotencyKey = req.headers["idempotency-key"];
      if (!idempotencyKey) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "MISSING_IDEMPOTENCY_KEY",
            message: "Idempotency-Key header is required",
          },
        });
      }

      const { event, chargeId } = await orderService.payOrder({
        orderId: req.params.id,
        idempotencyKey,
        correlationId: req.headers["x-correlation-id"] as string ?? uuidv4(),
      });

      const order = await orderService.getOrder(req.params.id);

      return reply.status(200).send({
        success: true,
        data: { ...order, chargeId },
      });
    }
  );

  // ── POST /orders/:id/refund ───────────────────────────────────
  // Request a refund. Requires Idempotency-Key header (enforced).
  fastify.post(
    "/orders/:id/refund",
    {
      schema: {
        headers: {
          type: "object",
          required: ["idempotency-key"],
          properties: {
            "idempotency-key": { type: "string", minLength: 1, maxLength: 255 },
          },
        },
        params: {
          type: "object",
          properties: { id: { type: "string" } },
        },
        body: {
          type: "object",
          required: ["reason", "requestedBy"],
          properties: {
            reason: { type: "string", minLength: 1, maxLength: 500 },
            requestedBy: { type: "string", minLength: 1, maxLength: 255 },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { id: string };
        Headers: { "idempotency-key": string };
        Body: z.infer<typeof RefundOrderSchema>;
      }>,
      reply: FastifyReply
    ) => {
      const idempotencyKey = req.headers["idempotency-key"];
      if (!idempotencyKey) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "MISSING_IDEMPOTENCY_KEY",
            message: "Idempotency-Key header is required for refund",
          },
        });
      }

      const body = RefundOrderSchema.parse(req.body);

      await orderService.refundOrder({
        orderId: req.params.id,
        reason: body.reason,
        requestedBy: body.requestedBy,
        correlationId:
          idempotencyKey ??
          req.headers["x-correlation-id"] as string ??
          uuidv4(),
      });

      const order = await orderService.getOrder(req.params.id);

      return reply.status(200).send({
        success: true,
        data: order,
      });
    }
  );

  // ── GET /orders/:id ───────────────────────────────────────────
  fastify.get(
    "/orders/:id",
    {
      schema: {
        params: {
          type: "object",
          properties: { id: { type: "string" } },
        },
      },
    },
    async (
      req: FastifyRequest<{ Params: { id: string } }>,
      reply: FastifyReply
    ) => {
      const order = await orderService.getOrder(req.params.id);
      return reply.send({ success: true, data: order });
    }
  );

  // ── GET /orders/:id/events ────────────────────────────────────
  // Returns full event history for an order (audit log)
  fastify.get(
    "/orders/:id/events",
    {
      schema: {
        params: {
          type: "object",
          properties: { id: { type: "string" } },
        },
      },
    },
    async (
      req: FastifyRequest<{ Params: { id: string } }>,
      reply: FastifyReply
    ) => {
      const events = await eventStore.loadEvents(req.params.id);

      if (events.length === 0) {
        throw new OrderNotFoundError(req.params.id);
      }

      return reply.send({
        success: true,
        data: events.map((e) => ({
          id: e.id,
          aggregateId: e.aggregateId,
          eventType: e.eventType,
          payload: e.payload,
          version: e.version,
          timestamp: e.timestamp.toISOString(),
          idempotencyKey: e.idempotencyKey,
        })),
      });
    }
  );

  // ── GET /orders/:id/ledger ────────────────────────────────────
  fastify.get(
    "/orders/:id/ledger",
    {
      schema: {
        params: {
          type: "object",
          properties: { id: { type: "string" } },
        },
      },
    },
    async (
      req: FastifyRequest<{ Params: { id: string } }>,
      reply: FastifyReply
    ) => {
      const entries = await ledger.getEntriesForOrder(req.params.id);

      return reply.send({
        success: true,
        data: entries.map((e) => ({
          ...e,
          timestamp: e.timestamp.toISOString(),
        })),
      });
    }
  );
}
