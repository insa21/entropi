import { v4 as uuidv4 } from "uuid";
import { CardDeclinedError, StripeError, StripeTimeoutError } from "@entropi/shared";

// =============================================================
// Stripe Mock
//
// Architecture Decision: A mock Stripe client is used so tests
// and local dev don't need real API keys. In production, swap
// this for the real `stripe` npm package with the same interface.
//
// Idempotency: The mock stores charges by idempotency key so that
// retrying the same payment request returns the same chargeId.
// This mirrors real Stripe behavior.
//
// Error simulation: The mock can simulate CardDeclined, Timeout,
// and generic Stripe errors based on special amount values or
// the STRIPE_FAIL_NEXT env flag (useful in tests).
// =============================================================

export interface ChargeResult {
  chargeId: string;
  status: "success";
  amount: string;
  currency: "usd";
  createdAt: string;
}

export interface StripeMockConfig {
  /** Simulate random network failures at this rate (0–1) */
  failureRate?: number;
  /** Always fail the next call */
  failNextCall?: boolean;
  /** Delay in ms to simulate latency */
  latencyMs?: number;
}

// In-memory idempotency store (in prod, Stripe handles this server-side)
const chargeStore = new Map<string, ChargeResult>();

export class StripeMock {
  private config: StripeMockConfig;
  private _failNextCall = false;

  constructor(config: StripeMockConfig = {}) {
    this.config = config;
  }

  /**
   * Simulate Stripe charge.
   *
   * @param amount - Amount to charge (as decimal string, e.g. "99.9000")
   * @param idempotencyKey - Unique key; same key always returns same result
   * @throws CardDeclinedError for decline triggers
   * @throws StripeTimeoutError for timeout triggers
   * @throws StripeError for other failures
   */
  async processPayment(
    amount: string,
    idempotencyKey: string
  ): Promise<ChargeResult> {
    // Simulate latency
    if (this.config.latencyMs) {
      await sleep(this.config.latencyMs);
    }

    // Idempotency: return existing result for same key
    const existing = chargeStore.get(idempotencyKey);
    if (existing) {
      return existing;
    }

    // Simulate failures for special amount values (useful in tests)
    if (amount === "0.0001") {
      throw new CardDeclinedError("insufficient_funds");
    }
    if (amount === "0.0002") {
      throw new StripeTimeoutError();
    }
    if (amount === "0.0003") {
      throw new StripeError("Your card has expired", "expired_card");
    }

    // Configurable failure injection
    if (this._failNextCall || this.config.failNextCall) {
      this._failNextCall = false;
      throw new CardDeclinedError("do_not_honor");
    }

    if (
      this.config.failureRate &&
      Math.random() < this.config.failureRate
    ) {
      throw new CardDeclinedError("generic_decline");
    }

    // Success path
    const result: ChargeResult = {
      chargeId: `ch_mock_${uuidv4().replace(/-/g, "").slice(0, 24)}`,
      status: "success",
      amount,
      currency: "usd",
      createdAt: new Date().toISOString(),
    };

    chargeStore.set(idempotencyKey, result);
    return result;
  }

  /**
   * Simulate a refund.
   */
  async processRefund(chargeId: string): Promise<{ refundId: string; status: "succeeded" }> {
    if (!chargeId.startsWith("ch_mock_")) {
      throw new StripeError(`No such charge: ${chargeId}`, "resource_missing");
    }

    return {
      refundId: `re_mock_${uuidv4().replace(/-/g, "").slice(0, 24)}`,
      status: "succeeded",
    };
  }

  /**
   * Force the next processPayment call to fail with CardDeclined.
   * Useful in tests.
   */
  failNext(): void {
    this._failNextCall = true;
  }

  /**
   * Clear the idempotency store (use only in tests).
   */
  clearStore(): void {
    chargeStore.clear();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Singleton mock instance
export const stripeMock = new StripeMock();

// ── Real Stripe interface (for future production use) ─────────
// export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
//   apiVersion: "2024-04-10",
// });
