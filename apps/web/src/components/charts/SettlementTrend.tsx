"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import type { SettlementRecord } from "@/lib/api";

interface SettlementTrendProps {
  data: SettlementRecord[];
}

const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number; name: string; color: string }>;
  label?: string;
}) => {
  if (!active || !payload?.length) return null;

  return (
    <div className="glass rounded-xl p-3 border border-white/10 text-xs">
      <p className="text-white/50 mb-2 font-medium">{label}</p>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center justify-between gap-6">
          <span style={{ color: p.color }}>{p.name}</span>
          <span className="font-mono font-medium text-white">
            ${p.value.toFixed(2)}
          </span>
        </div>
      ))}
    </div>
  );
};

export function SettlementTrend({ data }: SettlementTrendProps) {
  const chartData = data.map((r) => ({
    date: r.settlementDate,
    Revenue: parseFloat(r.totalRevenue),
    Fees: parseFloat(r.totalFees),
    Payouts: parseFloat(r.totalPayouts),
  }));

  if (chartData.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-white/30 text-sm">
        No settlement data yet
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="revenue" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="hsl(220,70%,60%)" stopOpacity={0.3} />
            <stop offset="95%" stopColor="hsl(220,70%,60%)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="fees" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="hsl(38,92%,60%)" stopOpacity={0.25} />
            <stop offset="95%" stopColor="hsl(38,92%,60%)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="payouts" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="hsl(142,71%,55%)" stopOpacity={0.25} />
            <stop offset="95%" stopColor="hsl(142,71%,55%)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="rgba(255,255,255,0.05)"
          vertical={false}
        />
        <XAxis
          dataKey="date"
          tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v: number) => `$${v}`}
        />
        <Tooltip content={<CustomTooltip />} />
        <Legend
          wrapperStyle={{ paddingTop: 16, fontSize: 12, color: "rgba(255,255,255,0.5)" }}
        />
        <Area
          type="monotone"
          dataKey="Revenue"
          stroke="hsl(220,70%,60%)"
          strokeWidth={2}
          fill="url(#revenue)"
        />
        <Area
          type="monotone"
          dataKey="Fees"
          stroke="hsl(38,92%,60%)"
          strokeWidth={2}
          fill="url(#fees)"
        />
        <Area
          type="monotone"
          dataKey="Payouts"
          stroke="hsl(142,71%,55%)"
          strokeWidth={2}
          fill="url(#payouts)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
