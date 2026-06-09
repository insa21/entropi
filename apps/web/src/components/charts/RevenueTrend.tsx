"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

interface RevenueTrendProps {
  data: Array<{ date: string; revenue: string }>;
}

const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
}) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass rounded-xl p-3 text-xs">
      <p className="text-white/50 mb-1">{label}</p>
      <p className="font-mono font-semibold text-brand-300">
        ${payload[0]!.value.toFixed(2)}
      </p>
    </div>
  );
};

export function RevenueTrend({ data }: RevenueTrendProps) {
  const chartData = data.map((d) => ({
    date: d.date,
    revenue: parseFloat(d.revenue),
  }));

  if (chartData.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-white/30 text-sm">
        No revenue data yet
      </div>
    );
  }

  const maxRevenue = Math.max(...chartData.map((d) => d.revenue));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(220,70%,60%)" stopOpacity={1} />
            <stop offset="100%" stopColor="hsl(250,70%,55%)" stopOpacity={0.6} />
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
        <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>
          {chartData.map((entry, index) => (
            <Cell
              key={`cell-${index}`}
              fill={
                entry.revenue === maxRevenue
                  ? "hsl(220,70%,65%)"
                  : "url(#barGradient)"
              }
              opacity={0.85}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
