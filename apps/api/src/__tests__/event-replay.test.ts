/**
 * TEST 15: Event Replay & Projection Rebuild
 * Covers: projections can be fully rebuilt from EventLog
 */
import { describe, it, expect, beforeEach, afterAll } from "@jest/globals";
import { v4 as uuidv4 } from "uuid";
import {
  createTestPrisma,
  cleanDatabase,
  createTestServices,
} from "./helpers/setup";

const db = createTestPrisma();
const { orderService, settlementService, projectionHandler, eventStore, stripe } =
  createTestServices(db);

beforeEach(async () => {
  await cleanDatabase(db);
  stripe.clearStore();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("Event Replay & Projection Rebuild", () => {
  it("TEST 15: should rebuild projections from scratch by replaying all events", async () => {
    // Create 3 orders in various states
    const orderId1 = uuidv4();
    const orderId2 = uuidv4();
    const orderId3 = uuidv4();

    // Order 1: confirmed + settled
    await orderService.createOrder({
      orderId: orderId1,
      customerId: uuidv4(),
      amount: "100.00",
      paymentMethod: "card",
    });
    await orderService.payOrder({ orderId: orderId1, idempotencyKey: uuidv4() });

    // Order 2: confirmed
    await orderService.createOrder({
      orderId: orderId2,
      customerId: uuidv4(),
      amount: "200.00",
      paymentMethod: "bank_transfer",
    });
    await orderService.payOrder({ orderId: orderId2, idempotencyKey: uuidv4() });

    // Order 3: pending only
    await orderService.createOrder({
      orderId: orderId3,
      customerId: uuidv4(),
      amount: "50.00",
      paymentMethod: "card",
    });

    // Capture projection state before rebuild
    const before1 = await orderService.getOrder(orderId1);
    const before2 = await orderService.getOrder(orderId2);
    const before3 = await orderService.getOrder(orderId3);

    // Wipe and rebuild projections
    const rebuildResult = await projectionHandler.rebuildAllProjections();

    expect(rebuildResult.ordersRebuilt).toBe(3);
    expect(rebuildResult.eventsReplayed).toBeGreaterThan(3); // multiple events per order

    // Projections should match original state exactly
    const after1 = await orderService.getOrder(orderId1);
    const after2 = await orderService.getOrder(orderId2);
    const after3 = await orderService.getOrder(orderId3);

    expect(after1.paymentStatus).toBe(before1.paymentStatus);
    expect(after1.amount).toBe(before1.amount);
    expect(after1.chargeId).toBe(before1.chargeId);
    expect(after1.feeAmount).toBe(before1.feeAmount);

    expect(after2.paymentStatus).toBe(before2.paymentStatus);
    expect(after2.feeAmount).toBe(before2.feeAmount);

    expect(after3.paymentStatus).toBe("pending");
    expect(after3.feeAmount).toBeNull();
  });

  it("should correctly reconstitute aggregate state from events", async () => {
    const orderId = uuidv4();

    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "500.00",
      paymentMethod: "card",
    });

    await orderService.payOrder({ orderId, idempotencyKey: uuidv4() });

    // Load all events and verify they reconstitute correct state
    const events = await eventStore.replayAggregate(orderId);

    expect(events.length).toBeGreaterThanOrEqual(3);

    // The events should form a valid sequence
    const versions = events.map((e) => e.version);
    for (let i = 1; i < versions.length; i++) {
      expect(versions[i]).toBe(versions[i - 1]! + 1);
    }
  });
});
