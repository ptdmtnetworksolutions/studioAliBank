"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, CreditCard, Loader2, QrCode, ShieldCheck, ShoppingBag, X } from "lucide-react";
import { PublicComplianceShell } from "@/components/legal/PublicComplianceShell";

interface CatalogService {
  id: string;
  name: string;
  category: string;
  priceIdr: number;
  billing: string;
  description: string;
  features: string[];
}

const SERVICES: CatalogService[] = [
  {
    id: "ALIBANK-POS-UMKM",
    name: "Lisensi AliBank SoftPOS & Kasir UMKM",
    category: "Software POS (KBLI 58290)",
    priceIdr: 99_000,
    billing: "Per Bulan",
    description: "Aplikasi kasir Android & Web siap pakai dengan pembayaran QRIS Dinamis, Virtual Account, cetak struk thermal Bluetooth, dan laporan shift harian.",
    features: [
      "Terminal Android SoftPOS + Web POS",
      "QRIS Dinamis & 13 Virtual Account",
      "Cetak struk thermal 58mm/80mm",
      "Rekap shift & settlement harian",
    ],
  },
  {
    id: "ALIBANK-EDC-SETUP",
    name: "Paket Aktivasi Terminal EDC & Printer Thermal",
    category: "Jasa Instalasi TI (KBLI 62900)",
    priceIdr: 350_000,
    billing: "Sekali Bayar",
    description: "Layanan konfigurasi perangkat Android POS/EDC, pairing printer thermal, pengaturan profil MID/TID merchant, dan pelatihan operasional kasir.",
    features: [
      "Instalasi & konfigurasi APK AliBank EDC",
      "Setup profil struk & printer Bluetooth",
      "Uji coba transaksi QRIS, VA, & Kartu 3DS",
      "Dukungan teknis prioritas 30 hari",
    ],
  },
  {
    id: "ALIBANK-ENTERPRISE-YR",
    name: "Lisensi Enterprise InvensaPOS + AliBank EDC",
    category: "Perangkat Lunak Bisnis (KBLI 62199)",
    priceIdr: 1_490_000,
    billing: "Per Tahun",
    description: "Paket tahunan multi-cabang mencakup manajemen stok gudang, akuntansi bisnis, absensi HR, dan integrasi terminal pembayaran All-in-One.",
    features: [
      "Multi-cabang & kontrol akses kasir (RBAC)",
      "Sinkronisasi stok, invoice B2B, & laporan keuangan",
      "Semua saluran pembayaran (QRIS, VA, E-Wallet, Kartu 3DS)",
      "Backup otomatis & SLA dukungan bisnis",
    ],
  },
  {
    id: "DMT-B2B-INTEGRATION",
    name: "Jasa Integrasi API & Kustomisasi Sistem Pembayaran",
    category: "Pengembangan Sistem (KBLI 62199)",
    priceIdr: 2_500_000,
    billing: "Per Proyek",
    description: "Integrasi custom webhook pembayaran, rekonsiliasi otomatis ERP/akuntansi, dan deployment infrastruktur aman untuk perusahaan maupun instansi.",
    features: [
      "Integrasi webhook HMAC-SHA256 fail-closed",
      "Rekonsiliasi transaksi otomatis ke sistem internal",
      "Dokumentasi teknis & sesi UAT bersama tim",
      "Garansi pemeliharaan 60 hari",
    ],
  },
];

