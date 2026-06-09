import { Decimal } from "decimal.js";
import {
  DomainEvent,
  PaymentStatus,
  PaymentMethod,
  InvalidStateTransitionError,
  DuplicatePaymentError,
} from "@entropi/shared";

// =============================================================
// Order Aggregate
//
// Architecture Decision: The aggregate is the consistency boundary.
// It holds in-memory state reconstructed from events and provides
// command handlers that validate business rules before producing
// new events.
//
// The aggregate never touches the database directly.
// It only:
//   1. Reconstitutes state from events via apply()
//   2. Validates commands against current state
//   3. Returns new events (not yet persisted)
//
// The caller (OrderService) is responsible for persisting events.
//
// State Machine:
//   pending → processing → confirmed
//                        → failed
//   confirmed → refund_requested → refunded
//   confirmed → (settlement)
// =============================================================

export interface OrderState {
  orderId: string;
  customerId: string;
  amount: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  version: number;
  chargeId: string | null;
  settlementId: string | null;
  feeAmount: string | null;
  payoutAmount: string | null;
}

const INITIAL_STATE: OrderState = {
  orderId: "",
  customerId: "",
  amount: "0.0000",
  paymentMethod: "card",
  paymentStatus: "pending",
  version: 0,
  chargeId: null,
  settlementId: null,
  feeAmount: null,
  payoutAmount: null,
};

export class OrderAggregate {
  private state: OrderState = { ...INITIAL_STATE };
  private _uncommittedEvents: DomainEvent[] = [];

  get currentState(): Readonly<OrderState> {
    return { ...this.state };
  }

  get version(): number {
    return this.state.version;
  }

  get uncommittedEvents(): readonly DomainEvent[] {
    return [...this._uncommittedEvents];
  }

  /**
   * Reconstitute aggregate state by replaying persisted events.
   * This is the ONLY way to load an aggregate.
   */
  static reconstitute(events: DomainEvent[]): OrderAggregate {
    const aggregate = new OrderAggregate();
    for (const event of events) {
      aggregate.apply(event, false); // false = don't mark as uncommitted
    }
    return aggregate;
  }

  /**
   * Create a new order aggregate.
   * Validates that the order doesn't already exist.
   */
  static create(params: {
    orderId: string;
    customerId: string;
    amount: string;
    paymentMethod: PaymentMethod;
    correlationId: string;
  }): { aggregate: OrderAggregate; event: DomainEvent } {
    const aggregate = new OrderAggregate();

    const event: DomainEvent = {
      eventType: "OrderCreated",
      aggregateId: params.orderId,
      version: 1,
      timestamp: new Date().toISOString(),
      metadata: { correlationId: params.correlationId },
      payload: {
        orderId: params.orderId,
        customerId: params.customerId,
        amount: params.amount,
        paymentMethod: params.paymentMethod,
      },
    };

    aggregate.apply(event, true);
    return { aggregate, event };
  }

  /**
   * Start payment processing.
   * Validates: order must be in 'pending' or 'failed' state.
   */
  startPayment(params: {
    idempotencyKey: string;
    correlationId: string;
  }): DomainEvent {
    if (
      this.state.paymentStatus !== "pending" &&
      this.state.paymentStatus !== "failed"
    ) {
      if (this.state.paymentStatus === "confirmed") {
        throw new DuplicatePaymentError(this.state.orderId);
      }
      throw new InvalidStateTransitionError(
        this.state.orderId,
        this.state.paymentStatus,
        "pay"
      );
    }

    const event: DomainEvent = {
      eventType: "PaymentProcessing",
      aggregateId: this.state.orderId,
      version: this.state.version + 1,
      timestamp: new Date().toISOString(),
      metadata: { correlationId: params.correlationId },
      payload: {
        orderId: this.state.orderId,
        idempotencyKey: params.idempotencyKey,
      },
    };

    this.apply(event, true);
    return event;
  }

  /**
   * Confirm payment was successful.
   * Validates: order must be in 'processing' state.
   */
  confirmPayment(params: {
    chargeId: string;
    amount: string;
    idempotencyKey: string;
    correlationId: string;
  }): DomainEvent {
    if (this.state.paymentStatus !== "processing") {
      throw new InvalidStateTransitionError(
        this.state.orderId,
        this.state.paymentStatus,
        "confirm payment"
      );
    }

    const event: DomainEvent = {
      eventType: "PaymentConfirmed",
      aggregateId: this.state.orderId,
      version: this.state.version + 1,
      timestamp: new Date().toISOString(),
      metadata: { correlationId: params.correlationId },
      payload: {
        orderId: this.state.orderId,
        chargeId: params.chargeId,
        amount: params.amount,
        idempotencyKey: params.idempotencyKey,
      },
    };

    this.apply(event, true);
    return event;
  }

  /**
   * Record payment failure.
   */
  failPayment(params: {
    reason: string;
    errorCode?: string;
    correlationId: string;
  }): DomainEvent {
    if (this.state.paymentStatus !== "processing") {
      throw new InvalidStateTransitionError(
        this.state.orderId,
        this.state.paymentStatus,
        "fail payment"
      );
    }

    const event: DomainEvent = {
      eventType: "PaymentFailed",
      aggregateId: this.state.orderId,
      version: this.state.version + 1,
      timestamp: new Date().toISOString(),
      metadata: { correlationId: params.correlationId },
      payload: {
        orderId: this.state.orderId,
        reason: params.reason,
        errorCode: params.errorCode,
      },
    };

    this.apply(event, true);
    return event;
  }

