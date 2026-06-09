import { PrismaClient } from "@prisma/client";
import { v4 as uuidv4 } from "uuid";
import { formatMoney, DuplicateSettlementError } from "@entropi/shared";
import { Decimal } from "decimal.js";
import { EventStore, StoredEvent } from "../infrastructure/event-store";
import { Ledger } from "../infrastructure/ledger";
import { ProjectionHandler } from "../infrastructure/projection-handler";
import { OrderAggregate } from "./order-aggregate";
import { prisma as defaultPrisma } from "../infrastructure/database";

// =============================================================
// Settlement Service
//
// Architecture Decision: Settlement is a daily batch process that
// moves confirmed, unsettled orders from "payment received" to
// "seller payout" state.
//
// Idempotency: A SettlementRecord with a unique date constraint
// prevents double settlement. Replaying the settle endpoint on
// the same day returns the original result without creating new
// ledger entries or events.
//
// Each order's settlement creates:
//   DEBIT  seller_payout   [payoutAmount]
//   CREDIT payment_received [payoutAmount]
// =============================================================

export interface SettlementResult {
  settlementId: string;
  settlementDate: string;
  settled: number;
  skipped: number;
  totalRevenue: string;
  totalFees: string;
  totalPayouts: string;
}

export class SettlementService {
  constructor(
    private readonly eventStore: EventStore,
    private readonly ledger: Ledger,
    private readonly projectionHandler: ProjectionHandler,
    private readonly db: PrismaClient = defaultPrisma
  ) {}

  /**
   * Run daily settlement.
   *
   * Idempotent: calling twice for the same date returns the
   * same result without creating duplicate ledger entries.
   */
  async runSettlement(settlementDate?: string): Promise<SettlementResult> {
    const dateStr =
      settlementDate ?? new Date().toISOString().split("T")[0]!;
    const date = new Date(dateStr);

    // ── Idempotency check ────────────────────────────────────
    const existing = await this.db.settlementRecord.findUnique({
      where: { settlementDate: date },
    });

    if (existing) {
      return {
        settlementId: existing.id,
        settlementDate: dateStr,
        settled: existing.ordersSettled,
        skipped: 0,
        totalRevenue: existing.totalRevenue.toFixed(4),
        totalFees: existing.totalFees.toFixed(4),
        totalPayouts: existing.totalPayouts.toFixed(4),
      };
    }

    // ── Find all confirmed, unsettled orders ────────────────
    const eligibleOrders = await this.db.orderProjection.findMany({
      where: {
        paymentStatus: "confirmed",
        settlementId: null,
      },
    });

    const settlementId = uuidv4();
    let settled = 0;
    let skipped = 0;
    let totalRevenue = new Decimal(0);
    let totalFees = new Decimal(0);
    let totalPayouts = new Decimal(0);

    const settledAt = new Date().toISOString();

    for (const order of eligibleOrders) {
      try {
        await this.settleOrder({
          orderId: order.orderId,
          settlementId,
          settledAt,
          payoutAmount: order.payoutAmount?.toFixed(4) ?? order.amount.toFixed(4),
        });

        totalRevenue = totalRevenue.plus(new Decimal(order.amount.toString()));
        totalFees = totalFees.plus(
          new Decimal(order.feeAmount?.toString() ?? "0")
        );
        totalPayouts = totalPayouts.plus(
          new Decimal(order.payoutAmount?.toString() ?? order.amount.toString())
        );
        settled++;
      } catch (err) {
        // Log and skip problematic orders — don't fail the whole batch
        console.error(`Failed to settle order ${order.orderId}:`, err);
        skipped++;
      }
    }

    // Record the settlement
    const record = await this.db.settlementRecord.create({
      data: {
        id: settlementId,
        settlementDate: date,
        ordersSettled: settled,
        totalRevenue: new Decimal(totalRevenue.toFixed(4)),
        totalFees: new Decimal(totalFees.toFixed(4)),
        totalPayouts: new Decimal(totalPayouts.toFixed(4)),
      },
    });

    return {
      settlementId: record.id,
      settlementDate: dateStr,
      settled,
      skipped,
      totalRevenue: record.totalRevenue.toFixed(4),
      totalFees: record.totalFees.toFixed(4),
      totalPayouts: record.totalPayouts.toFixed(4),
    };
  }

  /**
   * Settle a single order within the daily batch.
   */
  private async settleOrder(params: {
    orderId: string;
    settlementId: string;
    settledAt: string;
    payoutAmount: string;
  }): Promise<StoredEvent> {
    const correlationId = uuidv4();

    // Load and reconstitute aggregate
    const events = await this.eventStore.loadEvents(params.orderId);
    const aggregate = OrderAggregate.reconstitute(
      events.map((e) => ({
        aggregateId: e.aggregateId,
        eventType: e.eventType as never,
        version: e.version,
        timestamp: e.timestamp.toISOString(),
        payload: e.payload as never,
        metadata: (e.payload["metadata"] as never) ?? { correlationId },
      }))
    );

    const settlementEvent = aggregate.recordSettlement({
      settlementId: params.settlementId,
      payoutAmount: params.payoutAmount,
      settledAt: params.settledAt,
      correlationId,
    });

    return await this.db.$transaction(
      async (tx) => {
        const stored = await this.eventStore.appendEvent({
          aggregateId: params.orderId,
          eventType: settlementEvent.eventType,
          payload: {
            ...settlementEvent.payload,
            metadata: settlementEvent.metadata,
          },
          version: settlementEvent.version,
          idempotencyKey: `settle:${params.settlementId}:${params.orderId}`,
          tx: tx as unknown as Parameters<typeof this.eventStore.appendEvent>[0]["tx"],
        });

        // Payout ledger entry
        await this.ledger.post(
          params.orderId,
          [
            { account: "seller_payout", debit: params.payoutAmount },
            { account: "payment_received", credit: params.payoutAmount },
          ],
          tx as unknown as Parameters<typeof this.ledger.post>[2]
        );

        await this.projectionHandler.apply(
          stored,
          tx as unknown as Parameters<typeof this.projectionHandler.apply>[1]
        );

        return stored;
      },
      { isolationLevel: "Serializable" }
    );
  }

  /**
   * Get settlement history.
   */
  async getSettlementHistory(limit = 30) {
    const records = await this.db.settlementRecord.findMany({
      orderBy: { settlementDate: "desc" },
      take: limit,
    });

    return records.map((r) => ({
      id: r.id,
      settlementDate: r.settlementDate.toISOString().split("T")[0],
      ordersSettled: r.ordersSettled,
      totalRevenue: r.totalRevenue.toFixed(4),
      totalFees: r.totalFees.toFixed(4),
      totalPayouts: r.totalPayouts.toFixed(4),
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