export default function PublicCatalogPage() {
  const [selected, setSelected] = useState<CatalogService | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [paymentUrl, setPaymentUrl] = useState("");
  const [orderId, setOrderId] = useState("");

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!customerName.trim() || !customerEmail.trim()) {
      setErrorMsg("Nama lengkap dan email wajib diisi.");
      return;
    }
    if (!agreeTerms) {
      setErrorMsg("Harap menyetujui Syarat & Ketentuan serta Kebijakan Refund terlebih dahulu.");
      return;
    }

    setLoading(true);
    setErrorMsg("");
    try {
      const nextOrderId = `CAT-${selected.id}-${Date.now().toString().slice(-6)}`;
      const res = await fetch("/api/payments/doku-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: nextOrderId,
          amount: selected.priceIdr,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          paymentChannel: "catalog_idr",
          callbackUrl: `https://alibank.tarroz.com/catalog?status=success&orderId=${encodeURIComponent(nextOrderId)}`,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.paymentUrl) {
        throw new Error(data.error || "Gagal membuat sesi pembayaran. Silakan coba kembali.");
      }
      setOrderId(nextOrderId);
      setPaymentUrl(data.paymentUrl);
    } catch (err: any) {
      setErrorMsg(err?.message || "Terjadi kesalahan saat menghubungi layanan pembayaran.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicComplianceShell
      title="Katalog Layanan & Harga Resmi (IDR)"
      subtitle="Daftar produk perangkat lunak kasir, aktivasi terminal EDC, dan layanan integrasi sistem resmi PT. DMT Network Solutions dengan harga transparan dalam Rupiah serta alur checkout langsung."
      activePath="/catalog"
    >
      <div className="grid sm:grid-cols-2 gap-4">
        {SERVICES.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl border border-[#DFDAD0] bg-white p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {item.category}
                </span>
                <span className="text-[11px] text-[#666666]">{item.billing}</span>
              </div>
              <h2 className="text-lg font-bold text-[#111111]">{item.name}</h2>
              <div className="text-2xl font-mono font-bold text-emerald-700">
                Rp {item.priceIdr.toLocaleString("id-ID")}
              </div>
              <p className="text-xs text-[#444444] leading-relaxed">{item.description}</p>
              <ul className="space-y-1.5 pt-1">
                {item.features.map((f) => (
                  <li key={f} className="text-xs text-[#444444] flex items-start gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              onClick={() => {
                setSelected(item);
                setPaymentUrl("");
                setOrderId("");
                setErrorMsg("");
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition"
            >
              <ShoppingBag className="h-4 w-4" />
              Pesan &amp; Checkout Sekarang
            </button>
          </div>
        ))}
      </div>

      {/* Ringkasan Alur Pembayaran */}
      <div className="rounded-2xl border border-[#DFDAD0] bg-[#FAF9F6] p-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#444444]">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-emerald-700" />
          <span>Mendukung QRIS Dinamis, 13 Virtual Account Bank, E-Wallet, Alfamart/Indomaret, &amp; Kartu Kredit/Debit 3DS.</span>
        </div>
        <div className="flex items-center gap-2 text-[#666666]">
          <CreditCard className="h-4 w-4 text-emerald-700" />
          <span>Dilindungi kebijakan <Link href="/refund" className="text-emerald-700 underline">Refund 7–14 Hari Kerja</Link>.</span>
        </div>
      </div>

      {/* Modal Checkout Publik */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#DFDAD0] bg-white overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#DFDAD0] flex items-center justify-between">
              <div>
                <div className="text-xs text-emerald-700 font-semibold">Checkout Resmi PT. DMT Network Solutions</div>
                <h3 className="text-base font-bold text-[#111111]">{selected.name}</h3>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-[#666666] hover:text-[#111111] hover:bg-[#F4F1EA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3.5 flex items-center justify-between">
                <span className="text-xs text-[#666666]">Total Pembayaran ({selected.billing})</span>
                <span className="text-lg font-mono font-bold text-emerald-700">
                  Rp {selected.priceIdr.toLocaleString("id-ID")}
                </span>
              </div>

              {!paymentUrl ? (
                <form onSubmit={handleCheckout} className="space-y-3">
                  <div>
                    <label className="text-xs text-[#444444] block mb-1">Nama Lengkap / Nama Usaha</label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Contoh: Toko Maju Jaya"
                      className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#444444] block mb-1">Email Penerima Invoice</label>
                    <input
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="nama@perusahaan.com"
                      className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#444444] block mb-1">Nomor WhatsApp Aktif</label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="08xxxxxxxxxx"
                      className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <label className="flex items-start gap-2 text-xs text-[#444444] pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agreeTerms}
                      onChange={(e) => setAgreeTerms(e.target.checked)}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <span>
                      Saya menyetujui{" "}
                      <Link href="/terms" target="_blank" className="text-emerald-700 underline">Syarat &amp; Ketentuan</Link>,{" "}
                      <Link href="/privacy" target="_blank" className="text-emerald-700 underline">Kebijakan Privasi</Link>, dan{" "}
                      <Link href="/refund" target="_blank" className="text-emerald-700 underline">Kebijakan Refund (7–14 hari kerja)</Link>.
                    </span>
                  </label>

                  {errorMsg && (
                    <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 p-3 text-xs text-rose-900">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Menyiapkan Layar Pembayaran...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4" />
                        Lanjut ke Pembayaran (Rp {selected.priceIdr.toLocaleString("id-ID")})
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs text-[#444444] flex items-center justify-between">
                    <span>Order ID: <strong className="font-mono text-[#111111]">{orderId}</strong></span>
                    <span className="text-emerald-700 font-semibold">Sesi Pembayaran Aktif</span>
                  </div>
                  <div className="w-full h-[460px] rounded-xl overflow-hidden border border-[#DFDAD0] bg-white">
                    <iframe
                      src={paymentUrl}
                      title="AliBank Secure Checkout"
                      className="w-full h-full border-0"
                      allow="payment *"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </PublicComplianceShell>
  );
}
