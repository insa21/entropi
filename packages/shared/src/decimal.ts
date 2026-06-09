import { Decimal } from "decimal.js";

// =============================================================
// Decimal.js Utilities — All money arithmetic MUST use these
// Never use native JS arithmetic on financial values
// =============================================================

// Configure Decimal.js for financial precision
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -9,
  toExpPos: 21,
});

/**
 * The fee rate: 3%
 */
export const FEE_RATE = new Decimal("0.03");

/**
 * Parse a money string or number into a Decimal.
 * Throws if value is not a valid finite number.
 */
export function toDecimal(value: string | number): Decimal {
  const d = new Decimal(value);
  if (!d.isFinite()) {
    throw new Error(`Invalid monetary value: ${value}`);
  }
  return d;
}

/**
 * Format a Decimal to a 4-decimal-place string for storage.
 * Example: 99.9 → "99.9000"
 */
export function formatMoney(value: Decimal | string | number): string {
  return new Decimal(value).toFixed(4);
}

/**
 * Format a Decimal to a 2-decimal-place string for display.
 * Example: 99.9000 → "99.90"
 */
export function displayMoney(value: Decimal | string | number): string {
  return new Decimal(value).toFixed(2);
}

/**
 * Calculate the fee for an order.
 * fee = amount × FEE_RATE, rounded to 4 decimal places.
 */
export function calculateFee(amount: string | number): {
  fee: string;
  payout: string;
  feeRate: string;
} {
  const amt = toDecimal(amount);
  const fee = amt.mul(FEE_RATE).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const payout = amt.minus(fee).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    fee: formatMoney(fee),
    payout: formatMoney(payout),
    feeRate: FEE_RATE.toString(),
  };
}

/**
 * Add two money values safely.
 */
export function addMoney(a: string, b: string): string {
  return formatMoney(new Decimal(a).plus(new Decimal(b)));
}

/**
 * Subtract two money values safely.
 */
export function subtractMoney(a: string, b: string): string {
  return formatMoney(new Decimal(a).minus(new Decimal(b)));
}

/**
 * Check if two money values are equal.
 */
export function moneyEquals(a: string, b: string): boolean {
  return new Decimal(a).equals(new Decimal(b));
}

/**
 * Sum an array of money strings.
 */
export function sumMoney(values: string[]): string {
  return formatMoney(
    values.reduce((acc, v) => acc.plus(new Decimal(v)), new Decimal(0))
  );
}

/**
 * Validate that a money string is positive.
 */
export function isPositiveMoney(value: string): boolean {
  try {
    return new Decimal(value).isPositive() && !new Decimal(value).isZero();
  } catch {
    return false;
  }
}

/**
 * Zero money value.
 */
export const ZERO = formatMoney(0);
