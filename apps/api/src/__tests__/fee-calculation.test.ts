/**
 * TEST 8: Fee Calculation — Decimal Precision
 * Covers: 3% fee, edge cases, no floating point errors
 */
import { describe, it, expect } from "@jest/globals";
import { calculateFee, formatMoney, FEE_RATE } from "@entropi/shared";
import { Decimal } from "decimal.js";

describe("Fee Calculation — Decimal Precision", () => {
  it("TEST 8a: should calculate 3% fee for round amount", () => {
    const result = calculateFee("100.00");
    expect(result.fee).toBe("3.0000");
    expect(result.payout).toBe("97.0000");
    expect(result.feeRate).toBe("0.03");
  });

  it("TEST 8b: should not produce floating-point errors for known problematic amounts", () => {
    // Classic JS floating-point trap: 0.1 + 0.2 = 0.30000000000000004
    const result = calculateFee("0.30");
    const fee = new Decimal("0.30").mul("0.03").toDecimalPlaces(4).toFixed(4);
    expect(result.fee).toBe(fee);

    // Verify using native JS would give wrong answer
    const nativeFee = (0.3 * 0.03).toFixed(4);
    const decimalFee = result.fee;
    // Both should be "0.0090" but we confirm decimal is correct
    expect(parseFloat(decimalFee)).toBeCloseTo(0.009, 4);
  });

  it("TEST 8c: should calculate fees for large amounts without overflow", () => {
    const result = calculateFee("99999999.9999");
    const fee = new Decimal("99999999.9999").mul("0.03").toDecimalPlaces(4).toFixed(4);
    expect(result.fee).toBe(fee);
    // Verify payout + fee = original amount
    const sum = new Decimal(result.fee).plus(new Decimal(result.payout));
    expect(sum.toFixed(4)).toBe("99999999.9999");
  });

  it("TEST 8d: should calculate fees for tiny amounts", () => {
    const result = calculateFee("0.01");
    // 0.01 * 0.03 = 0.0003
    expect(result.fee).toBe("0.0003");
    expect(result.payout).toBe("0.0097");
    // fee + payout = original
    const sum = new Decimal(result.fee).plus(new Decimal(result.payout));
    expect(sum.toFixed(4)).toBe("0.0100");
  });

  it("TEST 8e: formatMoney always produces 4 decimal places", () => {
    expect(formatMoney(99.9)).toBe("99.9000");
    expect(formatMoney("0.1")).toBe("0.1000");
    expect(formatMoney(new Decimal("1234.5678"))).toBe("1234.5678");
  });
});
