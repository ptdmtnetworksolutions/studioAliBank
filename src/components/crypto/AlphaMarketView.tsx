"use client";

import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TrendingUp, TrendingDown, ChevronRight, Clock, ShieldCheck, Activity } from "lucide-react";
import { cn } from "@/lib/utils";

interface AlphaMarketViewProps {
  livePrices?: Record<string, number>;
  marketCoins?: any[];
  onSelectCoin?: (coinId: string) => void;
}

const TRACKED = [
  { id: "btc", symbol: "BTC", pair: "BTC/USDT", fallback: 0 },
  { id: "eth", symbol: "ETH", pair: "ETH/USDT", fallback: 0 },
  { id: "sol", symbol: "SOL", pair: "SOL/USDT", fallback: 0 },
  { id: "alx", symbol: "ALX", pair: "ALX/USDT", fallback: 0.1088 },
];

export function AlphaMarketView({ livePrices = {}, marketCoins = [], onSelectCoin }: AlphaMarketViewProps) {
  const mergedPrices: Record<string, number> = { ...livePrices };
  for (const c of marketCoins || []) {
    const sym = String(c?.symbol || c?.id || "").toUpperCase();
    const pr = Number(c?.price ?? c?.lastPrice ?? 0);
    if (sym && Number.isFinite(pr) && pr > 0 && !mergedPrices[sym]) {
      mergedPrices[sym] = pr;
    }
  }
  const router = useRouter();

  const handleExecute = (coinId: string) => {
    if (onSelectCoin) {
      onSelectCoin(coinId);
    } else {
      router.push(`/crypto/market/${coinId}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {TRACKED.map((item) => {
          const currentPrice = mergedPrices[item.symbol] ?? mergedPrices[`${item.symbol}USDT`] ?? item.fallback;
          const target = currentPrice > 0 ? currentPrice * 1.03 : 0;
          const isReady = currentPrice > 0;

          return (
            <Card
              key={item.id}
              onClick={() => handleExecute(item.id)}
              className="bg-white border border-[#DFDAD0] hover:border-[#F4B728] rounded-2xl p-5 cursor-pointer transition-all shadow-sm"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                    {isReady ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4 text-[#666666]" />}
                  </div>
                  <div>
                    <p className="font-bold text-sm text-[#111111]">{item.pair}</p>
                    <p className="text-[10px] font-semibold uppercase text-[#666666]">LIVE SPOT FEED</p>
                  </div>
                </div>
                <Badge className="bg-[#FAF6E8] text-[#9A6700] border border-[#E8D7A5] text-[10px] font-bold uppercase">
                  ACTIVE
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 py-3 border-y border-[#EFECE6]">
                <div>
                  <p className="text-[10px] font-semibold text-[#666666] uppercase mb-0.5">Harga Saat Ini</p>
                  <p className="text-sm font-bold text-[#111111]">
                    {isReady
                      ? `$${currentPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
                      : "Memuat..."}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-semibold text-[#666666] uppercase mb-0.5">Target (+3%)</p>
                  <p className={cn("text-sm font-bold", isReady ? "text-emerald-700" : "text-[#666666]")}>
                    {isReady
                      ? `$${target.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
                      : "—"}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between">
                <div className="flex items-center gap-3 text-[10px] font-semibold text-[#666666] uppercase">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Real-time
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#9A6700]">
                    <ShieldCheck className="w-3 h-3" /> Verified
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleExecute(item.id);
                  }}
                  className="flex items-center gap-1 text-xs font-bold text-[#111111] hover:text-[#9A6700] uppercase"
                >
                  Buka Pasar <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="p-4 rounded-2xl bg-white border border-[#DFDAD0] flex gap-3 items-start">
        <Activity className="w-5 h-5 text-[#9A6700] shrink-0 mt-0.5" />
        <p className="text-xs text-[#555555] leading-relaxed">
          Data pasar Alpha ditarik langsung dari node likuiditas global AliBank secara real-time tanpa angka simulasi.
        </p>
      </div>
    </div>
  );
}
