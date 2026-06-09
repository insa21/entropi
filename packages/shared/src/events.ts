// =============================================================
// Domain Event Types
// All events are immutable value objects — never mutated after creation
// =============================================================

export type PaymentMethod = "card" | "bank_transfer" | "crypto";

export type PaymentStatus =
  | "pending"
  | "processing"
  | "confirmed"
  | "failed"
  | "refund_requested"
  | "refunded";

export type LedgerAccount =
  | "order_balance"
  | "order_pending"
  | "payment_received"
  | "fees_owed"
  | "seller_payout";

// ── Event Metadata ──────────────────────────────────────────

export interface EventMetadata {
  readonly correlationId: string;
  readonly causationId?: string;
  readonly userId?: string;
  readonly ipAddress?: string;
}

// ── Base Event ───────────────────────────────────────────────

export interface BaseEvent {
  readonly aggregateId: string;
  readonly version: number;
  readonly timestamp: string; // ISO 8601
  readonly metadata: EventMetadata;
}

// ── Concrete Events ──────────────────────────────────────────

export interface OrderCreatedEvent extends BaseEvent {
  readonly eventType: "OrderCreated";
  readonly payload: {
    readonly orderId: string;
    readonly customerId: string;
    readonly amount: string; // Decimal string, e.g. "99.9900"
    readonly paymentMethod: PaymentMethod;
  };
}

export interface PaymentProcessingEvent extends BaseEvent {
  readonly eventType: "PaymentProcessing";
  readonly payload: {
    readonly orderId: string;
    readonly idempotencyKey: string;
  };
}

export interface PaymentConfirmedEvent extends BaseEvent {
  readonly eventType: "PaymentConfirmed";
  readonly payload: {
    readonly orderId: string;
    readonly chargeId: string;
    readonly amount: string;
    readonly idempotencyKey: string;
  };
}

export interface PaymentFailedEvent extends BaseEvent {
  readonly eventType: "PaymentFailed";
  readonly payload: {
    readonly orderId: string;
    readonly reason: string;
    readonly errorCode?: string;
  };
}

export interface FeeCalculatedEvent extends BaseEvent {
  readonly eventType: "FeeCalculated";
  readonly payload: {
    readonly orderId: string;
    readonly feeAmount: string;
    readonly feeRate: string; // "0.03"
    readonly baseAmount: string;
  };
}

export interface RefundRequestedEvent extends BaseEvent {
  readonly eventType: "RefundRequested";
  readonly payload: {
    readonly orderId: string;
    readonly reason: string;
    readonly requestedBy: string;
  };
}

export interface RefundProcessedEvent extends BaseEvent {
  readonly eventType: "RefundProcessed";
  readonly payload: {
    readonly orderId: string;
    readonly refundAmount: string;
    readonly refundId: string;
  };
}

export interface SettlementProcessedEvent extends BaseEvent {
  readonly eventType: "SettlementProcessed";
  readonly payload: {
    readonly orderId: string;
    readonly settlementId: string;
    readonly payoutAmount: string;
    readonly settledAt: string;
  };
}

export interface OrderShippedEvent extends BaseEvent {
  readonly eventType: "OrderShipped";
  readonly payload: {
    readonly orderId: string;
    readonly trackingNumber: string;
    readonly carrier: string;
  };
}

export interface OrderDeliveredEvent extends BaseEvent {
  readonly eventType: "OrderDelivered";
  readonly payload: {
    readonly orderId: string;
    readonly deliveredAt: string;
  };
}

// ── Discriminated Union ──────────────────────────────────────

export type DomainEvent =
  | OrderCreatedEvent
  | PaymentProcessingEvent
  | PaymentConfirmedEvent
  | PaymentFailedEvent
  | FeeCalculatedEvent
  | RefundRequestedEvent
  | RefundProcessedEvent
  | SettlementProcessedEvent
  | OrderShippedEvent
  | OrderDeliveredEvent;

export type EventType = DomainEvent["eventType"];

// ── Type Guards ──────────────────────────────────────────────

export const isOrderCreated = (e: DomainEvent): e is OrderCreatedEvent =>
  e.eventType === "OrderCreated";

export const isPaymentConfirmed = (e: DomainEvent): e is PaymentConfirmedEvent =>
  e.eventType === "PaymentConfirmed";

export const isFeeCalculated = (e: DomainEvent): e is FeeCalculatedEvent =>
  e.eventType === "FeeCalculated";

export const isSettlementProcessed = (e: DomainEvent): e is SettlementProcessedEvent =>
  e.eventType === "SettlementProcessed";

export const isRefundProcessed = (e: DomainEvent): e is RefundProcessedEvent =>
  e.eventType === "RefundProcessed";
