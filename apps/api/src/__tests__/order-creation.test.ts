/**
 * TEST 1-3: Order Creation Tests
 * Covers: OrderCreated event, ledger entries, projection, idempotency
 */
import { describe, it, expect, beforeEach, afterAll } from "@jest/globals";
import { v4 as uuidv4 } from "uuid";
import {
  createTestPrisma,
  cleanDatabase,
  createTestServices,
} from "./helpers/setup";

const db = createTestPrisma();
const { orderService, eventStore, ledger } = createTestServices(db);

beforeEach(async () => {
  await cleanDatabase(db);
});

afterAll(async () => {
  await db.$disconnect();
});

describe("Order Creation", () => {
  it("TEST 1: should create an order and emit OrderCreated event", async () => {
    const orderId = uuidv4();
    const customerId = uuidv4();

    await orderService.createOrder({
      orderId,
      customerId,
      amount: "100.00",
      paymentMethod: "card",
    });

    const events = await eventStore.loadEvents(orderId);

    expect(events).toHaveLength(1);
    expect(events[0]!.eventType).toBe("OrderCreated");
    expect(events[0]!.version).toBe(1);
    expect(events[0]!.aggregateId).toBe(orderId);
    expect(events[0]!.payload["amount"]).toBe("100.0000");
    expect(events[0]!.payload["customerId"]).toBe(customerId);
    expect(events[0]!.payload["paymentMethod"]).toBe("card");
  });

  it("TEST 2: should create double-entry ledger entries on order creation", async () => {
    const orderId = uuidv4();

    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "250.50",
      paymentMethod: "bank_transfer",
    });

    const entries = await ledger.getEntriesForOrder(orderId);

    // Should have exactly 2 entries: one debit, one credit
    expect(entries).toHaveLength(2);

    const debit = entries.find((e) => e.debit !== null);
    const credit = entries.find((e) => e.credit !== null);

    expect(debit).toBeDefined();
    expect(credit).toBeDefined();
    expect(debit!.account).toBe("order_balance");
    expect(debit!.debit).toBe("250.5000");
    expect(credit!.account).toBe("order_pending");
    expect(credit!.credit).toBe("250.5000");
  });

  it("TEST 3: should be idempotent — same orderId returns existing order", async () => {
    const orderId = uuidv4();

    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "100.00",
      paymentMethod: "card",
    });

    // Create again with same orderId
    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "999.00", // Different amount — should be ignored
      paymentMethod: "card",
    });

    // Should still have only 1 event (the original)
    const events = await eventStore.loadEvents(orderId);
    expect(events).toHaveLength(1);
    expect(events[0]!.payload["amount"]).toBe("100.0000");

    // Verify ledger is still balanced
    const balance = await ledger.verifyLedgerBalance(orderId);
    expect(balance.balanced).toBe(true);
    expect(balance.net).toBe("0.0000");
  });
});
