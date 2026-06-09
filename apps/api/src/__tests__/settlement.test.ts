/**
 * TEST 10-11: Settlement Tests
 * Covers: settlement processing, idempotency, ledger
 */
import { describe, it, expect, beforeEach, afterAll } from "@jest/globals";
import { v4 as uuidv4 } from "uuid";
import {
  createTestPrisma,
  cleanDatabase,
  createTestServices,
} from "./helpers/setup";

const db = createTestPrisma();
const { orderService, settlementService, ledger, stripe } =
  createTestServices(db);

beforeEach(async () => {
  await cleanDatabase(db);
  stripe.clearStore();
});

afterAll(async () => {
  await db.$disconnect();
});

async function createAndPayOrder(amount: string) {
  const orderId = uuidv4();
  await orderService.createOrder({
    orderId,
    customerId: uuidv4(),
    amount,
    paymentMethod: "card",
  });
  await orderService.payOrder({ orderId, idempotencyKey: uuidv4() });
  return orderId;
}

describe("Settlement", () => {
  it("TEST 10: should settle confirmed orders and create correct ledger entries", async () => {
    const orderId1 = await createAndPayOrder("100.00");
    const orderId2 = await createAndPayOrder("200.00");

    const result = await settlementService.runSettlement("2026-01-15");

    expect(result.settled).toBe(2);
    expect(result.skipped).toBe(0);

    // Total revenue = 100 + 200 = 300
    expect(result.totalRevenue).toBe("300.0000");
    // Total fees = 3 + 6 = 9
    expect(result.totalFees).toBe("9.0000");
    // Total payouts = 97 + 194 = 291
    expect(result.totalPayouts).toBe("291.0000");

    // Verify both orders are settled
    const o1 = await orderService.getOrder(orderId1);
    const o2 = await orderService.getOrder(orderId2);
    expect(o1.settlementId).toBeTruthy();
    expect(o2.settlementId).toBeTruthy();

    // Ledger balanced for both
    const b1 = await ledger.verifyLedgerBalance(orderId1);
    const b2 = await ledger.verifyLedgerBalance(orderId2);
    expect(b1.balanced).toBe(true);
    expect(b2.balanced).toBe(true);
  });

  it("TEST 11: settlement is idempotent — running twice returns same result", async () => {
    await createAndPayOrder("100.00");

    const result1 = await settlementService.runSettlement("2026-01-16");
    const result2 = await settlementService.runSettlement("2026-01-16");

    // Same settlement ID
    expect(result1.settlementId).toBe(result2.settlementId);
    expect(result1.settled).toBe(result2.settled);
    expect(result1.totalRevenue).toBe(result2.totalRevenue);

    // Only one settlement record in DB
    const records = await db.settlementRecord.count({
      where: {
        settlementDate: new Date("2026-01-16"),
      },
    });
    expect(records).toBe(1);
  });
});
