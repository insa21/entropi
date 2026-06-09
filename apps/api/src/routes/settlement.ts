import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { SettlementService } from "../domain/settlement-service";
import { Ledger, ledger } from "../infrastructure/ledger";
import { eventStore } from "../infrastructure/event-store";
import { projectionHandler } from "../infrastructure/projection-handler";
import { prisma } from "../infrastructure/database";

const settlementService = new SettlementService(
  eventStore,
  ledger,
  projectionHandler,
  prisma
);

export async function settlementRoutes(fastify: FastifyInstance): Promise<void> {
  // ── POST /settle ──────────────────────────────────────────────
  // Run daily settlement. Idempotent for same settlementDate.
  fastify.post(
    "/settle",
    {
      schema: {
        body: {
          type: "object",
          properties: {
            settlementDate: {
              type: "string",
              pattern: "^\\d{4}-\\d{2}-\\d{2}$",
            },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{ Body: { settlementDate?: string } }>,
      reply: FastifyReply
    ) => {
      const result = await settlementService.runSettlement(
        req.body?.settlementDate
      );

      return reply.status(200).send({ success: true, data: result });
    }
  );

  // ── GET /settlements ──────────────────────────────────────────
  fastify.get(
    "/settlements",
    {
      schema: {
        querystring: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 100, default: 30 },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{ Querystring: { limit?: number } }>,
      reply: FastifyReply
    ) => {
      const history = await settlementService.getSettlementHistory(
        req.query.limit ?? 30
      );

      return reply.send({ success: true, data: history });
    }
  );

  // ── GET /verify-ledger/:id ────────────────────────────────────
  fastify.get(
    "/verify-ledger/:id",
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
      const result = await ledger.verifyLedgerBalance(req.params.id);

      return reply.send({
        success: true,
        data: {
          orderId: req.params.id,
          balanced: result.balanced,
          net: result.net,
          message: result.balanced
            ? "Ledger is balanced (net = 0)"
            : `Ledger imbalance detected: ${result.net}`,
        },
      });
    }
  );

  // ── GET /dashboard/stats ──────────────────────────────────────
  fastify.get(
    "/dashboard/stats",
    {},
    async (_req: FastifyRequest, reply: FastifyReply) => {
      const [
        totalOrders,
        confirmedOrders,
        pendingOrders,
        failedOrders,
        refundedOrders,
        recentOrders,
        settlements,
        ledgerTotals,
      ] = await Promise.all([
        prisma.orderProjection.count(),
        prisma.orderProjection.count({ where: { paymentStatus: "confirmed" } }),
        prisma.orderProjection.count({ where: { paymentStatus: "pending" } }),
        prisma.orderProjection.count({ where: { paymentStatus: "failed" } }),
        prisma.orderProjection.count({ where: { paymentStatus: "refunded" } }),
        prisma.orderProjection.findMany({
          orderBy: { createdAt: "desc" },
          take: 10,
        }),
        settlementService.getSettlementHistory(7),
        ledger.getSettlementTotals(),
      ]);

      return reply.send({
        success: true,
        data: {
          totals: {
            totalOrders,
            confirmedOrders,
            pendingOrders,
            failedOrders,
            refundedOrders,
          },
          financial: ledgerTotals,
          recentOrders: recentOrders.map((o) => ({
            orderId: o.orderId,
            amount: o.amount.toFixed(4),
            paymentStatus: o.paymentStatus,
            createdAt: o.createdAt.toISOString(),
            lastEventType: o.lastEventType,
          })),
          recentSettlements: settlements,
        },
      });
    }
  );

  // ── POST /admin/rebuild-projections ──────────────────────────
  fastify.post(
    "/admin/rebuild-projections",
    {},
    async (_req: FastifyRequest, reply: FastifyReply) => {
      const result = await projectionHandler.rebuildAllProjections();

      return reply.send({
        success: true,
        data: {
          message: "Projections rebuilt successfully",
          ...result,
        },
      });
    }
  );
}
