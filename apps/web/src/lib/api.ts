const BASE_URL =
  (process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000") + "/api/v1";

async function fetchApi<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    ...options,
  });

  const json = await res.json();

  if (!res.ok || !json.success) {
    const err = new Error(json.error?.message ?? "API error");
    (err as Error & { code?: string })["code"] = json.error?.code;
    throw err;
  }

  return json.data as T;
}

// ── Types ────────────────────────────────────────────────────

export interface OrderProjection {
  orderId: string;
  customerId: string;
  amount: string;
  paymentMethod: string;
  paymentStatus: "pending" | "processing" | "confirmed" | "failed" | "refund_requested" | "refunded";
  feeAmount: string | null;
  payoutAmount: string | null;
  chargeId: string | null;
  settlementId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  lastEventType: string | null;
}

export interface LedgerEntry {
  id: string;
  orderId: string;
  account: string;
  debit: string | null;
  credit: string | null;
  timestamp: string;
  runningBalance: string;
}

export interface EventLogEntry {
  id: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  version: number;
  timestamp: string;
  idempotencyKey: string | null;
}

export interface SettlementRecord {
  id: string;
  settlementDate: string;
  ordersSettled: number;
  totalRevenue: string;
  totalFees: string;
  totalPayouts: string;
  createdAt: string;
}

export interface DashboardStats {
  totals: {
    totalOrders: number;
    confirmedOrders: number;
    pendingOrders: number;
    failedOrders: number;
    refundedOrders: number;
  };
  financial: {
    totalRevenue: string;
    totalFees: string;
    totalPayouts: string;
  };
  recentOrders: Array<{
    orderId: string;
    amount: string;
    paymentStatus: string;
    createdAt: string;
    lastEventType: string | null;
  }>;
  recentSettlements: SettlementRecord[];
}

// ── API Client ───────────────────────────────────────────────

export const api = {
  getOrder: (orderId: string) =>
    fetchApi<OrderProjection>(`/orders/${orderId}`),

  getOrderEvents: (orderId: string) =>
    fetchApi<EventLogEntry[]>(`/orders/${orderId}/events`),

  getOrderLedger: (orderId: string) =>
    fetchApi<LedgerEntry[]>(`/orders/${orderId}/ledger`),

  createOrder: (body: {
    orderId: string;
    customerId: string;
    amount: string;
    paymentMethod: string;
  }) =>
    fetchApi<OrderProjection>("/orders", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  payOrder: (orderId: string, idempotencyKey: string) =>
    fetchApi<OrderProjection & { chargeId: string }>(`/orders/${orderId}/pay`, {
      method: "POST",
      headers: { "idempotency-key": idempotencyKey },
    }),

  refundOrder: (orderId: string, body: { reason: string; requestedBy: string }) =>
    fetchApi<OrderProjection>(`/orders/${orderId}/refund`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  runSettlement: (settlementDate?: string) =>
    fetchApi<{
      settlementId: string;
      settled: number;
      skipped: number;
      totalRevenue: string;
      totalFees: string;
      totalPayouts: string;
    }>("/settle", {
      method: "POST",
      body: JSON.stringify({ settlementDate }),
    }),

  getSettlements: () =>
    fetchApi<SettlementRecord[]>("/settlements"),

  getDashboardStats: () =>
    fetchApi<DashboardStats>("/dashboard/stats"),

  verifyLedger: (orderId: string) =>
    fetchApi<{ orderId: string; balanced: boolean; net: string; message: string }>(
      `/verify-ledger/${orderId}`
    ),
};
