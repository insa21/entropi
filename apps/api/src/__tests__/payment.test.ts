/**
 * TEST 4-7: Payment Tests
 * Covers: payment success, failure, idempotency, duplicate prevention
 */
import { describe, it, expect, beforeEach, afterAll } from "@jest/globals";
import { v4 as uuidv4 } from "uuid";
import { CardDeclinedError, DuplicatePaymentError } from "@entropi/shared";
import {
  createTestPrisma,
  cleanDatabase,
  createTestServices,
} from "./helpers/setup";

const db = createTestPrisma();
const { orderService, eventStore, ledger, stripe } = createTestServices(db);

beforeEach(async () => {
  await cleanDatabase(db);
  stripe.clearStore();
});

afterAll(async () => {
  await db.$disconnect();
});

async function createOrder(amount = "100.00") {
  const orderId = uuidv4();
  await orderService.createOrder({
    orderId,
    customerId: uuidv4(),
    amount,
    paymentMethod: "card",
  });
  return orderId;
}

describe("Payment Processing", () => {
  it("TEST 4: should process payment and emit PaymentConfirmed + FeeCalculated events", async () => {
    const orderId = await createOrder("200.00");

    const { chargeId } = await orderService.payOrder({
      orderId,
      idempotencyKey: uuidv4(),
    });

    const events = await eventStore.loadEvents(orderId);
    const eventTypes = events.map((e) => e.eventType);

    expect(eventTypes).toContain("PaymentProcessing");
    expect(eventTypes).toContain("PaymentConfirmed");
    expect(eventTypes).toContain("FeeCalculated");
    expect(chargeId).toMatch(/^ch_mock_/);

    const order = await orderService.getOrder(orderId);
    expect(order.paymentStatus).toBe("confirmed");
    expect(order.chargeId).toBe(chargeId);
  });

  it("TEST 5: should calculate 3% fee correctly using Decimal precision", async () => {
    const orderId = await createOrder("100.00");

    await orderService.payOrder({
      orderId,
      idempotencyKey: uuidv4(),
    });

    const order = await orderService.getOrder(orderId);

    // Fee = 100.00 * 3% = 3.0000
    expect(order.feeAmount).toBe("3.0000");
    // Payout = 100.00 - 3.00 = 97.0000
    expect(order.payoutAmount).toBe("97.0000");
  });

  it("TEST 6: should handle payment failure (CardDeclined) and emit PaymentFailed event", async () => {
    const orderId = await createOrder("100.00");

    // Trigger card decline via special amount
    const declineOrderId = uuidv4();
    await orderService.createOrder({
      orderId: declineOrderId,
      customerId: uuidv4(),
      amount: "0.0001", // Magic amount that triggers decline in StripeMock
      paymentMethod: "card",
    });

    await expect(
      orderService.payOrder({
        orderId: declineOrderId,
        idempotencyKey: uuidv4(),
      })
    ).rejects.toThrow(CardDeclinedError);

    const events = await eventStore.loadEvents(declineOrderId);
    const eventTypes = events.map((e) => e.eventType);
    expect(eventTypes).toContain("PaymentFailed");

    const order = await orderService.getOrder(declineOrderId);
    expect(order.paymentStatus).toBe("failed");
  });

  it("TEST 7: payment is idempotent — same idempotency key returns same result", async () => {
    const orderId = await createOrder("150.00");
    const idempotencyKey = uuidv4();

    const result1 = await orderService.payOrder({ orderId, idempotencyKey });
    const result2 = await orderService.payOrder({ orderId, idempotencyKey });

    // Both calls return the same chargeId
    expect(result1.chargeId).toBe(result2.chargeId);
    expect(result1.event.id).toBe(result2.event.id);

    // Only one PaymentConfirmed event in the log
    const events = await eventStore.loadEvents(orderId);
    const confirmed = events.filter((e) => e.eventType === "PaymentConfirmed");
    expect(confirmed).toHaveLength(1);

    // Ledger is balanced
    const balance = await ledger.verifyLedgerBalance(orderId);
    expect(balance.balanced).toBe(true);
  });
});
