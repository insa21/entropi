"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { LedgerAuditTrail } from "@/components/LedgerAuditTrail";
import { Shield, Search, CheckCircle2, XCircle } from "lucide-react";

export default function LedgerPage() {
  const [searchId, setSearchId] = useState("");
  const [queryId, setQueryId] = useState("");

  const { data: entries, isLoading: ledgerLoading } = useQuery({
    queryKey: ["ledger", queryId],
    queryFn: () => api.getOrderLedger(queryId),
    enabled: Boolean(queryId),
    retry: false,
  });

  const { data: verify } = useQuery({
    queryKey: ["verify-ledger", queryId],
    queryFn: () => api.verifyLedger(queryId),
    enabled: Boolean(queryId),
    retry: false,
  });

  return (
    <div className="p-8 max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Ledger Audit</h1>
        <p className="text-sm mt-1" style={{ color: "rgba(255,255,255,0.4)" }}>
          Verify double-entry accounting integrity for any order
        </p>
      </div>

      {/* Search */}
      <div className="glass rounded-2xl p-6">
        <label className="block text-sm font-medium mb-3" style={{ color: "rgba(255,255,255,0.6)" }}>
          Order ID to Audit
        </label>
        <div className="flex gap-3">
          <div className="flex-1 relative">
            <Shield className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "rgba(255,255,255,0.3)" }} />
            <input
              type="text"
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && setQueryId(searchId)}
              placeholder="Enter order UUID..."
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
            Audit
          </button>
        </div>
      </div>

      {/* Verification badge */}
      {verify && (
        <div
          className="glass rounded-xl p-4 flex items-center gap-3 animate-slide-up"
          style={{
            borderColor: verify.balanced ? "rgba(34,197,94,0.3)" : "rgba(239,68,68,0.3)",
          }}
        >
          {verify.balanced ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" style={{ color: "hsl(142,71%,55%)" }} />
          ) : (
            <XCircle className="w-5 h-5 shrink-0" style={{ color: "hsl(0,84%,65%)" }} />
          )}
          <div>
            <p className="text-sm font-semibold">
              {verify.balanced ? "Ledger Balanced ✓" : "Ledger Imbalance Detected!"}
            </p>
            <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.5)" }}>
              {verify.message} • Net: <span className="font-mono">${verify.net}</span>
            </p>
          </div>
        </div>
      )}

      {/* Ledger table */}
      {queryId && (
        <LedgerAuditTrail
          entries={entries ?? []}
          isLoading={ledgerLoading}
        />
      )}
    </div>
  );
}
