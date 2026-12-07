"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Layers, TrendingUp, Wallet } from "lucide-react";

const MOBILE_TABS = [
  { href: "/markets", label: "Markets", icon: BarChart3 },
  { href: "/perps", label: "Perps", icon: TrendingUp },
  { href: "/vault", label: "Vault", icon: Layers },
  { href: "/portfolio", label: "Portfolio", icon: Wallet },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  if (pathname === "/") return null;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-page)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-4 items-center px-2">
        {MOBILE_TABS.map((item) => {
          const active = pathname?.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={[
                "relative flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors duration-150",
                active
                  ? "text-[var(--volt-text-accent)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-4 h-[2px] rounded-full bg-[var(--volt-text-accent)]"
                />
              )}
              <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2 : 1.6} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
