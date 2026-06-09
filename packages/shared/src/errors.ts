// =============================================================
// Typed Error Classes
// All errors extend a base AppError with a code for API mapping
// =============================================================

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 400
  ) {
    super(message);
    this.name = this.constructor.name;
    // Maintains proper prototype chain in transpiled code
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ── Concurrency Errors ───────────────────────────────────────

/**
 * Thrown when optimistic concurrency check fails.
 * The caller should re-read the aggregate and retry.
 */
export class VersionConflictError extends AppError {
  constructor(
    public readonly aggregateId: string,
    public readonly expectedVersion: number,
    public readonly actualVersion: number
  ) {
    super(
      `Version conflict on aggregate ${aggregateId}: expected ${expectedVersion}, got ${actualVersion}`,
      "VERSION_CONFLICT",
      409
    );
  }
}

// ── Financial Errors ─────────────────────────────────────────

/**
 * Thrown when SUM(debits) - SUM(credits) ≠ 0 for an order.
 */
export class LedgerImbalanceError extends AppError {
  constructor(
    public readonly orderId: string,
    public readonly imbalance: string
  ) {
    super(
      `Ledger imbalance for order ${orderId}: net balance is ${imbalance} (expected 0)`,
      "LEDGER_IMBALANCE",
      500
    );
  }
}

/**
 * Thrown when a payment has already been processed for this order.
 */
export class DuplicatePaymentError extends AppError {
  constructor(public readonly orderId: string) {
    super(
      `Payment already processed for order ${orderId}`,
      "DUPLICATE_PAYMENT",
      409
    );
  }
}

/**
 * Thrown when a settlement has already been run for this order.
 */
export class DuplicateSettlementError extends AppError {
  constructor(public readonly orderId: string) {
    super(
      `Settlement already processed for order ${orderId}`,
      "DUPLICATE_SETTLEMENT",
      409
    );
  }
}

// ── State Machine Errors ─────────────────────────────────────

/**
 * Thrown when a command is issued on an order in an invalid state.
 */
export class InvalidStateTransitionError extends AppError {
  constructor(
    public readonly orderId: string,
    public readonly currentState: string,
    public readonly attemptedAction: string
  ) {
    super(
      `Cannot ${attemptedAction} order ${orderId} in state '${currentState}'`,
      "INVALID_STATE_TRANSITION",
      422
    );
  }
}

/**
 * Thrown when the requested order does not exist.
 */
export class OrderNotFoundError extends AppError {
  constructor(public readonly orderId: string) {
    super(`Order ${orderId} not found`, "ORDER_NOT_FOUND", 404);
  }
}

// ── Stripe Errors ────────────────────────────────────────────

export class StripeError extends AppError {
  constructor(message: string, public readonly stripeCode?: string) {
    super(message, "STRIPE_ERROR", 502);
  }
}

export class CardDeclinedError extends StripeError {
  constructor(public readonly declineCode: string = "generic_decline") {
    super(`Card declined: ${declineCode}`, "card_declined");
    this.name = "CardDeclinedError";
  }
}

export class StripeTimeoutError extends StripeError {
  constructor() {
    super("Stripe payment timed out", "timeout");
    this.name = "StripeTimeoutError";
  }
}

// ── Idempotency Errors ───────────────────────────────────────

/**
 * Thrown when the same idempotency key is used with different payload.
 */
export class IdempotencyConflictError extends AppError {
  constructor(public readonly idempotencyKey: string) {
    super(
      `Idempotency key ${idempotencyKey} was used with a different request payload`,
      "IDEMPOTENCY_CONFLICT",
      422
    );
  }
}

// ── Validation Errors ────────────────────────────────────────

export class ValidationError extends AppError {
  constructor(message: string, public readonly field?: string) {
    super(message, "VALIDATION_ERROR", 400);
  }
}
