"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  BarChart3,
  Shield,
  Activity,
  Zap,
  Menu,
  X,
} from "lucide-react";
import clsx from "clsx";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/orders", label: "Orders", icon: FileText },
  { href: "/settlements", label: "Settlements", icon: BarChart3 },
  { href: "/ledger", label: "Ledger Audit", icon: Shield },
];

export function Sidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const NavContent = () => (
    <>
      {/* Logo */}
      <div className="p-6" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center"
            style={{
              background: "linear-gradient(135deg, hsl(220,70%,50%), hsl(250,70%,55%))",
              boxShadow: "0 0 12px rgba(99,102,241,0.3)",
            }}
          >
            <Zap className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold gradient-text">Entropi</h1>
            <p className="text-[10px] font-medium" style={{ color: "rgba(255,255,255,0.4)" }}>
              Financial OS
            </p>
          </div>
        </div>
      </div>

      {/* Status indicator */}
      <div className="px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <div
          className="flex items-center gap-2 px-3 py-2 rounded-lg"
          style={{
            background: "rgba(34,197,94,0.1)",
            border: "1px solid rgba(34,197,94,0.2)",
          }}
        >
          <span className="relative flex h-2 w-2">
            <span
              className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
              style={{ background: "hsl(142,71%,55%)" }}
            />
            <span
              className="relative inline-flex rounded-full h-2 w-2"
              style={{ background: "hsl(142,71%,45%)" }}
            />
          </span>
          <span className="text-xs font-medium" style={{ color: "hsl(142,71%,55%)" }}>
            System Operational
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1">
        <p
          className="text-[10px] font-semibold uppercase tracking-widest mb-3 px-2"
          style={{ color: "rgba(255,255,255,0.3)" }}
        >
          Navigation
        </p>
        {navItems.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(item.href + "/");
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={clsx(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200",
              )}
              style={
                isActive
                  ? {
                      background: "rgba(99,102,241,0.15)",
                      color: "hsl(220,80%,75%)",
                      border: "1px solid rgba(99,102,241,0.2)",
                      boxShadow: "0 0 8px rgba(99,102,241,0.1)",
                    }
                  : {
                      color: "rgba(255,255,255,0.5)",
                    }
              }
            >
              <Icon
                className="w-4 h-4 shrink-0"
                style={{
                  color: isActive ? "hsl(220,80%,70%)" : "rgba(255,255,255,0.4)",
                }}
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-4" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
        <div className="flex items-center gap-2.5 px-2 py-2">
          <Activity className="w-3.5 h-3.5" style={{ color: "rgba(255,255,255,0.3)" }} />
          <div>
            <p className="text-[10px]" style={{ color: "rgba(255,255,255,0.3)" }}>
              Event Sourcing + CQRS
            </p>
            <p className="text-[10px]" style={{ color: "rgba(255,255,255,0.2)" }}>
              v1.0.0 · Ent-JFE-20/05/26
            </p>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        className="md:hidden fixed top-4 left-4 z-50 p-2 rounded-xl"
        style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.1)" }}
        onClick={() => setMobileOpen(!mobileOpen)}
        aria-label="Toggle navigation"
      >
        {mobileOpen ? (
          <X className="w-5 h-5 text-white" />
        ) : (
          <Menu className="w-5 h-5 text-white" />
        )}
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-40"
          style={{ background: "rgba(0,0,0,0.6)" }}
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile sidebar (slide in) */}
      <aside
        className={clsx(
          "md:hidden fixed top-0 left-0 h-full w-72 z-40 flex flex-col glass transition-transform duration-300",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <NavContent />
      </aside>

      {/* Desktop sidebar (always visible) */}
      <aside className="hidden md:flex w-64 h-full flex-col glass shrink-0"
             style={{ borderRight: "1px solid rgba(255,255,255,0.08)" }}>
        <NavContent />
      </aside>
    </>
  );
}
