import { z } from "zod";

// =============================================================
// Zod Schemas — used for both API validation and type inference
// =============================================================

// ── Money string validator ───────────────────────────────────
// All monetary values are transmitted as decimal strings

const moneyString = z
  .string()
  .regex(/^\d+(\.\d{1,4})?$/, "Must be a positive decimal string (e.g. '99.9900')")
  .refine((v) => parseFloat(v) > 0, "Must be a positive amount");

const uuidString = z.string().uuid("Must be a valid UUID");

// ── Request Schemas ──────────────────────────────────────────

export const CreateOrderSchema = z.object({
  orderId: uuidString,
  customerId: uuidString,
  amount: moneyString,
  paymentMethod: z.enum(["card", "bank_transfer", "crypto"]),
});

export const PayOrderSchema = z.object({
  idempotencyKey: z.string().min(1).max(255),
});

export const RefundOrderSchema = z.object({
  reason: z.string().min(1).max(500),
  requestedBy: z.string().min(1).max(255),
});

export const SettleSchema = z.object({
  settlementDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD")
    .optional(),
});

// ── Response Schemas ─────────────────────────────────────────

export const OrderProjectionSchema = z.object({
  orderId: z.string(),
  customerId: z.string(),
  amount: z.string(),
  paymentStatus: z.enum([
    "pending",
    "processing",
    "confirmed",
    "failed",
    "refund_requested",
    "refunded",
  ]),
  feeAmount: z.string().nullable(),
  payoutAmount: z.string().nullable(),
  chargeId: z.string().nullable(),
  settlementId: z.string().nullable(),
  paymentMethod: z.string(),
  version: z.number(),
  updatedAt: z.string(),
  createdAt: z.string(),
  lastEventType: z.string().nullable(),
});

export const LedgerEntrySchema = z.object({
  id: z.string(),
  orderId: z.string(),
  account: z.string(),
  debit: z.string().nullable(),
  credit: z.string().nullable(),
  timestamp: z.string(),
});

export const EventLogEntrySchema = z.object({
  id: z.string(),
  aggregateId: z.string(),
  eventType: z.string(),
  payload: z.record(z.unknown()),
  version: z.number(),
  timestamp: z.string(),
  idempotencyKey: z.string().nullable(),
});

export const SettlementResultSchema = z.object({
  settled: z.number(),
  skipped: z.number(),
  totalRevenue: z.string(),
  totalFees: z.string(),
  totalPayouts: z.string(),
});

// ── Inferred Types ───────────────────────────────────────────

export type CreateOrderInput = z.infer<typeof CreateOrderSchema>;
export type PayOrderInput = z.infer<typeof PayOrderSchema>;
export type RefundOrderInput = z.infer<typeof RefundOrderSchema>;
export type SettleInput = z.infer<typeof SettleSchema>;
export type OrderProjection = z.infer<typeof OrderProjectionSchema>;
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;
export type EventLogEntry = z.infer<typeof EventLogEntrySchema>;
export type SettlementResult = z.infer<typeof SettlementResultSchema>;

// ── API Response wrapper ─────────────────────────────────────

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    field?: string;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;
