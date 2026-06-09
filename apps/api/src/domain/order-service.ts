import { PrismaClient } from "@prisma/client";
import { v4 as uuidv4 } from "uuid";
import {
  calculateFee,
  formatMoney,
  PaymentMethod,
  OrderNotFoundError,
  VersionConflictError,
  CardDeclinedError,
  StripeError,
} from "@entropi/shared";
import { EventStore, StoredEvent } from "../infrastructure/event-store";
import { Ledger } from "../infrastructure/ledger";
import { StripeMock } from "../infrastructure/stripe-mock";
import { ProjectionHandler } from "../infrastructure/projection-handler";
import { OrderAggregate } from "./order-aggregate";
import { prisma as defaultPrisma } from "../infrastructure/database";

// =============================================================
// Order Service — Domain Service (Command Side)
//
// Architecture Decision: The service orchestrates all writes:
//   1. Load aggregate from event store
//   2. Execute command (returns new event)
//   3. Within a SERIALIZABLE transaction:
//      a. Append event to EventLog (OCC check)
//      b. Post ledger entries
//      c. Update OrderProjection
//
// All three writes are atomic. If any step fails, the transaction
// rolls back and no partial state exists.
//
// Idempotency flow:
//   - Before doing any work, check if idempotencyKey already exists
//   - If yes, return the existing result immediately
//   - If no, proceed with the command
//   - The unique constraint on idempotencyKey prevents a race between
//     two concurrent requests with the same key
// =============================================================

export interface CreateOrderParams {
  orderId: string;
  customerId: string;
  amount: string;
  paymentMethod: PaymentMethod;
  correlationId?: string;
}

export interface PayOrderParams {
  orderId: string;
  idempotencyKey: string;
  correlationId?: string;
}

export interface RefundOrderParams {
  orderId: string;
  reason: string;
  requestedBy: string;
  correlationId?: string;
}

export class OrderService {
  constructor(
    private readonly eventStore: EventStore,
    private readonly ledger: Ledger,
    private readonly stripe: StripeMock,
    private readonly projectionHandler: ProjectionHandler,
    private readonly db: PrismaClient = defaultPrisma
  ) {}

  /**
   * Create a new order.
   *
   * Ledger entries created:
   *   DEBIT  order_balance  [amount]  ← order created, customer owes
   *   CREDIT order_pending  [amount]  ← we expect payment
   */
  async createOrder(params: CreateOrderParams): Promise<StoredEvent> {
    const correlationId = params.correlationId ?? uuidv4();

    // Check for duplicate orderId (idempotency for order creation)
    const existingEvents = await this.eventStore.loadEvents(params.orderId);
    if (existingEvents.length > 0) {
      // Order already exists — return the creation event
      return existingEvents[0]!;
    }

    const { aggregate, event: domainEvent } = OrderAggregate.create({
      orderId: params.orderId,
      customerId: params.customerId,
      amount: formatMoney(params.amount),
      paymentMethod: params.paymentMethod,
      correlationId,
    });

    // Atomic: append event + ledger + projection in one serializable tx
    const storedEvent = await this.db.$transaction(
      async (tx) => {
        const appended = await this.eventStore.appendEvent({
          aggregateId: params.orderId,
          eventType: domainEvent.eventType,
          payload: {
            ...domainEvent.payload,
            metadata: domainEvent.metadata,
          },
          version: domainEvent.version,
          tx: tx as unknown as Parameters<typeof this.eventStore.appendEvent>[0]["tx"],
        });

        await this.ledger.post(
          params.orderId,
          [
            { account: "order_balance", debit: formatMoney(params.amount) },
            { account: "order_pending", credit: formatMoney(params.amount) },
          ],
          tx as unknown as Parameters<typeof this.ledger.post>[2]
        );

        await this.projectionHandler.apply(
          appended,
          tx as unknown as Parameters<typeof this.projectionHandler.apply>[1]
        );

        return appended;
      },
      { isolationLevel: "Serializable" }
    );

    aggregate.markEventsAsCommitted();
    return storedEvent;
  }

