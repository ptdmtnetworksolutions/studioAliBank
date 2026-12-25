"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  TrendingUp,
  TrendingDown,
  ChevronRight,
  ShieldCheck,
  Share2,
  Bookmark,
  RefreshCw,
  Award,
  Activity,
  Layers,
  Landmark,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LogoIcon } from "@/components/ui/logo";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface LiveSignal {
  id: string;
  coinId: string;
  pair: string;
  direction: "BULLISH" | "BEARISH";
  price: number;
  target: number;
  stopLoss: number;
  change24h: number;
  high24h: number;
  low24h: number;
  source: string;
}

const TRACKED_PAIRS = [
  { symbol: "BTCUSDT", coinId: "btc", pair: "BTC/USDT" },
  { symbol: "ETHUSDT", coinId: "eth", pair: "ETH/USDT" },
  { symbol: "SOLUSDT", coinId: "sol", pair: "SOL/USDT" },
  { symbol: "BNBUSDT", coinId: "bnb", pair: "BNB/USDT" },
  { symbol: "POLUSDT", coinId: "pol", pair: "POL/USDT" },
  { symbol: "ALXUSDT", coinId: "alx", pair: "ALX/USDT" },
];

const INSTITUTIONAL_STRATEGIES = [
  {
    id: "eth-vault",
    title: "AliBank ETH On-Chain Vault",
    subtitle: "Smart Contract Staking • Tanpa Lock-Up",
    yieldLabel: "12.00% APY",
    cta: "Buka Vault Staking",
    href: "/transactions",
    icon: Layers,
  },
  {
    id: "idr-savings",
    title: "Tabungan Yield IDR AliBank",
    subtitle: "Bunga Majemuk Harian • Likuiditas Instan 0 Detik",
    yieldLabel: "3.20% p.a.",
    cta: "Kelola Tabungan",
    href: "/savings",
    icon: Wallet,
  },
  {
    id: "idr-deposits",
    title: "Deposito Berjangka Institutional",
    subtitle: "Tenor Fleksibel • Imbal Hasil Tetap Terjamin",
    yieldLabel: "Hingga 6.50% p.a.",
    cta: "Buka Deposito",
    href: "/deposits",
    icon: Landmark,
  },
];

function formatPrice(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return "—";
  if (val >= 100) return val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (val >= 1) return val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return val.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
}

