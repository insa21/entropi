"use client";

import type { LedgerEntry } from "@/lib/api";
import { Shield, ArrowUpRight, ArrowDownLeft } from "lucide-react";
import clsx from "clsx";

interface LedgerAuditTrailProps {
  entries: LedgerEntry[];
  isLoading?: boolean;
}

const ACCOUNT_COLORS: Record<string, string> = {
  order_balance: "text-blue-400",
  order_pending: "text-purple-400",
  payment_received: "text-success-400",
  fees_owed: "text-warning-400",
  seller_payout: "text-emerald-400",
};

const ACCOUNT_LABELS: Record<string, string> = {
  order_balance: "Order Balance",
  order_pending: "Order Pending",
  payment_received: "Payment Received",
  fees_owed: "Fees Owed",
  seller_payout: "Seller Payout",
};

function formatMoney(val: string | null) {
  if (!val) return null;
  return "$" + parseFloat(val).toFixed(2);
}

function SkeletonRow() {
  return (
    <tr>
      {[1, 2, 3, 4, 5].map((i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-3 rounded shimmer" style={{ width: `${60 + i * 8}%` }} />
        </td>
      ))}
    </tr>
  );
}

export function LedgerAuditTrail({ entries, isLoading }: LedgerAuditTrailProps) {
  return (
    <div className="glass rounded-2xl overflow-hidden animate-slide-up">
      {/* Header */}
      <div className="px-6 py-4 border-b border-white/8 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-brand-500/15 flex items-center justify-center border border-brand-500/20">
          <Shield className="w-4 h-4 text-brand-400" />
        </div>
        <div>
          <h2 className="text-sm font-semibold">Ledger Audit Trail</h2>
          <p className="text-xs text-white/40">
            Double-entry accounting • {entries.length} entries
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Account</th>
              <th className="text-right">Debit</th>
              <th className="text-right">Credit</th>
              <th className="text-right">Running Balance</th>
            </tr>
          </thead>
          <tbody>
            {isLoading
              ? Array.from({ length: 4 }, (_, i) => <SkeletonRow key={i} />)
              : entries.length === 0
              ? (
                <tr>
                  <td
                    colSpan={5}
                    className="text-center text-white/30 text-sm py-8"
                  >
                    No ledger entries yet
                  </td>
                </tr>
              )
              : entries.map((entry, idx) => {
                  const accountColor =
                    ACCOUNT_COLORS[entry.account] ?? "text-white/60";
                  const accountLabel =
                    ACCOUNT_LABELS[entry.account] ?? entry.account;
                  const balance = parseFloat(entry.runningBalance);

                  return (
                    <tr key={entry.id} className="animate-fade-in">
                      <td className="text-white/50 text-xs font-mono whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td>
                        <span
                          className={clsx(
                            "text-xs font-medium px-2 py-0.5 rounded-md",
                            "bg-white/5 border border-white/8",
                            accountColor
                          )}
                        >
                          {accountLabel}
                        </span>
                      </td>
                      <td className="text-right">
                        {entry.debit ? (
                          <span className="flex items-center justify-end gap-1 text-danger-400 font-mono text-xs font-medium">
                            <ArrowUpRight className="w-3 h-3" />
                            {formatMoney(entry.debit)}
                          </span>
                        ) : (
                          <span className="text-white/20 text-xs">—</span>
                        )}
                      </td>
                      <td className="text-right">
                        {entry.credit ? (
                          <span className="flex items-center justify-end gap-1 text-success-400 font-mono text-xs font-medium">
                            <ArrowDownLeft className="w-3 h-3" />
                            {formatMoney(entry.credit)}
                          </span>
                        ) : (
                          <span className="text-white/20 text-xs">—</span>
                        )}
                      </td>
                      <td className="text-right">
                        <span
                          className={clsx(
                            "font-mono text-xs font-semibold",
                            balance === 0
                              ? "text-success-400"
                              : balance > 0
                              ? "text-warning-400"
                              : "text-danger-400"
                          )}
                        >
                          ${Math.abs(balance).toFixed(2)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>

      {/* Balance indicator */}
      {entries.length > 0 && (
        <div className="px-6 py-3 border-t border-white/8 flex items-center justify-between">
          <span className="text-xs text-white/40">Net balance</span>
          <span
            className={clsx(
              "font-mono text-sm font-bold",
              parseFloat(entries[entries.length - 1]?.runningBalance ?? "1") === 0
                ? "text-success-400"
                : "text-danger-400"
            )}
          >
            $
            {Math.abs(
              parseFloat(entries[entries.length - 1]?.runningBalance ?? "0")
            ).toFixed(2)}
            {parseFloat(entries[entries.length - 1]?.runningBalance ?? "1") === 0 && (
              <span className="ml-2 text-[10px] badge-success">Balanced ✓</span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
