/**
 * Ledger Balance Tests
 * Covers: balance verification, LedgerImbalanceError detection
 */
import { describe, it, expect, beforeEach, afterAll } from "@jest/globals";
import { v4 as uuidv4 } from "uuid";
import { LedgerImbalanceError } from "@entropi/shared";
import {
  createTestPrisma,
  cleanDatabase,
  createTestServices,
} from "./helpers/setup";
import { Prisma } from "@prisma/client";

const db = createTestPrisma();
const { orderService, ledger, stripe } = createTestServices(db);

beforeEach(async () => {
  await cleanDatabase(db);
  stripe.clearStore();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("Ledger Balance Verification", () => {
  it("should have balanced ledger after order creation", async () => {
    const orderId = uuidv4();
    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "123.4500",
      paymentMethod: "card",
    });

    const result = await ledger.verifyLedgerBalance(orderId);
    expect(result.balanced).toBe(true);
    expect(result.net).toBe("0.0000");
  });

  it("should have balanced ledger after full payment + fee cycle", async () => {
    const orderId = uuidv4();
    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "333.33",
      paymentMethod: "card",
    });
    await orderService.payOrder({ orderId, idempotencyKey: uuidv4() });

    const result = await ledger.verifyLedgerBalance(orderId);
    expect(result.balanced).toBe(true);
    expect(result.net).toBe("0.0000");
  });

  it("should detect a manually introduced imbalance (LedgerImbalanceError)", async () => {
    const orderId = uuidv4();
    await orderService.createOrder({
      orderId,
      customerId: uuidv4(),
      amount: "100.00",
      paymentMethod: "card",
    });

    // Manually insert an unbalanced entry (simulating a bug)
    await db.ledgerEntry.create({
      data: {
        orderId,
        account: "payment_received",
        debit: new Prisma.Decimal("50.0000"),
        credit: null,
      },
    });

    // verifyLedgerBalance should throw
    await expect(ledger.verifyLedgerBalance(orderId)).rejects.toThrow(
      LedgerImbalanceError
    );
  });

  it("should return net=0.0000 for an order with no ledger entries", async () => {
    const result = await ledger.verifyLedgerBalance("nonexistent-order-id");
    expect(result.balanced).toBe(true);
    expect(result.net).toBe("0.0000");
  });
});