  /**
   * Process payment for an order.
   *
   * This is the most complex command, combining:
   * - Idempotency check (before any work)
   * - State machine validation
   * - Optimistic concurrency control
   * - Stripe charge (outside transaction — cannot wrap network calls in a DB tx)
   * - Atomic DB write (event + ledger + projection)
   * - Fee calculation (in same transaction)
   *
   * Ledger entries created on success:
   *   DEBIT  payment_received [amount]   ← payment came in
   *   CREDIT order_balance    [amount]   ← clears the order balance
   *   DEBIT  fees_owed        [fee]      ← fee is owed
   *   CREDIT payment_received [fee]      ← fee comes out of payment
   */
  async payOrder(params: PayOrderParams): Promise<{
    event: StoredEvent;
    chargeId: string;
  }> {
    const correlationId = params.correlationId ?? uuidv4();

    // ── Step 1: Idempotency check ──────────────────────────────
    // If we've already processed this idempotency key, return the cached result.
    const existingEvent = await this.eventStore.findByIdempotencyKey(
      `pay:${params.idempotencyKey}`
    );
    if (existingEvent) {
      return {
        event: existingEvent,
        chargeId: (existingEvent.payload["chargeId"] as string) ?? "",
      };
    }

    // ── Step 2: Load and validate aggregate state ──────────────
    const events = await this.eventStore.loadEvents(params.orderId);
    if (events.length === 0) {
      throw new OrderNotFoundError(params.orderId);
    }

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

    const state = aggregate.currentState;

    // ── Step 3: Emit PaymentProcessing event ───────────────────
    const processingEvent = aggregate.startPayment({
      idempotencyKey: params.idempotencyKey,
      correlationId,
    });

    // Persist the "processing" state before hitting Stripe
    // This prevents duplicate charges if the server crashes mid-flight
    await this.db.$transaction(
      async (tx) => {
        const appended = await this.eventStore.appendEvent({
          aggregateId: params.orderId,
          eventType: processingEvent.eventType,
          payload: {
            ...processingEvent.payload,
            metadata: processingEvent.metadata,
          },
          version: processingEvent.version,
          tx: tx as unknown as Parameters<typeof this.eventStore.appendEvent>[0]["tx"],
        });

        await this.projectionHandler.apply(
          appended,
          tx as unknown as Parameters<typeof this.projectionHandler.apply>[1]
        );
      },
      { isolationLevel: "Serializable" }
    );

    // ── Step 4: Call Stripe (outside transaction) ──────────────
    let chargeResult: { chargeId: string; status: "success" };
    try {
      chargeResult = await this.stripe.processPayment(
        state.amount,
        params.idempotencyKey
      );
    } catch (stripeErr) {
      // Record failure atomically
      const failedEvent = aggregate.failPayment({
        reason:
          stripeErr instanceof Error ? stripeErr.message : "Unknown payment error",
        errorCode:
          stripeErr instanceof CardDeclinedError
            ? stripeErr.declineCode
            : stripeErr instanceof StripeError
            ? stripeErr.stripeCode
            : undefined,
        correlationId,
      });

      await this.db.$transaction(
        async (tx) => {
          const appended = await this.eventStore.appendEvent({
            aggregateId: params.orderId,
            eventType: failedEvent.eventType,
            payload: {
              ...failedEvent.payload,
              metadata: failedEvent.metadata,
            },
            version: failedEvent.version,
            tx: tx as unknown as Parameters<typeof this.eventStore.appendEvent>[0]["tx"],
          });

          await this.projectionHandler.apply(
            appended,
            tx as unknown as Parameters<typeof this.projectionHandler.apply>[1]
          );
        },
        { isolationLevel: "Serializable" }
      );

      throw stripeErr;
    }

    // ── Step 5: Confirm payment + calculate fees (atomic) ──────
    const confirmedEvent = aggregate.confirmPayment({
      chargeId: chargeResult.chargeId,
      amount: state.amount,
      idempotencyKey: params.idempotencyKey,
      correlationId,
    });

    const { fee, payout, feeRate } = calculateFee(state.amount);

    const feeEvent = aggregate.recordFee({
      feeAmount: fee,
      feeRate,
      correlationId,
    });

    const storedEvent = await this.db.$transaction(
      async (tx) => {
        // Append PaymentConfirmed
        const confirmedStored = await this.eventStore.appendEvent({
          aggregateId: params.orderId,
          eventType: confirmedEvent.eventType,
          payload: {
            ...confirmedEvent.payload,
            metadata: confirmedEvent.metadata,
          },
          version: confirmedEvent.version,
          idempotencyKey: `pay:${params.idempotencyKey}`,
          tx: tx as unknown as Parameters<typeof this.eventStore.appendEvent>[0]["tx"],
        });

        // Append FeeCalculated
        const feeStored = await this.eventStore.appendEvent({
          aggregateId: params.orderId,
          eventType: feeEvent.eventType,
          payload: {
            ...feeEvent.payload,
            metadata: feeEvent.metadata,
          },
          version: feeEvent.version,
          tx: tx as unknown as Parameters<typeof this.eventStore.appendEvent>[0]["tx"],
        });

        // Post ledger entries
        await this.ledger.post(
          params.orderId,
          [
            // Payment received clears order balance
            { account: "payment_received", debit: state.amount },
            { account: "order_balance", credit: state.amount },
            // Fee allocation
            { account: "fees_owed", debit: fee },
            { account: "payment_received", credit: fee },
          ],
          tx as unknown as Parameters<typeof this.ledger.post>[2]
        );

        // Also clear the order_pending → order_balance offset
        await this.ledger.post(
          params.orderId,
          [
            { account: "order_pending", debit: state.amount },
            { account: "order_balance", credit: state.amount },
          ],
          tx as unknown as Parameters<typeof this.ledger.post>[2]
        );

        // Update projections
        await this.projectionHandler.apply(
          confirmedStored,
          tx as unknown as Parameters<typeof this.projectionHandler.apply>[1]
        );
        await this.projectionHandler.apply(
          feeStored,
          tx as unknown as Parameters<typeof this.projectionHandler.apply>[1]
        );

        return confirmedStored;
      },
      { isolationLevel: "Serializable" }
    );

    aggregate.markEventsAsCommitted();
    return { event: storedEvent, chargeId: chargeResult.chargeId };
  }

