"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Search, FileText, ArrowRight } from "lucide-react";
import Link from "next/link";

export default function OrdersPage() {
  const [searchId, setSearchId] = useState("");
  const [queryId, setQueryId] = useState("");

  const { data: order, isLoading, error } = useQuery({
    queryKey: ["order", queryId],
    queryFn: () => api.getOrder(queryId),
    enabled: Boolean(queryId),
    retry: false,
  });

  const STATUS_COLOR: Record<string, string> = {
    confirmed: "badge-success",
    pending: "badge-warning",
    failed: "badge-danger",
    refunded: "badge-neutral",
    processing: "badge-brand",
    refund_requested: "badge-warning",
  };

  return (
    <div className="p-8 max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Order Lookup</h1>
        <p className="text-sm mt-1" style={{ color: "rgba(255,255,255,0.4)" }}>
          Search orders by ID to view status, ledger, and event history
        </p>
      </div>

      {/* Search box */}
      <div className="glass rounded-2xl p-6">
        <label className="block text-sm font-medium mb-3" style={{ color: "rgba(255,255,255,0.6)" }}>
          Order ID
        </label>
        <div className="flex gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "rgba(255,255,255,0.3)" }} />
            <input
              type="text"
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && setQueryId(searchId)}
              placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm font-mono outline-none transition-colors"
              style={{
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: "white",
              }}
            />
          </div>
          <button
            onClick={() => setQueryId(searchId)}
            className="btn-primary"
          >
            <Search className="w-4 h-4" />
            Search
          </button>
        </div>
      </div>

      {/* Result */}
      {isLoading && (
        <div className="glass rounded-2xl p-6 space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-4 rounded shimmer" style={{ width: `${60 + i * 10}%` }} />
          ))}
        </div>
      )}

      {error && (
        <div className="glass rounded-2xl p-6 border" style={{ borderColor: "rgba(239,68,68,0.3)" }}>
          <p className="text-sm" style={{ color: "hsl(0,84%,65%)" }}>
            Order not found. Make sure the ID is correct.
          </p>
        </div>
      )}

      {order && (
        <div className="glass rounded-2xl p-6 space-y-4 animate-slide-up">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center"
                   style={{ background: "linear-gradient(135deg, hsl(220,70%,50%), hsl(250,70%,55%))" }}>
                <FileText className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="font-mono text-xs" style={{ color: "rgba(255,255,255,0.5)" }}>{order.orderId}</p>
                <p className="text-sm font-medium">{order.customerId}</p>
              </div>
            </div>
            <span className={STATUS_COLOR[order.paymentStatus] ?? "badge-neutral"}>
              {order.paymentStatus}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="rounded-xl p-4" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
              <p className="text-xs mb-1" style={{ color: "rgba(255,255,255,0.4)" }}>Amount</p>
              <p className="text-xl font-bold money gradient-text">${parseFloat(order.amount).toFixed(2)}</p>
            </div>
            <div className="rounded-xl p-4" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
              <p className="text-xs mb-1" style={{ color: "rgba(255,255,255,0.4)" }}>Fee (3%)</p>
              <p className="text-xl font-bold money" style={{ color: "hsl(38,92%,60%)" }}>
                {order.feeAmount ? `$${parseFloat(order.feeAmount).toFixed(2)}` : "—"}
              </p>
            </div>
            <div className="rounded-xl p-4" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
              <p className="text-xs mb-1" style={{ color: "rgba(255,255,255,0.4)" }}>Payout</p>
              <p className="text-xl font-bold money" style={{ color: "hsl(142,71%,55%)" }}>
                {order.payoutAmount ? `$${parseFloat(order.payoutAmount).toFixed(2)}` : "—"}
              </p>
            </div>
          </div>

          <Link
            href={`/orders/${order.orderId}`}
            className="btn-primary w-full justify-center"
          >
            View Full Detail
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}
    </div>
  );
}
