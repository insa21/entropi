"use client";

import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

interface PaymentSuccessRateProps {
  confirmed: number;
  pending: number;
  failed: number;
  refunded: number;
}

const COLORS = [
  "hsl(142,71%,55%)", // success
  "hsl(220,70%,60%)", // brand
  "hsl(0,84%,65%)",   // danger
  "hsl(38,92%,60%)",  // warning
];

const CustomTooltip = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; payload: { percent: number } }>;
}) => {
  if (!active || !payload?.length) return null;
  const item = payload[0]!;
  return (
    <div className="glass rounded-xl p-3 text-xs">
      <p className="text-white/70 font-medium">{item.name}</p>
      <p className="text-white font-mono">{item.value} orders</p>
      <p className="text-white/40">
        {(item.payload.percent * 100).toFixed(1)}%
      </p>
    </div>
  );
};

export function PaymentSuccessRate({
  confirmed,
  pending,
  failed,
  refunded,
}: PaymentSuccessRateProps) {
  const data = [
    { name: "Confirmed", value: confirmed },
    { name: "Pending", value: pending },
    { name: "Failed", value: failed },
    { name: "Refunded", value: refunded },
  ].filter((d) => d.value > 0);

  const total = confirmed + pending + failed + refunded;
  const successRate = total > 0 ? ((confirmed / total) * 100).toFixed(1) : "0";

  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={240}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={65}
            outerRadius={95}
            paddingAngle={3}
            dataKey="value"
          >
            {data.map((_, index) => (
              <Cell
                key={`cell-${index}`}
                fill={COLORS[index % COLORS.length]}
                stroke="transparent"
              />
            ))}
          </Pie>
          <Tooltip content={<CustomTooltip />} />
          <Legend
            wrapperStyle={{
              fontSize: 12,
              color: "rgba(255,255,255,0.5)",
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      {/* Center label */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-2xl font-bold gradient-text">{successRate}%</span>
        <span className="text-xs text-white/40">Success Rate</span>
      </div>
    </div>
  );
}
