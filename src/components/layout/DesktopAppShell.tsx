"use client";

import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";

const OWN_SIDEBAR_EXACT = new Set([
  "/",
  "/crypto",
  "/crypto/buy",
  "/crypto/convert",
  "/deposits",
  "/notifications",
  "/profile",
  "/savings",
  "/settings",
  "/settings/kyc",
  "/transactions",
  "/transfer",
  "/withdraw",
  "/ai-assistant",
  "/marketplace",
]);

const SKIP_SHELL_PREFIXES = [
  "/login",
  "/register",
  "/admin",
  "/m/",
  "/m",
  "/about",
  "/contact",
  "/faq",
  "/features",
  "/learn",
  "/network",
  "/privacy",
  "/refund",
  "/terms",
  "/use-alibank",
  "/alx",
  "/ecosystem",
  "/catalog",
  "/tor-required",
  "/checkout",
  "/crypto/market",
];

export function DesktopAppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";

  const hasOwnSidebar = OWN_SIDEBAR_EXACT.has(pathname);
  const isSkipped = SKIP_SHELL_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`)
  );

  if (hasOwnSidebar || isSkipped) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111111] flex font-body">
      <div className="hidden lg:block shrink-0">
        <Sidebar />
      </div>
      <div className="flex-1 min-w-0 lg:pl-64 flex flex-col bg-[#FAF9F6]">
        {children}
      </div>
    </div>
  );
}
