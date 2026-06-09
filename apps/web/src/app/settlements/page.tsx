"use client";

import { useSettlements, useRunSettlement } from "@/lib/queries";
import { SettlementTrend } from "@/components/charts/SettlementTrend";
import { Send, RefreshCw, Calendar, TrendingUp, Receipt } from "lucide-react";

export default function SettlementsPage() {
  const { data: settlements, isLoading } = useSettlements();
  const runSettlement = useRunSettlement();

  return (
    <div className="p-8 max-w-6xl space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Settlements</h1>
          <p className="text-sm mt-1" style={{ color: "rgba(255,255,255,0.4)" }}>
            Daily settlement history with revenue, fees & payouts
          </p>
        </div>
        <button
          onClick={() => runSettlement.mutate(undefined)}
          disabled={runSettlement.isPending}
          className="btn-primary"
        >
          {runSettlement.isPending ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          Run Today&apos;s Settlement
        </button>
      </div>

      {/* Trend chart */}
      <div className="glass rounded-2xl p-6">
        <h2 className="text-sm font-semibold mb-1">Revenue Trend</h2>
        <p className="text-xs mb-4" style={{ color: "rgba(255,255,255,0.4)" }}>
          Settlement totals over time
        </p>
        <SettlementTrend data={settlements ?? []} />
      </div>

      {/* Table */}
      <div className="glass rounded-2xl overflow-hidden">
        <div className="px-6 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <h2 className="text-sm font-semibold">Settlement History</h2>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Orders</th>
              <th className="text-right">Revenue</th>
              <th className="text-right">Fees</th>
              <th className="text-right">Payouts</th>
            </tr>
          </thead>
          <tbody>
            {isLoading
              ? Array.from({ length: 5 }, (_, i) => (
                  <tr key={i}>
                    {[1, 2, 3, 4, 5].map((j) => (
                      <td key={j}><div className="h-3 rounded shimmer w-3/4" /></td>
                    ))}
                  </tr>
                ))
              : (settlements ?? []).length === 0
              ? (
                <tr>
                  <td colSpan={5} className="text-center py-10" style={{ color: "rgba(255,255,255,0.3)" }}>
                    No settlements yet. Click &quot;Run Settlement&quot; to process confirmed orders.
                  </td>
                </tr>
              )
              : (settlements ?? []).map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className="flex items-center gap-2 text-sm">
                      <Calendar className="w-3.5 h-3.5" style={{ color: "rgba(255,255,255,0.4)" }} />
                      {s.settlementDate}
                    </span>
                  </td>
                  <td>
                    <span className="badge-brand">{s.ordersSettled} orders</span>
                  </td>
                  <td className="text-right">
                    <span className="money font-semibold" style={{ color: "hsl(220,80%,70%)" }}>
                      ${parseFloat(s.totalRevenue).toFixed(2)}
                    </span>
                  </td>
                  <td className="text-right">
                    <span className="money" style={{ color: "hsl(38,92%,60%)" }}>
                      ${parseFloat(s.totalFees).toFixed(2)}
                    </span>
                  </td>
                  <td className="text-right">
                    <span className="money font-semibold" style={{ color: "hsl(142,71%,55%)" }}>
                      ${parseFloat(s.totalPayouts).toFixed(2)}
                    </span>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
