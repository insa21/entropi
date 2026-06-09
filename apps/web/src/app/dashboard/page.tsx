"use client";

import { useDashboard, useSettlements, useRunSettlement } from "@/lib/queries";
import { SettlementTrend } from "@/components/charts/SettlementTrend";
import { PaymentSuccessRate } from "@/components/charts/PaymentSuccessRate";
import { RevenueTrend } from "@/components/charts/RevenueTrend";
import {
  TrendingUp,
  Receipt,
  Send,
  Activity,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
} from "lucide-react";
import Link from "next/link";
import clsx from "clsx";

export default function DashboardPage() {
  const { data: stats, isLoading } = useDashboard();
  const { data: settlements } = useSettlements();
  const runSettlement = useRunSettlement();

  const handleSettle = () => {
    runSettlement.mutate(undefined);
  };

  const revenueByDate = (settlements ?? []).map((s) => ({
    date: s.settlementDate,
    revenue: s.totalRevenue,
  }));

  return (
    <div className="p-8 space-y-8">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Financial Dashboard</h1>
          <p className="text-sm text-white/40 mt-1">
            Real-time order processing & settlement overview
          </p>
        </div>
        <button
          onClick={handleSettle}
          disabled={runSettlement.isPending}
          className="btn-primary"
        >
          {runSettlement.isPending ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          Run Settlement
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Revenue"
          value={`$${parseFloat(stats?.financial.totalRevenue ?? "0").toFixed(2)}`}
          icon={TrendingUp}
          color="brand"
          isLoading={isLoading}
        />
        <StatCard
          label="Platform Fees"
          value={`$${parseFloat(stats?.financial.totalFees ?? "0").toFixed(2)}`}
          icon={Receipt}
          color="warning"
          isLoading={isLoading}
        />
        <StatCard
          label="Net Payouts"
          value={`$${parseFloat(stats?.financial.totalPayouts ?? "0").toFixed(2)}`}
          icon={Send}
          color="success"
          isLoading={isLoading}
        />
        <StatCard
          label="Total Orders"
          value={stats?.totals.totalOrders?.toString() ?? "—"}
          icon={Activity}
          color="neutral"
          isLoading={isLoading}
        />
      </div>

      {/* Order Status breakdown */}
      <div className="grid grid-cols-3 gap-4">
        <MiniStat
          label="Confirmed"
          value={stats?.totals.confirmedOrders ?? 0}
          icon={CheckCircle2}
          className="text-success-400"
        />
        <MiniStat
          label="Pending"
          value={stats?.totals.pendingOrders ?? 0}
          icon={Clock}
          className="text-warning-400"
        />
        <MiniStat
          label="Failed / Refunded"
          value={(stats?.totals.failedOrders ?? 0) + (stats?.totals.refundedOrders ?? 0)}
          icon={AlertCircle}
          className="text-danger-400"
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-3 gap-6">
        {/* Settlement trend — spans 2 cols */}
        <div className="col-span-2 glass rounded-2xl p-6">
          <h2 className="text-sm font-semibold mb-1">Settlement Trend</h2>
          <p className="text-xs text-white/40 mb-4">Revenue, fees & payouts over time</p>
          <SettlementTrend data={settlements ?? []} />
        </div>

        {/* Payment success donut */}
        <div className="glass rounded-2xl p-6">
          <h2 className="text-sm font-semibold mb-1">Payment Distribution</h2>
          <p className="text-xs text-white/40 mb-4">Orders by status</p>
          <PaymentSuccessRate
            confirmed={stats?.totals.confirmedOrders ?? 0}
            pending={stats?.totals.pendingOrders ?? 0}
            failed={stats?.totals.failedOrders ?? 0}
            refunded={stats?.totals.refundedOrders ?? 0}
          />
        </div>
      </div>

      {/* Revenue bar chart */}
      <div className="glass rounded-2xl p-6">
        <h2 className="text-sm font-semibold mb-1">Daily Revenue</h2>
        <p className="text-xs text-white/40 mb-4">Settled revenue per day</p>
        <RevenueTrend data={revenueByDate} />
      </div>

      {/* Recent orders table */}
      <div className="glass rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/8">
          <h2 className="text-sm font-semibold">Recent Orders</h2>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Last Event</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {isLoading
              ? Array.from({ length: 5 }, (_, i) => (
                  <tr key={i}>
                    {[1, 2, 3, 4, 5].map((j) => (
                      <td key={j}>
                        <div className="h-3 rounded shimmer w-3/4" />
                      </td>
                    ))}
                  </tr>
                ))
              : (stats?.recentOrders ?? []).map((order) => (
                  <tr key={order.orderId}>
                    <td>
                      <Link
                        href={`/orders/${order.orderId}`}
                        className="font-mono text-xs text-brand-300 hover:text-brand-200 transition-colors"
                      >
                        {order.orderId.slice(0, 8)}…
                      </Link>
                    </td>
                    <td className="money text-white/80">
                      ${parseFloat(order.amount).toFixed(2)}
                    </td>
                    <td>
                      <StatusBadge status={order.paymentStatus} />
                    </td>
                    <td className="font-mono text-xs text-white/40">
                      {order.lastEventType ?? "—"}
                    </td>
                    <td className="text-white/40 text-xs">
                      {new Date(order.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  color,
  isLoading,
}: {
  label: string;
  value: string;
  icon: React.ElementType;
  color: "brand" | "warning" | "success" | "neutral";
  isLoading?: boolean;
}) {
  const colorMap = {
    brand: "bg-brand-500/10 border-brand-500/20 text-brand-400",
    warning: "bg-warning-500/10 border-warning-500/20 text-warning-400",
    success: "bg-success-500/10 border-success-500/20 text-success-400",
    neutral: "bg-white/5 border-white/10 text-white/50",
  };

  return (
    <div className="glass rounded-2xl p-5 animate-slide-up">
      <div className={clsx("w-9 h-9 rounded-xl flex items-center justify-center border mb-3", colorMap[color])}>
        <Icon className="w-4 h-4" />
      </div>
      {isLoading ? (
        <div className="h-8 w-24 rounded shimmer mb-1" />
      ) : (
        <p className="text-2xl font-bold money gradient-text">{value}</p>
      )}
      <p className="text-xs text-white/40 mt-1">{label}</p>
    </div>
  );
}

function MiniStat({
  label,
  value,
  icon: Icon,
  className,
}: {
  label: string;
  value: number;
  icon: React.ElementType;
  className: string;
}) {
  return (
    <div className="glass rounded-xl p-4 flex items-center gap-3">
      <Icon className={clsx("w-5 h-5 shrink-0", className)} />
      <div>
        <p className="text-xl font-bold">{value}</p>
        <p className="text-xs text-white/40">{label}</p>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    confirmed: "badge-success",
    pending: "badge-warning",
    failed: "badge-danger",
    refunded: "badge-neutral",
    processing: "badge-brand",
    refund_requested: "badge-warning",
  };
  return <span className={map[status] ?? "badge-neutral"}>{status}</span>;
}