export default function AlphaPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [signals, setSignals] = useState<LiveSignal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [bookmarkedIds, setBookmarkedIds] = useState<Record<string, boolean>>({});

  const fetchLiveSignals = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/market/ticker", { cache: "no-store" });
      if (!res.ok) throw new Error("Feed pasar sedang sinkronisasi");
      const data = await res.json();
      const rows: any[] = Array.isArray(data) ? data : [];
      const bySym = new Map(rows.map((r) => [String(r.symbol).toUpperCase(), r]));

      const nextSignals: LiveSignal[] = [];
      for (const item of TRACKED_PAIRS) {
        const raw = bySym.get(item.symbol);
        if (!raw) continue;
        const price = parseFloat(raw.lastPrice);
        const change24h = parseFloat(raw.priceChangePercent) || 0;
        if (!Number.isFinite(price) || price <= 0) continue;

        const isBullish = change24h >= 0;
        const target = isBullish ? price * 1.03 : price * 0.97;
        const stopLoss = isBullish ? price * 0.985 : price * 1.015;

        nextSignals.push({
          id: item.symbol,
          coinId: item.coinId,
          pair: item.pair,
          direction: isBullish ? "BULLISH" : "BEARISH",
          price,
          target,
          stopLoss,
          change24h,
          high24h: parseFloat(raw.highPrice) || price,
          low24h: parseFloat(raw.lowPrice) || price,
          source: String(raw.source || "live").toUpperCase(),
        });
      }

      setSignals(nextSignals);
      setLastUpdated(
        new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      );
    } catch {
      // keep previous live signals if transient hiccup
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveSignals();
    const timer = setInterval(fetchLiveSignals, 20000);
    return () => clearInterval(timer);
  }, [fetchLiveSignals]);

  const handleShare = async (title: string, text: string) => {
    const shareText = `${title} — ${text} | AliBank Institutional`;
    try {
      if (navigator.share) {
        await navigator.share({ title, text: shareText });
      } else {
        await navigator.clipboard.writeText(shareText);
        toast({ title: "Tersalin", description: "Ringkasan pasar berhasil disalin ke clipboard." });
      }
    } catch {
      // user cancelled share
    }
  };

  const toggleBookmark = (id: string) => {
    setBookmarkedIds((prev) => {
      const next = !prev[id];
      toast({
        title: next ? "Disimpan" : "Dihapus dari Simpanan",
        description: next ? "Item ditandai ke daftar pantauan sesi Anda." : "Item dihapus dari daftar pantauan.",
      });
      return { ...prev, [id]: next };
    });
  };

  const topMover = signals.length
    ? [...signals].sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))[0]
    : null;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111111] pb-24">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#DFDAD0] px-4 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.back()}
            className="p-2 rounded-xl hover:bg-[#FAF9F6] text-[#111111] transition-colors"
            aria-label="Kembali"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-serif font-bold text-lg text-[#111111] leading-tight">Alpha Hub</h1>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#9A6700]">
              INTELLIGENCE TERMINAL V3 • LIVE FEED
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchLiveSignals}
            className="p-2 rounded-xl border border-[#DFDAD0] bg-white hover:bg-[#FAF9F6] text-[#111111] transition-colors"
            aria-label="Muat ulang data pasar"
            title="Refresh Live Feed"
          >
            <RefreshCw className={cn("w-4 h-4", isLoading && "animate-spin")} />
          </button>
          <button
            onClick={() => router.push("/notifications")}
            className="p-2 rounded-xl border border-[#DFDAD0] bg-white hover:bg-[#FAF9F6] text-[#111111] transition-colors"
            aria-label="Notifikasi"
          >
            <Bell className="w-4 h-4" />
          </button>
          <button
            onClick={() => router.push("/alx")}
            className="p-1.5 rounded-full bg-[#111111] text-[#F4B728]"
            aria-label="Ekosistem ALX"
          >
            <LogoIcon className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 lg:px-8 py-6 space-y-6">
        {/* Featured Insights */}
        <Card className="bg-gradient-to-br from-[#FFF9E6] via-[#FAF6E8] to-white border border-[#E8D7A5] rounded-2xl p-6 lg:p-8 shadow-sm">
          <Badge className="bg-[#F4B728] text-[#111111] hover:bg-[#F4B728] font-bold text-[10px] uppercase tracking-wider px-3 py-1 mb-3">
            LIVE MARKET INTELLIGENCE
          </Badge>
          <h2 className="font-serif font-bold text-2xl lg:text-3xl text-[#111111] tracking-tight leading-snug">
            Ringkasan Likuiditas &amp; Utilitas Ekosistem ALX
          </h2>
          <p className="text-xs sm:text-sm text-[#555555] mt-2 max-w-2xl leading-relaxed">
            Pantau pergerakan pasar kripto real-time, kedalaman likuiditas, serta strategi imbal hasil riil langsung dari node AliBank tanpa data simulasi.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button
              onClick={() => router.push("/alx")}
              className="bg-[#111111] hover:bg-[#222222] text-white rounded-xl px-5 h-11 text-xs font-semibold uppercase tracking-wider"
            >
              Pelajari Ekosistem ALX
            </Button>
            <Button
              variant="outline"
              onClick={() => router.push("/crypto")}
              className="bg-white border-[#DFDAD0] hover:bg-[#FAF9F6] text-[#111111] rounded-xl px-5 h-11 text-xs font-semibold uppercase tracking-wider"
            >
              Buka Bursa Pasar
            </Button>
          </div>
        </Card>

        {/* Tabs */}
        <Tabs defaultValue="signals" className="w-full space-y-6">
          <div className="flex justify-center">
            <TabsList className="bg-white border border-[#DFDAD0] p-1 rounded-full h-11 shadow-sm">
              <TabsTrigger
                value="signals"
                className="rounded-full px-6 text-xs font-semibold uppercase tracking-wider text-[#555555] data-[state=active]:bg-[#111111] data-[state=active]:text-white"
              >
                Signals
              </TabsTrigger>
              <TabsTrigger
                value="strategies"
                className="rounded-full px-6 text-xs font-semibold uppercase tracking-wider text-[#555555] data-[state=active]:bg-[#111111] data-[state=active]:text-white"
              >
                Yield &amp; Vault
              </TabsTrigger>
              <TabsTrigger
                value="feed"
                className="rounded-full px-6 text-xs font-semibold uppercase tracking-wider text-[#555555] data-[state=active]:bg-[#111111] data-[state=active]:text-white"
              >
                Market Feed
              </TabsTrigger>
            </TabsList>
          </div>

          {/* TAB 1: LIVE SIGNALS */}
          <TabsContent value="signals" className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-widest text-[#111111]">
                Live Market Signals ({signals.length})
              </h3>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                <Activity className="w-3.5 h-3.5" />
                {lastUpdated ? `LIVE ${lastUpdated}` : "SINKRONISASI..."}
              </span>
            </div>

            {signals.length === 0 ? (
              <Card className="bg-white border border-[#DFDAD0] rounded-2xl p-8 text-center">
                <p className="text-sm text-[#555555]">
                  {isLoading ? "Memuat data pasar real-time..." : "Menunggu pembaruan feed pasar. Klik tombol muat ulang di kanan atas."}
                </p>
              </Card>
            ) : (
              <div className="space-y-3">
                {signals.map((sig) => {
                  const isBullish = sig.direction === "BULLISH";
                  return (
                    <Card
                      key={sig.id}
                      onClick={() => router.push(`/crypto/market/${sig.coinId}`)}
                      className="bg-white border border-[#DFDAD0] hover:border-[#F4B728] rounded-2xl p-5 cursor-pointer transition-all shadow-sm"
                    >
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              "w-10 h-10 rounded-xl flex items-center justify-center border",
                              isBullish
                                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                : "bg-rose-50 border-rose-200 text-rose-700"
                            )}
                          >
                            {isBullish ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
                          </div>
                          <div>
                            <p className="font-bold text-base text-[#111111]">{sig.pair}</p>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#666666]">
                              LIVE FEED • {sig.source}
                            </p>
                          </div>
                        </div>
                        <Badge
                          className={cn(
                            "font-bold text-[10px] uppercase tracking-wider px-3 py-1 border-none",
                            isBullish
                              ? "bg-emerald-600 text-white hover:bg-emerald-600"
                              : "bg-rose-600 text-white hover:bg-rose-600"
                          )}
                        >
                          {sig.direction}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-4 py-3 border-y border-[#EFECE6] text-center">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#666666] mb-1">
                            Harga Saat Ini
                          </p>
                          <p className="font-bold text-sm sm:text-base text-[#111111]">
                            ${formatPrice(sig.price)}
                          </p>
                        </div>
                        <div className="border-x border-[#EFECE6] px-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#666666] mb-1">
                            Target Referensi
                          </p>
                          <p className={cn("font-bold text-sm sm:text-base", isBullish ? "text-emerald-700" : "text-rose-700")}>
                            ${formatPrice(sig.target)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#666666] mb-1">
                            Perubahan 24j
                          </p>
                          <p className={cn("font-bold text-sm sm:text-base", isBullish ? "text-emerald-700" : "text-rose-700")}>
                            {sig.change24h >= 0 ? "+" : ""}
                            {sig.change24h.toFixed(2)}%
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between text-xs text-[#555555]">
                        <span>
                          Stop Loss Referensi: <strong className="text-[#111111]">${formatPrice(sig.stopLoss)}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#111111]">
                          Buka Pasar <ChevronRight className="w-4 h-4" />
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* TAB 2: REAL INSTITUTIONAL YIELD & VAULT STRATEGIES */}
          <TabsContent value="strategies" className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-widest text-[#111111]">
                Produk Yield &amp; Staking Riil AliBank
              </h3>
              <Badge className="bg-[#FAF6E8] text-[#9A6700] border border-[#E8D7A5] text-[10px] uppercase">
                ON-CHAIN &amp; LEDGER RIIL
              </Badge>
            </div>

            <div className="space-y-3">
              {INSTITUTIONAL_STRATEGIES.map((st) => {
                const Icon = st.icon;
                return (
                  <Card
                    key={st.id}
                    className="bg-white border border-[#DFDAD0] hover:border-[#F4B728] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all shadow-sm"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-xl bg-[#FAF6E8] border border-[#E8D7A5] flex items-center justify-center text-[#9A6700] shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="font-bold text-base text-[#111111]">{st.title}</p>
                        <p className="text-xs text-[#666666] mt-0.5">{st.subtitle}</p>
                      </div>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2">
                      <span className="font-bold text-base text-emerald-700">{st.yieldLabel}</span>
                      <Button
                        size="sm"
                        onClick={() => router.push(st.href)}
                        className="bg-[#111111] hover:bg-[#222222] text-white rounded-xl text-xs font-semibold px-4"
                      >
                        {st.cta}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>

            {/* Institutional CTA Card (High Contrast) */}
            <Card className="bg-[#111111] text-white border border-[#2A2A2A] rounded-2xl p-6 sm:p-8 text-center space-y-3 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#F4B728]/15 border border-[#F4B728]/40 flex items-center justify-center mx-auto">
                <Award className="w-6 h-6 text-[#F4B728]" />
              </div>
              <h4 className="font-serif font-bold text-xl text-white">Program Institutional &amp; KYC Terverifikasi</h4>
              <p className="text-xs sm:text-sm text-white/75 max-w-lg mx-auto leading-relaxed">
                Lengkapi verifikasi KYC untuk membuka batas kliring lebih tinggi, akses Web3 Vault penuh, dan layanan perbankan institusional AliBank.
              </p>
              <div className="pt-2">
                <Button
                  onClick={() => router.push("/settings/kyc")}
                  className="bg-[#F4B728] hover:bg-[#E0A61F] text-[#111111] font-bold rounded-xl px-6 h-11 text-xs uppercase tracking-wider"
                >
                  Cek Status Verifikasi KYC
                </Button>
              </div>
            </Card>
          </TabsContent>

          {/* TAB 3: LIVE MARKET FEED (GENERATED FROM REAL LIVE TICKERS) */}
          <TabsContent value="feed" className="space-y-4">
            <Card className="bg-white border border-[#DFDAD0] rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#111111] text-[#F4B728] flex items-center justify-center">
                    <LogoIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-sm text-[#111111]">ALIBANK LIVE MARKET NODE</p>
                    <p className="text-[10px] text-[#666666] uppercase">
                      {lastUpdated ? `DIPERBARUI ${lastUpdated}` : "REAL-TIME"}
                    </p>
                  </div>
                </div>
                <Badge className="bg-[#FAF6E8] text-[#9A6700] border border-[#E8D7A5] text-[10px]">
                  LIVE TELEMETRY
                </Badge>
              </div>
              <p className="text-sm text-[#222222] leading-relaxed">
                {topMover
                  ? `Pergerakan tertinggi 24 jam tercatat pada ${topMover.pair} di harga $${formatPrice(topMover.price)} (${topMover.change24h >= 0 ? "+" : ""}${topMover.change24h.toFixed(2)}%) dengan rentang 24 jam $${formatPrice(topMover.low24h)} – $${formatPrice(topMover.high24h)}.`
                  : "Node market AliBank terhubung langsung ke likuiditas bursa global (OKX/Bybit) dan pool on-chain Polygon untuk memastikan harga spot selalu riil."}
              </p>
              <div className="flex items-center justify-between pt-3 border-t border-[#EFECE6] text-xs text-[#555555]">
                <div className="flex items-center gap-4">
                  <button
                    onClick={() =>
                      handleShare(
                        "AliBank Live Market Node",
                        topMover ? `${topMover.pair} $${formatPrice(topMover.price)} (${topMover.change24h.toFixed(2)}%)` : "Live Market Feed"
                      )
                    }
                    className="inline-flex items-center gap-1.5 hover:text-[#111111] font-medium"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Bagikan
                  </button>
                  <button
                    onClick={() => router.push(topMover ? `/crypto/market/${topMover.coinId}` : "/crypto")}
                    className="inline-flex items-center gap-1.5 hover:text-[#111111] font-medium"
                  >
                    Lihat Grafik <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  onClick={() => toggleBookmark("live-telemetry")}
                  className={cn(
                    "p-1.5 rounded-lg transition-colors",
                    bookmarkedIds["live-telemetry"] ? "text-[#9A6700] bg-[#FAF6E8]" : "text-[#666666] hover:text-[#111111]"
                  )}
                  aria-label="Simpan"
                >
                  <Bookmark className="w-4 h-4" />
                </button>
              </div>
            </Card>

            {signals.slice(0, 3).map((sig) => (
              <Card key={`feed-${sig.id}`} className="bg-white border border-[#DFDAD0] rounded-2xl p-5 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-sm text-[#111111]">Snapshot {sig.pair}</p>
                  <Badge
                    className={cn(
                      "text-[10px] font-bold border-none",
                      sig.direction === "BULLISH" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                    )}
                  >
                    {sig.change24h >= 0 ? "+" : ""}
                    {sig.change24h.toFixed(2)}% (24j)
                  </Badge>
                </div>
                <p className="text-sm text-[#333333] leading-relaxed">
                  Harga spot terkini <strong>${formatPrice(sig.price)}</strong> dengan tertinggi 24 jam{" "}
                  <strong>${formatPrice(sig.high24h)}</strong> dan terendah 24 jam{" "}
                  <strong>${formatPrice(sig.low24h)}</strong> (sumber: {sig.source}).
                </p>
                <div className="flex items-center justify-between pt-3 border-t border-[#EFECE6] text-xs text-[#555555]">
                  <button
                    onClick={() => handleShare(`Snapshot ${sig.pair}`, `Harga $${formatPrice(sig.price)} (${sig.change24h.toFixed(2)}%)`)}
                    className="inline-flex items-center gap-1.5 hover:text-[#111111] font-medium"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Bagikan
                  </button>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => router.push(`/crypto/market/${sig.coinId}`)}
                      className="font-semibold text-[#111111] hover:underline"
                    >
                      Buka Terminal
                    </button>
                    <button
                      onClick={() => toggleBookmark(sig.id)}
                      className={cn(
                        "p-1.5 rounded-lg transition-colors",
                        bookmarkedIds[sig.id] ? "text-[#9A6700] bg-[#FAF6E8]" : "text-[#666666] hover:text-[#111111]"
                      )}
                      aria-label="Simpan"
                    >
                      <Bookmark className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </Card>
            ))}
          </TabsContent>
        </Tabs>

        {/* Disclaimer */}
        <div className="p-4 rounded-2xl bg-white border border-[#DFDAD0] flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#9A6700] shrink-0 mt-0.5" />
          <p className="text-xs text-[#555555] leading-relaxed">
            Seluruh data harga dan metrik pada Alpha Hub ditarik langsung dari feed pasar real-time tanpa angka simulasi. Perdagangan aset digital memiliki risiko volatilitas; lakukan riset mandiri sebelum mengambil keputusan transaksi.
          </p>
        </div>
      </main>
    </div>
  );
}
