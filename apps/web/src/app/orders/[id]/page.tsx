"use client";

import { useParams } from "next/navigation";
import { useOrder, useOrderLedger, useOrderEvents, usePayOrder, useRefundOrder } from "@/lib/queries";
import { OrderStatusCard } from "@/components/OrderStatusCard";
import { LedgerAuditTrail } from "@/components/LedgerAuditTrail";
import { ArrowLeft, RefreshCw, Activity } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { v4 as uuidv4 } from "uuid";

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;

  const { data: order, isLoading: orderLoading, error } = useOrder(orderId);
  const { data: ledgerEntries, isLoading: ledgerLoading } = useOrderLedger(orderId);
  const { data: events, isLoading: eventsLoading } = useOrderEvents(orderId);
  const payOrder = usePayOrder();
  const refundOrder = useRefundOrder();

  const [refundReason, setRefundReason] = useState("");
  const [showRefundModal, setShowRefundModal] = useState(false);

  if (error) {
    return (
      <div className="p-8 flex flex-col items-center justify-center min-h-64 gap-4">
        <p className="text-danger-400 text-sm">Order not found</p>
        <Link href="/dashboard" className="btn-ghost">
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="p-8 space-y-6 max-w-7xl">
      {/* Breadcrumb */}
      <div className="flex items-center gap-3">
        <Link href="/dashboard" className="btn-ghost text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          Dashboard
        </Link>
        <span className="text-white/20">/</span>
        <span className="text-xs text-white/40 font-mono truncate max-w-[300px]">
          {orderId}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Left: Order status card */}
        <div className="col-span-1">
          {orderLoading ? (
            <div className="glass rounded-2xl p-6 space-y-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-4 rounded shimmer" />
              ))}
            </div>
          ) : order ? (
            <OrderStatusCard
              order={order}
              onPay={() =>
                payOrder.mutate({ orderId, idempotencyKey: uuidv4() })
              }
              onRefund={() => setShowRefundModal(true)}
              isPayLoading={payOrder.isPending}
              isRefundLoading={refundOrder.isPending}
            />
          ) : null}

          {/* Refund modal */}
          {showRefundModal && (
            <div className="mt-4 glass rounded-xl p-4 border border-danger-500/20 animate-slide-up">
              <p className="text-sm font-medium text-danger-400 mb-3">
                Confirm Refund
              </p>
              <textarea
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Reason for refund..."
                rows={3}
                className="w-full bg-white/5 border border-white/10 rounded-lg p-3 text-sm
                           text-white placeholder:text-white/30 resize-none outline-none
                           focus:border-brand-500/50 transition-colors"
              />
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => {
                    if (refundReason.trim()) {
                      refundOrder.mutate({
                        orderId,
                        reason: refundReason,
                        requestedBy: "dashboard-user",
                      });
                      setShowRefundModal(false);
                    }
                  }}
                  disabled={!refundReason.trim() || refundOrder.isPending}
                  className="btn-primary flex-1 justify-center text-xs bg-danger-500/80 hover:bg-danger-500"
                >
                  {refundOrder.isPending ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : null}
                  Confirm Refund
                </button>
                <button
                  onClick={() => setShowRefundModal(false)}
                  className="btn-ghost border border-white/10"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Ledger audit trail + events */}
        <div className="col-span-2 space-y-6">
          {/* Ledger */}
          <LedgerAuditTrail
            entries={ledgerEntries ?? []}
            isLoading={ledgerLoading}
          />

          {/* Event log */}
          <div className="glass rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/8 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center border border-white/10">
                <Activity className="w-4 h-4 text-white/50" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Event Log</h2>
                <p className="text-xs text-white/40">
                  Immutable event history • {events?.length ?? 0} events
                </p>
              </div>
            </div>

            <div className="divide-y divide-white/5">
              {eventsLoading
                ? Array.from({ length: 3 }, (_, i) => (
                    <div key={i} className="p-4 space-y-2">
                      <div className="h-3 rounded shimmer w-1/3" />
                      <div className="h-3 rounded shimmer w-2/3" />
                    </div>
                  ))
                : (events ?? []).map((event, idx) => (
                    <div
                      key={event.id}
                      className="p-4 hover:bg-white/3 transition-colors animate-fade-in"
                      style={{ animationDelay: `${idx * 50}ms` }}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="badge-brand text-[10px]">
                              v{event.version}
                            </span>
                            <span className="font-mono text-xs text-brand-300 font-medium">
                              {event.eventType}
                            </span>
                          </div>
                          <p className="text-[10px] text-white/30 font-mono">
                            {event.id}
                          </p>
                        </div>
                        <span className="text-[10px] text-white/30 whitespace-nowrap">
                          {new Date(event.timestamp).toLocaleString()}
                        </span>
                      </div>
                      {/* Payload preview */}
                      <pre className="mt-2 text-[10px] text-white/40 font-mono bg-black/20 rounded-lg p-2 overflow-x-auto">
                        {JSON.stringify(event.payload, null, 2)}
                      </pre>
                    </div>
                  ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