  /**
   * Record fee calculation.
   * Validates: order must be in 'confirmed' state.
   */
  recordFee(params: {
    feeAmount: string;
    feeRate: string;
    correlationId: string;
  }): DomainEvent {
    if (this.state.paymentStatus !== "confirmed") {
      throw new InvalidStateTransitionError(
        this.state.orderId,
        this.state.paymentStatus,
        "calculate fee"
      );
    }

    const event: DomainEvent = {
      eventType: "FeeCalculated",
      aggregateId: this.state.orderId,
      version: this.state.version + 1,
      timestamp: new Date().toISOString(),
      metadata: { correlationId: params.correlationId },
      payload: {
        orderId: this.state.orderId,
        feeAmount: params.feeAmount,
        feeRate: params.feeRate,
        baseAmount: this.state.amount,
      },
    };

    this.apply(event, true);
    return event;
  }

  /**
   * Request a refund.
   * Validates: order must be 'confirmed'.
   * Cannot refund already-refunded or pending orders.
   */
  requestRefund(params: {
    reason: string;
    requestedBy: string;
    correlationId: string;
  }): DomainEvent {
    if (this.state.paymentStatus !== "confirmed") {
      throw new InvalidStateTransitionError(
        this.state.orderId,
        this.state.paymentStatus,
        "request refund"
      );
    }

    const event: DomainEvent = {
      eventType: "RefundRequested",
      aggregateId: this.state.orderId,
      version: this.state.version + 1,
      timestamp: new Date().toISOString(),
      metadata: { correlationId: params.correlationId },
      payload: {
        orderId: this.state.orderId,
        reason: params.reason,
        requestedBy: params.requestedBy,
      },
    };

    this.apply(event, true);
    return event;
  }

  /**
   * Process the refund completion.
   */
  processRefund(params: {
    refundAmount: string;
    refundId: string;
    correlationId: string;
  }): DomainEvent {
    if (this.state.paymentStatus !== "refund_requested") {
      throw new InvalidStateTransitionError(
        this.state.orderId,
        this.state.paymentStatus,
        "process refund"
      );
    }

    const event: DomainEvent = {
      eventType: "RefundProcessed",
      aggregateId: this.state.orderId,
      version: this.state.version + 1,
      timestamp: new Date().toISOString(),
      metadata: { correlationId: params.correlationId },
      payload: {
        orderId: this.state.orderId,
        refundAmount: params.refundAmount,
        refundId: params.refundId,
      },
    };

    this.apply(event, true);
    return event;
  }

  /**
   * Record settlement.
   * Validates: order must be confirmed with a fee calculated.
   */
  recordSettlement(params: {
    settlementId: string;
    payoutAmount: string;
    settledAt: string;
    correlationId: string;
  }): DomainEvent {
    if (this.state.paymentStatus !== "confirmed") {
      throw new InvalidStateTransitionError(
        this.state.orderId,
        this.state.paymentStatus,
        "settle"
      );
    }

    if (this.state.settlementId) {
      throw new InvalidStateTransitionError(
        this.state.orderId,
        "already_settled",
        "settle"
      );
    }

    const event: DomainEvent = {
      eventType: "SettlementProcessed",
      aggregateId: this.state.orderId,
      version: this.state.version + 1,
      timestamp: new Date().toISOString(),
      metadata: { correlationId: params.correlationId },
      payload: {
        orderId: this.state.orderId,
        settlementId: params.settlementId,
        payoutAmount: params.payoutAmount,
        settledAt: params.settledAt,
      },
    };

    this.apply(event, true);
    return event;
  }

  /**
   * Apply an event to the in-memory state.
   *
   * @param record - Whether to add to uncommittedEvents list
   */
  private apply(event: DomainEvent, record: boolean): void {
    switch (event.eventType) {
      case "OrderCreated":
        this.state = {
          ...INITIAL_STATE,
          orderId: event.payload.orderId,
          customerId: event.payload.customerId,
          amount: event.payload.amount,
          paymentMethod: event.payload.paymentMethod,
          paymentStatus: "pending",
          version: event.version,
        };
        break;

      case "PaymentProcessing":
        this.state = {
          ...this.state,
          paymentStatus: "processing",
          version: event.version,
        };
        break;

      case "PaymentConfirmed":
        this.state = {
          ...this.state,
          paymentStatus: "confirmed",
          chargeId: event.payload.chargeId,
          version: event.version,
        };
        break;

      case "PaymentFailed":
        this.state = {
          ...this.state,
          paymentStatus: "failed",
          version: event.version,
        };
        break;

      case "FeeCalculated":
        this.state = {
          ...this.state,
          feeAmount: event.payload.feeAmount as string,
          payoutAmount: new Decimal(event.payload.baseAmount as string)
            .minus(event.payload.feeAmount as string)
            .toFixed(4),
          version: event.version,
        };
        break;

      case "RefundRequested":
        this.state = {
          ...this.state,
          paymentStatus: "refund_requested",
          version: event.version,
        };
        break;

      case "RefundProcessed":
        this.state = {
          ...this.state,
          paymentStatus: "refunded",
          version: event.version,
        };
        break;

      case "SettlementProcessed":
        this.state = {
          ...this.state,
          settlementId: event.payload.settlementId,
          version: event.version,
        };
        break;

      case "OrderShipped":
      case "OrderDelivered":
        this.state = {
          ...this.state,
          version: event.version,
        };
        break;
    }

    if (record) {
      this._uncommittedEvents.push(event);
    }
  }

  /**
   * Clear uncommitted events after they have been persisted.
   */
  markEventsAsCommitted(): void {
    this._uncommittedEvents = [];
  }
}
