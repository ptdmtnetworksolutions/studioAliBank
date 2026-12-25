import Link from "next/link";
import { ShieldCheck, FileText, Lock, RotateCcw, PhoneCall, ShoppingBag } from "lucide-react";

interface PublicComplianceShellProps {
  title: string;
  subtitle: string;
  updatedAt?: string;
  activePath: "/terms" | "/privacy" | "/refund" | "/contact" | "/catalog";
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ href: PublicComplianceShellProps["activePath"]; label: string; icon: typeof FileText }> = [
  { href: "/catalog", label: "Layanan & Harga", icon: ShoppingBag },
  { href: "/terms", label: "Syarat & Ketentuan", icon: FileText },
  { href: "/privacy", label: "Kebijakan Privasi", icon: Lock },
  { href: "/refund", label: "Kebijakan Refund", icon: RotateCcw },
  { href: "/contact", label: "Kontak Resmi", icon: PhoneCall },
];

export function PublicComplianceShell({
  title,
  subtitle,
  updatedAt = "25 Desember 2026",
  activePath,
  children,
}: PublicComplianceShellProps) {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111111]">
      <header className="sticky top-0 z-30 border-b border-[#DFDAD0] bg-white/95 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-full bg-[#F4B728] flex items-center justify-center shadow-sm">
              <span className="font-serif font-bold text-[#111111] text-base">A</span>
            </div>
            <div>
              <div className="text-sm font-bold text-[#111111] leading-tight">AliBank Merchant &amp; EDC</div>
              <div className="text-[11px] text-[#666666]">PT. DMT Network Solutions</div>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.href === activePath;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    isActive
                      ? "px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#111111] text-white flex items-center gap-1.5"
                      : "px-3 py-1.5 rounded-lg text-xs font-medium text-[#444444] hover:text-[#111111] hover:bg-[#F4F1EA] flex items-center gap-1.5 transition"
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <div className="rounded-2xl border border-[#DFDAD0] bg-white p-6">
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Dokumen Resmi PT. DMT Network Solutions
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#111111] mt-1">{title}</h1>
          <p className="text-sm text-[#444444] mt-2 leading-relaxed">{subtitle}</p>
          <p className="text-xs text-[#777777] mt-3">Pembaruan terakhir: {updatedAt}</p>
        </div>

        <div className="space-y-5">{children}</div>
      </main>

      <footer className="border-t border-[#DFDAD0] bg-[#FAF9F6] mt-12">
        <div className="max-w-5xl mx-auto px-4 py-8 grid sm:grid-cols-2 gap-6 text-xs text-[#666666]">
          <div className="space-y-1.5">
            <div className="font-bold text-[#222222]">PT. DMT NETWORK SOLUTIONS</div>
            <p>
              Jalan Gudang Pesantren No. 1, Kel. Panglayungan, Kec. Cipedes, Kota Tasikmalaya, Jawa Barat 46134, Indonesia
            </p>
            <p>NIB: 1412260089183 • SK Kemenkumham: AHU-0099733.AH.01.01.TAHUN 2026</p>
          </div>
          <div className="space-y-1.5 sm:text-right">
            <div className="font-bold text-[#222222]">Layanan Pelanggan &amp; Kepatuhan</div>
            <p>Email: info@dmtns.com • pt@dmtns.com</p>
            <p>Telepon / WhatsApp: +62 812-1628-5374</p>
            <div className="flex flex-wrap sm:justify-end gap-3 pt-1 text-emerald-700">
              <Link href="/catalog" className="hover:underline">Katalog &amp; Harga</Link>
              <Link href="/terms" className="hover:underline">Syarat &amp; Ketentuan</Link>
              <Link href="/privacy" className="hover:underline">Privasi</Link>
              <Link href="/refund" className="hover:underline">Refund</Link>
              <Link href="/contact" className="hover:underline">Kontak</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
