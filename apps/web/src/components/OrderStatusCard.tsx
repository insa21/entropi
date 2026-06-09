"use client";

import type { OrderProjection } from "@/lib/api";
import {
  CheckCircle2,
  Clock,
  XCircle,
  RefreshCw,
  AlertCircle,
  CreditCard,
  Banknote,
  Coins,
  TrendingUp,
  Zap,
} from "lucide-react";
import clsx from "clsx";

interface OrderStatusCardProps {
  order: OrderProjection;
  onPay?: () => void;
  onRefund?: () => void;
  isPayLoading?: boolean;
  isRefundLoading?: boolean;
}

const STATUS_CONFIG = {
  pending: {
    label: "Pending",
    icon: Clock,
    className: "badge-warning",
    dot: "bg-warning-400",
  },
  processing: {
    label: "Processing",
    icon: RefreshCw,
    className: "badge-brand",
    dot: "bg-brand-400",
  },
  confirmed: {
    label: "Confirmed",
    icon: CheckCircle2,
    className: "badge-success",
    dot: "bg-success-400",
  },
  failed: {
    label: "Failed",
    icon: XCircle,
    className: "badge-danger",
    dot: "bg-danger-400",
  },
  refund_requested: {
    label: "Refund Requested",
    icon: AlertCircle,
    className: "badge-warning",
    dot: "bg-warning-400",
  },
  refunded: {
    label: "Refunded",
    icon: RefreshCw,
    className: "badge-neutral",
    dot: "bg-white/40",
  },
};

const PAYMENT_METHOD_ICON = {
  card: CreditCard,
  bank_transfer: Banknote,
  crypto: Coins,
};

function displayMoney(val: string | null) {
  if (!val) return "—";
  return "$" + parseFloat(val).toFixed(2);
}

export function OrderStatusCard({
  order,
  onPay,
  onRefund,
  isPayLoading,
  isRefundLoading,
}: OrderStatusCardProps) {
  const status = STATUS_CONFIG[order.paymentStatus];
  const StatusIcon = status.icon;
  const PayMethodIcon =
    PAYMENT_METHOD_ICON[order.paymentMethod as keyof typeof PAYMENT_METHOD_ICON] ??
    CreditCard;

  return (
    <div className="glass rounded-2xl overflow-hidden animate-slide-up">
      {/* Header strip */}
      <div className="px-6 py-4 border-b border-white/8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-brand flex items-center justify-center shadow-glow-sm">
            <Zap className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-xs text-white/40 font-medium">Order ID</p>
            <p className="font-mono text-xs text-white/70 truncate max-w-[200px]">
              {order.orderId}
            </p>
          </div>
        </div>
        <span className={status.className}>
          <span className={clsx("w-1.5 h-1.5 rounded-full", status.dot)} />
          {status.label}
        </span>
      </div>

      {/* Stats grid */}
      <div className="p-6 grid grid-cols-2 gap-4">
        {/* Amount */}
        <div className="col-span-2 p-4 rounded-xl bg-white/3 border border-white/6">
          <p className="text-xs text-white/40 mb-1">Order Amount</p>
          <p className="text-3xl font-bold gradient-text money">
            {displayMoney(order.amount)}
          </p>
        </div>

        {/* Fee */}
        <div className="p-4 rounded-xl bg-white/3 border border-white/6">
          <p className="text-xs text-white/40 mb-1">Platform Fee (3%)</p>
          <p className="text-lg font-semibold text-warning-400 money">
            {displayMoney(order.feeAmount)}
          </p>
        </div>

        {/* Payout */}
        <div className="p-4 rounded-xl bg-white/3 border border-white/6">
          <p className="text-xs text-white/40 mb-1">Net Payout</p>
          <p className="text-lg font-semibold text-success-400 money">
            {displayMoney(order.payoutAmount)}
          </p>
        </div>
      </div>

      {/* Details */}
      <div className="px-6 pb-4 space-y-2.5">
        <DetailRow
          label="Customer"
          value={
            <span className="font-mono text-xs truncate max-w-[200px]">
              {order.customerId}
            </span>
          }
        />
        <DetailRow
          label="Payment Method"
          value={
            <span className="flex items-center gap-1.5">
              <PayMethodIcon className="w-3.5 h-3.5 text-white/50" />
              <span className="capitalize">
                {order.paymentMethod.replace("_", " ")}
              </span>
            </span>
          }
        />
        {order.chargeId && (
          <DetailRow
            label="Charge ID"
            value={
              <span className="font-mono text-xs text-white/50 truncate max-w-[160px]">
                {order.chargeId}
              </span>
            }
          />
        )}
        {order.settlementId && (
          <DetailRow
            label="Settlement"
            value={
              <span className="badge-success text-xs">Settled</span>
            }
          />
        )}
        <DetailRow
          label="Last Event"
          value={
            <span className="text-brand-300 text-xs font-mono">
              {order.lastEventType ?? "—"}
            </span>
          }
        />
        <DetailRow
          label="Updated"
          value={new Date(order.updatedAt).toLocaleString()}
        />
        <DetailRow label="Version" value={`v${order.version}`} />
      </div>

      {/* Actions */}
      {(onPay || onRefund) && (
        <div className="px-6 pb-6 flex gap-3">
          {onPay && order.paymentStatus === "pending" && (
            <button
              onClick={onPay}
              disabled={isPayLoading}
              className="btn-primary flex-1 justify-center"
            >
              {isPayLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <TrendingUp className="w-4 h-4" />
              )}
              {isPayLoading ? "Processing..." : "Process Payment"}
            </button>
          )}
          {onRefund && order.paymentStatus === "confirmed" && (
            <button
              onClick={onRefund}
              disabled={isRefundLoading}
              className="btn-ghost flex-1 justify-center border border-white/10"
            >
              {isRefundLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              Refund
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs text-white/40 shrink-0">{label}</span>
      <span className="text-xs text-white/80 text-right">{value}</span>
    </div>
  );
}
