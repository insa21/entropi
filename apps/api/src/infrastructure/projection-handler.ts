import { PrismaClient } from "@prisma/client";
import { Decimal } from "decimal.js";
import { StoredEvent } from "./event-store";
import { prisma as defaultPrisma } from "./database";

// =============================================================
// Projection Handler — CQRS Read Side
//
// Architecture Decision: Projection handlers consume domain events
// and update the OrderProjection read model. The read model is
// denormalized for query efficiency — every field needed for the
// dashboard is in one row per order.
//
// Rebuilding from scratch: If OrderProjection is ever corrupted or
// stale, we can call rebuildAllProjections() to replay all events
// from EventLog and reconstruct the complete state. This is a key
// benefit of event sourcing.
//
// Projection handlers are called within the same DB transaction
// as the event append, so the read model is always consistent
// with the event log.
// =============================================================

type PrismaTransactionClient = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;

export class ProjectionHandler {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  /**
   * Apply a single event to the OrderProjection.
   * Must be called within the same DB transaction as the event append.
   */
  async apply(
    event: StoredEvent,
    tx?: PrismaTransactionClient
  ): Promise<void> {
    const client = (tx ?? this.db) as PrismaClient;
    const payload = event.payload;
    // Use aggregateId as the canonical orderId — not all events include orderId in payload
    const orderId = event.aggregateId;

    switch (event.eventType) {
      case "OrderCreated":
        await client.orderProjection.create({
          data: {
            orderId,
            customerId: payload["customerId"] as string,
            amount: new Decimal(payload["amount"] as string),
            paymentMethod: payload["paymentMethod"] as string,
            paymentStatus: "pending",
            version: event.version,
            lastEventType: event.eventType,
          },
        });
        break;

      case "PaymentProcessing":
        await client.orderProjection.update({
          where: { orderId },
          data: {
            paymentStatus: "processing",
            version: event.version,
            lastEventType: event.eventType,
          },
        });
        break;

      case "PaymentConfirmed":
        await client.orderProjection.update({
          where: { orderId },
          data: {
            paymentStatus: "confirmed",
            chargeId: payload["chargeId"] as string,
            version: event.version,
            lastEventType: event.eventType,
          },
        });
        break;

      case "PaymentFailed":
        await client.orderProjection.update({
          where: { orderId },
          data: {
            paymentStatus: "failed",
            version: event.version,
            lastEventType: event.eventType,
          },
        });
        break;

      case "FeeCalculated":
        await client.orderProjection.update({
          where: { orderId },
          data: {
            feeAmount: new Decimal(payload["feeAmount"] as string),
            payoutAmount: new Decimal(
              new Decimal(payload["baseAmount"] as string)
                .minus(new Decimal(payload["feeAmount"] as string))
                .toFixed(4)
            ),
            version: event.version,
            lastEventType: event.eventType,
          },
        });
        break;

      case "RefundRequested":
        await client.orderProjection.update({
          where: { orderId },
          data: {
            paymentStatus: "refund_requested",
            version: event.version,
            lastEventType: event.eventType,
          },
        });
        break;

      case "RefundProcessed":
        await client.orderProjection.update({
          where: { orderId },
          data: {
            paymentStatus: "refunded",
            version: event.version,
            lastEventType: event.eventType,
          },
        });
        break;

      case "SettlementProcessed":
        // SettlementProcessed is aggregate-level, orderId from payload
        if (payload["orderId"]) {
          await client.orderProjection.update({
            where: { orderId: payload["orderId"] as string },
            data: {
              settlementId: payload["settlementId"] as string,
              version: event.version,
              lastEventType: event.eventType,
            },
          });
        }
        break;

      case "OrderShipped":
      case "OrderDelivered":
        await client.orderProjection.update({
          where: { orderId },
          data: {
            version: event.version,
            lastEventType: event.eventType,
          },
        });
        break;

      default:
        // Unknown event types are silently ignored (forward compatibility)
        break;
    }
  }

  /**
   * Rebuild all projections by replaying every event from the EventLog.
   *
   * This is a destructive operation: it drops all existing projections
   * and rebuilds from scratch. Use in maintenance windows or for recovery.
   *
   * Steps:
   * 1. Delete all OrderProjection rows
   * 2. Load all events from EventLog ordered by (aggregateId, version)
   * 3. Apply each event via the projection handler
   */
  async rebuildAllProjections(): Promise<{ eventsReplayed: number; ordersRebuilt: number }> {
    let eventsReplayed = 0;

    // Step 1: Wipe the projection table
    await this.db.orderProjection.deleteMany({});

    // Step 2: Load all events ordered by aggregate then version
    const allEvents = await this.db.eventLog.findMany({
      orderBy: [{ aggregateId: "asc" }, { version: "asc" }],
    });

    // Step 3: Replay
    for (const raw of allEvents) {
      const event: StoredEvent = {
        id: raw.id,
        aggregateId: raw.aggregateId,
        eventType: raw.eventType,
        payload: raw.payload as Record<string, unknown>,
        version: raw.version,
        timestamp: raw.timestamp,
        idempotencyKey: raw.idempotencyKey,
      };

      await this.apply(event);
      eventsReplayed++;
    }

    const ordersRebuilt = await this.db.orderProjection.count();

    return { eventsReplayed, ordersRebuilt };
  }

  /**
   * Rebuild projection for a single order.
   * Useful for targeted recovery without a full rebuild.
   */
  async rebuildOrderProjection(orderId: string): Promise<void> {
    // Delete existing projection for this order
    await this.db.orderProjection.deleteMany({ where: { orderId } });

    // Load all events for this aggregate
    const events = await this.db.eventLog.findMany({
      where: { aggregateId: orderId },
      orderBy: { version: "asc" },
    });

    for (const raw of events) {
      const event: StoredEvent = {
        id: raw.id,
        aggregateId: raw.aggregateId,
        eventType: raw.eventType,
        payload: raw.payload as Record<string, unknown>,
        version: raw.version,
        timestamp: raw.timestamp,
        idempotencyKey: raw.idempotencyKey,
      };

      await this.apply(event);
    }
  }
}

export const projectionHandler = new ProjectionHandler();
