/**
 * TEST 9: Refund Tests
 * Covers: valid refund, invalid state transitions, ledger reversal
 */
import { describe, it, expect, beforeEach, afterAll } from "@jest/globals";
import { v4 as uuidv4 } from "uuid";
import { InvalidStateTransitionError } from "@entropi/shared";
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

describe("Refund Flow", () => {
  it("TEST 9a: should successfully refund a confirmed order", async () => {
    const orderId = uuidv4();
    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "100.00",
      paymentMethod: "card",
    });

    await orderService.payOrder({ orderId, idempotencyKey: uuidv4() });

    await orderService.refundOrder({
      orderId,
      reason: "Customer requested refund",
      requestedBy: "support@entropi.dev",
    });

    const order = await orderService.getOrder(orderId);
    expect(order.paymentStatus).toBe("refunded");

    const events = await eventStore.loadEvents(orderId);
    const eventTypes = events.map((e) => e.eventType);
    expect(eventTypes).toContain("RefundRequested");
    expect(eventTypes).toContain("RefundProcessed");
  });

  it("TEST 9b: should prevent refunding a pending order (invalid state transition)", async () => {
    const orderId = uuidv4();
    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "100.00",
      paymentMethod: "card",
    });

    // Order is still 'pending' — cannot refund
    await expect(
      orderService.refundOrder({
        orderId,
        reason: "Test",
        requestedBy: "test",
      })
    ).rejects.toThrow(InvalidStateTransitionError);
  });

  it("TEST 9c: should prevent refunding an already-refunded order", async () => {
    const orderId = uuidv4();
    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "100.00",
      paymentMethod: "card",
    });

    await orderService.payOrder({ orderId, idempotencyKey: uuidv4() });
    await orderService.refundOrder({
      orderId,
      reason: "First refund",
      requestedBy: "support",
    });

    // Try to refund again — should fail (order is now 'refunded')
    await expect(
      orderService.refundOrder({
        orderId,
        reason: "Second refund attempt",
        requestedBy: "support",
      })
    ).rejects.toThrow(InvalidStateTransitionError);
  });

  it("TEST 9d: ledger should remain balanced after refund", async () => {
    const orderId = uuidv4();
    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "75.00",
      paymentMethod: "card",
    });

    await orderService.payOrder({ orderId, idempotencyKey: uuidv4() });
    await orderService.refundOrder({
      orderId,
      reason: "Test refund",
      requestedBy: "support",
    });

    const balance = await ledger.verifyLedgerBalance(orderId);
    expect(balance.balanced).toBe(true);
    expect(balance.net).toBe("0.0000");
  });
});