  /**
   * Request a refund for a confirmed order.
   *
   * State validation: order must be in 'confirmed' state.
   * A refund goes through two events: RefundRequested → RefundProcessed.
   * This allows an approval workflow to be inserted between them.
   *
   * In this implementation, both steps happen atomically.
   */
  async refundOrder(params: RefundOrderParams): Promise<StoredEvent> {
    const correlationId = params.correlationId ?? uuidv4();

    const events = await this.eventStore.loadEvents(params.orderId);
    if (events.length === 0) {
      throw new OrderNotFoundError(params.orderId);
    }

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

    const state = aggregate.currentState;

    // Validate state (throws InvalidStateTransitionError if invalid)
    const requestEvent = aggregate.requestRefund({
      reason: params.reason,
      requestedBy: params.requestedBy,
      correlationId,
    });

    // Process refund via Stripe
    const refundResult = await this.stripe.processRefund(state.chargeId ?? "");

    const processedEvent = aggregate.processRefund({
      refundAmount: state.amount,
      refundId: refundResult.refundId,
      correlationId,
    });

    const storedEvent = await this.db.$transaction(
      async (tx) => {
        // Append RefundRequested
        const requestStored = await this.eventStore.appendEvent({
          aggregateId: params.orderId,
          eventType: requestEvent.eventType,
          payload: {
            ...requestEvent.payload,
            metadata: requestEvent.metadata,
          },
          version: requestEvent.version,
          tx: tx as unknown as Parameters<typeof this.eventStore.appendEvent>[0]["tx"],
        });

        // Append RefundProcessed
        const processedStored = await this.eventStore.appendEvent({
          aggregateId: params.orderId,
          eventType: processedEvent.eventType,
          payload: {
            ...processedEvent.payload,
            metadata: processedEvent.metadata,
          },
          version: processedEvent.version,
          tx: tx as unknown as Parameters<typeof this.eventStore.appendEvent>[0]["tx"],
        });

        // Reverse ledger entries (refund reversal)
        await this.ledger.post(
          params.orderId,
          [
            { account: "order_balance", debit: state.amount },
            { account: "payment_received", credit: state.amount },
          ],
          tx as unknown as Parameters<typeof this.ledger.post>[2]
        );

        await this.projectionHandler.apply(
          requestStored,
          tx as unknown as Parameters<typeof this.projectionHandler.apply>[1]
        );
        await this.projectionHandler.apply(
          processedStored,
          tx as unknown as Parameters<typeof this.projectionHandler.apply>[1]
        );

        return processedStored;
      },
      { isolationLevel: "Serializable" }
    );

    aggregate.markEventsAsCommitted();
    return storedEvent;
  }

  /**
   * Get order projection (read model).
   */
  async getOrder(orderId: string) {
    const projection = await this.db.orderProjection.findUnique({
      where: { orderId },
    });

    if (!projection) {
      throw new OrderNotFoundError(orderId);
    }

    return {
      orderId: projection.orderId,
      customerId: projection.customerId,
      amount: projection.amount.toFixed(4),
      paymentMethod: projection.paymentMethod,
      paymentStatus: projection.paymentStatus,
      feeAmount: projection.feeAmount?.toFixed(4) ?? null,
      payoutAmount: projection.payoutAmount?.toFixed(4) ?? null,
      chargeId: projection.chargeId,
      settlementId: projection.settlementId,
      version: projection.version,
      createdAt: projection.createdAt.toISOString(),
      updatedAt: projection.updatedAt.toISOString(),
      lastEventType: projection.lastEventType,
    };
  }
}
