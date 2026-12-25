"use client";

import { useParams, useRouter } from "next/navigation";
import { useState, useEffect, useMemo, useRef } from "react";
import { 
  ArrowLeft, 
  TrendingUp, 
  TrendingDown, 
  Timer, 
  Zap, 
  ShieldCheck, 
  History,
  Activity,
  ChevronDown,
  Loader2,
  Trophy,
  Skull,
  Coins,
  Wallet,
  User,
  Plus,
  Minus,
  Settings2,
  LineChart,
  Clock,
  LayoutGrid,
  HelpCircle,
  ShoppingBag,
  ArrowRightLeft,
  Bitcoin,
  Cpu
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { 
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { 
  XAxis, 
  YAxis, 
  ResponsiveContainer, 
  Tooltip,
  Cell,
  ReferenceLine,
  ComposedChart,
  Bar,
  Line,
  CartesianGrid
} from "recharts";
import { useUser, useDoc, useFirestore, useMemoFirebase } from "@/firebase";
import { doc, updateDoc, increment, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { LogoIcon } from "@/components/ui/logo";
import { ALX_PRICE_USD_FALLBACK, IDR_RATE_FALLBACK } from "@/lib/currency";
import { sendClientNotification } from "@/lib/notifications-client";

const ALX_PRICE_USD = ALX_PRICE_USD_FALLBACK;
const USDT_IDR_RATE = IDR_RATE_FALLBACK;
const ALX_PRICE_IDR = ALX_PRICE_USD * USDT_IDR_RATE; // fallback ~ Rp 216.526

// Harga fallback (IDR) hanya dipakai bila ticker live belum termuat; harga live diambil saat halaman dibuka.
const DEFAULT_ASSET_PRICES: Record<string, number> = {
  IDR: 1,
  ALX: ALX_PRICE_IDR,
  USDT: USDT_IDR_RATE,
  ETH: 2420 * USDT_IDR_RATE,
  BTC: 66450 * USDT_IDR_RATE
};

export default function TradeProPage() {
  const { coinId } = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const { user } = useUser();
  const db = useFirestore();
  
  const symbol = (coinId as string).toUpperCase();
  const isAlix = symbol === 'ALX';

  const [mounted, setMounted] = useState(false);
  const [price, setPrice] = useState(0);
  const [candles, setCandles] = useState<any[]>([]);
  const [zoomLevel, setZoomLevel] = useState(40);
  const [stakeCurrency, setStakeCurrency] = useState<'IDR' | 'ALX' | 'USDT' | 'ETH' | 'BTC'>('IDR');
  const [amount, setAmount] = useState(100000);
  const [duration, setDuration] = useState(60);
  const [isTrading, setIsTrading] = useState(false);
  const [prediction, setPrediction] = useState<'high' | 'low' | null>(null);
  const [entryPrice, setEntryPrice] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);

  const userDocRef = useMemoFirebase(() => (!db || !user) ? null : doc(db, "users", user.uid), [db, user]);
  const { data: userData } = useDoc(userDocRef);

  const liquidityDocRef = useMemoFirebase(() => (!db || !user) ? null : doc(db, "system", "liquidity"), [db, user]);
  const { data: globalLiquidity } = useDoc(liquidityDocRef);

  // Harga aset live (IDR per 1 unit). Disimpan di ref agar snapshot saat order dibuka selalu memakai harga terbaru.
  const assetPricesRef = useRef<Record<string, number>>({ ...DEFAULT_ASSET_PRICES });
  // Snapshot order: stake & harga dikunci saat order dibuka sehingga tidak berubah jika UI diubah selama countdown.
  const tradeSnapshotRef = useRef<{ amount: number; currency: string; valueIdr: number; alxPriceIdr: number; prediction: 'high' | 'low' } | null>(null);

  useEffect(() => {
    const alxUsd = Number(globalLiquidity?.lastAlxPriceUsdt);
    const rate = assetPricesRef.current.USDT;
    if (alxUsd > 0 && rate > 0) assetPricesRef.current.ALX = alxUsd * rate;
  }, [globalLiquidity?.lastAlxPriceUsdt]);

  useEffect(() => {
    let cancelled = false;
    const loadPrices = async () => {
      try {
        const symbols = ["BTCUSDT", "ETHUSDT", "USDTIDRT"];
        const res = await fetch(`/api/market/ticker?symbols=${encodeURIComponent(JSON.stringify(symbols))}&t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!Array.isArray(data) || cancelled) return;
        const btc = parseFloat(data.find((d: any) => d.symbol === 'BTCUSDT')?.lastPrice);
        const eth = parseFloat(data.find((d: any) => d.symbol === 'ETHUSDT')?.lastPrice);
        const rate = parseFloat(data.find((d: any) => d.symbol === 'USDTIDRT')?.lastPrice);
        const idrPerUsd = rate > 10000 ? rate : assetPricesRef.current.USDT;
        const alxUsd = Number(globalLiquidity?.lastAlxPriceUsdt) > 0 ? Number(globalLiquidity?.lastAlxPriceUsdt) : ALX_PRICE_USD;
        assetPricesRef.current = {
          IDR: 1,
          USDT: idrPerUsd,
          ALX: alxUsd * idrPerUsd,
          BTC: (btc > 0 ? btc : 66450) * idrPerUsd,
          ETH: (eth > 0 ? eth : 2420) * idrPerUsd,
        };
      } catch {}
    };
    loadPrices();
    const id = setInterval(loadPrices, 20000);
    return () => { cancelled = true; clearInterval(id); };
  }, [globalLiquidity?.lastAlxPriceUsdt]);

  const visibleCandles = useMemo(() => {
    return candles.slice(-zoomLevel);
  }, [candles, zoomLevel]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    const marketSymbol = symbol === 'USDT' ? 'USDTIDRT' : `${symbol}USDT`;

    const loadRealMarket = async () => {
      try {
        const [kRes, tRes] = await Promise.all([
          fetch(`/api/market/klines?symbol=${encodeURIComponent(marketSymbol)}&interval=1m&limit=80`, { cache: 'no-store' }),
          fetch(`/api/market/ticker?symbol=${encodeURIComponent(marketSymbol)}`, { cache: 'no-store' }),
        ]);
        if (!cancelled && tRes.ok) {
          const tj = await tRes.json();
          const lp = parseFloat(tj?.lastPrice || '0');
          if (lp > 0) setPrice(lp);
        }
        if (!cancelled && kRes.ok) {
          const kj = await kRes.json();
          if (Array.isArray(kj) && kj.length > 0) {
            const parsed = kj.map((k: any) => {
              const tMs = Array.isArray(k) ? Number(k[0]) : Number(k.openTime || k.time || Date.now());
              const open = parseFloat(Array.isArray(k) ? k[1] : k.open) || 0;
              const high = parseFloat(Array.isArray(k) ? k[2] : k.high) || open;
              const low = parseFloat(Array.isArray(k) ? k[3] : k.low) || open;
              const close = parseFloat(Array.isArray(k) ? k[4] : k.close) || open;
              const timeStr = new Date(tMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
              return {
                time: timeStr,
                open,
                close,
                high,
                low,
                isUp: close >= open,
                body: [Math.min(open, close), Math.max(open, close)],
                wick: [low, high],
              };
            });
            setCandles(parsed);
            const latestClose = parsed[parsed.length - 1]?.close;
            if (latestClose > 0) setPrice(latestClose);
          }
        }
      } catch {}
    };

    loadRealMarket();
    const timer = setInterval(loadRealMarket, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [mounted, symbol]);

  useEffect(() => {
    if (isTrading && timeLeft > 0) {
      const timer = setTimeout(() => setTimeLeft(prev => prev - 1), 1000);
      return () => clearTimeout(timer);
    } else if (isTrading && timeLeft === 0) {
      finishTrade();
    }
  }, [isTrading, timeLeft]);

  const handleZoom = (type: 'in' | 'out') => {
    setZoomLevel(prev => {
      if (type === 'in') return Math.max(10, prev - 5);
      return Math.min(150, prev + 10);
    });
  };

  const startTrade = async (type: 'high' | 'low') => {
    if (isTrading || !userDocRef || !userData || !db) return;

    let balance = 0;
    if (stakeCurrency === 'IDR') balance = userData.totalBalance || 0;
    else balance = userData.cryptoBalances?.[stakeCurrency] || 0;

    if (balance < amount) {
      toast({ variant: "destructive", title: "Saldo Tidak Cukup", description: `Saldo ${stakeCurrency} Anda tidak mencukupi.` });
      return;
    }

    const balanceKey = stakeCurrency === 'IDR' ? "totalBalance" : `cryptoBalances.${stakeCurrency}`;
    updateDoc(userDocRef, { [balanceKey]: increment(-amount) });

    const liquidityRef = doc(db, "system", "liquidity");
    const stakePriceIdr = assetPricesRef.current[stakeCurrency] ?? DEFAULT_ASSET_PRICES[stakeCurrency];
    const amountInIdr = amount * stakePriceIdr;
    tradeSnapshotRef.current = {
      amount,
      currency: stakeCurrency,
      valueIdr: amountInIdr,
      alxPriceIdr: assetPricesRef.current.ALX ?? ALX_PRICE_IDR,
      prediction: type,
    };
    updateDoc(liquidityRef, { 
      totalFiatInjected: increment(amountInIdr),
      tradeXGrossVolumeIdr: increment(amountInIdr) 
    });

    setPrediction(type);
    setEntryPrice(price);
    setIsTrading(true);
    setTimeLeft(duration);
    toast({ title: "Order Berhasil", description: `Prediksi ${type.toUpperCase()} sebesar ${amount} ${stakeCurrency}` });
  };

  const finishTrade = async () => {
    const snap = tradeSnapshotRef.current;
    if (!entryPrice || !userDocRef || !user || !db || !snap) return;
    tradeSnapshotRef.current = null;
    const isWin = snap.prediction === 'high' ? price > entryPrice : price < entryPrice;
    
    // Semua nominal memakai snapshot saat order dibuka (bukan state UI saat ini)
    const stakeAmount = snap.amount;
    const stakeCur = snap.currency;
    const amountInIdr = snap.valueIdr;
    const rewardInAlx = isWin && snap.alxPriceIdr > 0 && Number.isFinite(snap.alxPriceIdr) ? (amountInIdr * 1.9) / snap.alxPriceIdr : 0;

    const globalAuditRef = collection(db, "system", "audit", "global_transactions");

    if (isWin) {
      updateDoc(userDocRef, { "cryptoBalances.ALX": increment(rewardInAlx) });
      
      // LOG KEMENANGAN KE AUDIT GLOBAL
      addDoc(globalAuditRef, {
        id: `TRADEX-WIN-${Date.now()}`,
        category: "Trade-X Win",
        amountIdr: amountInIdr * 1.9,
        cryptoAmount: rewardInAlx,
        cryptoCurrency: "ALX",
        status: "success",
        timestamp: serverTimestamp(),
        description: `User Win: Trade-X high yield payout for ${userData?.name}.`,
        userEmail: user.email
      });

      sendClientNotification(user.uid, {
        title: "🏆 Trade-X Profit!",
        message: `Kemenangan Trade-X ${symbol}: +${rewardInAlx.toFixed(6)} ALX telah dikreditkan ke dompet Anda.`,
        type: "success",
        category: "marketing",
        cryptoAmount: rewardInAlx,
        cryptoCurrency: "ALX",
        actionUrl: `/crypto/trade-pro/${symbol}`,
      });
    } else {
      // LOG KEKALAHAN KE AUDIT GLOBAL (BANK PROFIT)
      addDoc(globalAuditRef, {
        id: `TRADEX-CAPTURE-${Date.now()}`,
        category: "Trade-X Capture",
        amountIdr: amountInIdr,
        cryptoAmount: stakeCur !== 'IDR' ? stakeAmount : 0,
        cryptoCurrency: stakeCur,
        status: "success",
        timestamp: serverTimestamp(),
        description: `Bank Profit: Trade-X Loss capture from ${userData?.name}.`,
        userEmail: user.email
      });
    }

    addDoc(collection(db, "users", user.uid, "transactions"), {
      date: new Date().toISOString(),
      description: `Trade-X: ${snap.prediction.toUpperCase()} ${symbol} (Stake ${stakeCur})`,
      category: "Trade-X",
      stakeAmount: stakeAmount,
      stakeCurrency: stakeCur,
      rewardAlx: rewardInAlx,
      status: isWin ? "WIN" : "LOSS",
      type: "expense",
      timestamp: serverTimestamp()
    });

    setIsTrading(false);
    setPrediction(null);
    setEntryPrice(null);
    toast({
      variant: isWin ? "default" : "destructive",
      title: isWin ? "PROFIT!" : "LOSS",
      description: isWin ? `Dapatkan ${rewardInAlx.toFixed(6)} ALX` : "Coba lagi strategi Anda."
    });
  };

  const currentFormattedPrice = price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (!mounted) return null;

  return (
    <div className="min-h-screen lg:h-screen bg-[#FAF9F6] text-[#111111] flex flex-col font-body overflow-hidden">
      <header className="px-4 h-16 flex items-center justify-between bg-white border-b border-[#DFDAD0] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#FAF9F6] border border-[#EAE6DF] flex items-center justify-center relative cursor-pointer active:scale-95 transition-transform" onClick={() => router.push('/profile')}>
            <User className="w-5 h-5 text-[#666666]" />
            <div className="absolute -top-1 -right-1 w-4 h-4 bg-green-500 rounded-full border-2 border-white flex items-center justify-center text-[8px] font-semibold text-white">7</div>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5 cursor-pointer group" onClick={() => router.push('/')}>
              <span className="text-sm font-semibold tracking-tight uppercase text-[#111111]">
                {stakeCurrency === 'IDR' ? `Rp ${(userData?.totalBalance ?? 0).toLocaleString()}` : `${(userData?.cryptoBalances?.[stakeCurrency] ?? 0).toFixed(6)} ${stakeCurrency}`}
              </span>
              <ChevronDown className="w-3 h-3 text-[#777777] group-hover:text-primary transition-colors" />
            </div>
            <span className="text-[8px] font-bold text-[#888888] uppercase tracking-widest leading-none">{stakeCurrency} Akun Anda</span>
          </div>
        </div>
        <button onClick={() => router.push('/topup')} className="w-10 h-10 bg-[#26A69A] rounded-xl flex items-center justify-center shadow-lg shadow-green-500/20 active:scale-95 transition-transform">
          <Wallet className="w-5 h-5 text-white" />
        </button>
      </header>

      <div className="px-4 h-12 flex items-center justify-between bg-[#FAF9F6] shrink-0 border-b border-[#EAE6DF]">
        <div className="flex items-center gap-2 bg-[#FAF9F6] border border-[#EAE6DF] px-3 py-1.5 rounded-lg border border-white/5 cursor-pointer active:bg-[#F3EFE8] transition-colors">
          <div className="w-5 h-5 rounded bg-primary flex items-center justify-center p-1">
            <LogoIcon className="text-black" />
          </div>
          <span className="text-xs font-semibold uppercase tracking-tight">{symbol} Index - <span className="text-green-500">90%</span></span>
          <ChevronDown className="w-3 h-3 text-[#777777]" />
        </div>
        <div className="flex items-center gap-4">
          <Settings2 className="w-4 h-4 text-[#666666]" />
          <div className="text-[10px] font-semibold bg-[#F3EFE8] px-2 py-1 rounded text-[#111111]">1m Live</div>
          <Activity className="w-4 h-4 text-[#666666]" />
        </div>
      </div>

      <main className="flex-1 relative overflow-hidden flex flex-col bg-white">
        <div className="flex-1 relative">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={visibleCandles} margin={{ top: 20, right: 0, bottom: 20, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={true} horizontal={true} stroke="rgba(17,17,17,0.06)" />
              <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{fontSize: 9, fill: '#666666'}} minTickGap={30} />
              <YAxis domain={['auto', 'auto']} orientation="right" axisLine={false} tickLine={false} tick={{fontSize: 9, fill: '#666666'}} />
              <Tooltip content={() => null} />
              <ReferenceLine y={price} stroke="rgba(17,17,17,0.25)" strokeDasharray="2 2" isFront />
              <Bar dataKey="body" isAnimationActive={false} barSize={zoomLevel > 60 ? 4 : 8}>
                {visibleCandles.map((entry, index) => (
                  <Cell key={`body-${index}`} fill={entry.isUp ? "#26A69A" : "#EF5350"} />
                ))}
              </Bar>
              <Bar dataKey="wick" isAnimationActive={false} barSize={1}>
                {visibleCandles.map((entry, index) => (
                  <Cell key={`wick-${index}`} fill={entry.isUp ? "#26A69A" : "#EF5350"} />
                ))}
              </Bar>
              {entryPrice && visibleCandles.some(c => c.time === visibleCandles[visibleCandles.length-1].time) && (
                <ReferenceLine y={entryPrice} stroke="#FCD535" strokeDasharray="3 3" label={{ position: 'left', value: 'ENTRY', fill: '#FCD535', fontSize: 8, fontWeight: 'bold' }} />
              )}
            </ComposedChart>
          </ResponsiveContainer>

          <div className="absolute right-0 top-0 bottom-0 pointer-events-none flex flex-col justify-center pr-1">
             <div className="bg-[#111111] text-white px-2.5 py-1 rounded-l-md font-semibold text-[10px] shadow-xl z-30">{currentFormattedPrice}</div>
          </div>

          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex gap-1 bg-white/95 backdrop-blur p-1 rounded-xl border border-[#DFDAD0] shadow-sm z-20">
            <button onClick={() => handleZoom('out')} className="w-10 h-10 flex items-center justify-center hover:bg-[#F3EFE8] rounded active:scale-90 transition-transform"><Minus className="w-4 h-4 text-[#666666]" /></button>
            <div className="w-px h-4 bg-[#F3EFE8] self-center" />
            <button onClick={() => handleZoom('in')} className="w-10 h-10 flex items-center justify-center hover:bg-[#F3EFE8] rounded active:scale-90 transition-transform"><Plus className="w-4 h-4 text-[#666666]" /></button>
          </div>
        </div>

        <div className="h-8 bg-[#FAF9F6] border-t border-[#DFDAD0] px-4 flex items-center justify-between shrink-0">
           <span className="text-[9px] font-semibold uppercase tracking-widest text-[#888888]">Fixed Time mode</span>
           <div className="flex items-center gap-1">
              <span className="text-[9px] font-bold text-[#888888] uppercase">Profit:</span>
              <span className="text-[10px] font-semibold text-green-500">Yield 90% (Reward ALX)</span>
              <HelpCircle className="w-3 h-3 text-[#999999]" />
           </div>
        </div>

        <div className="bg-white p-4 sm:p-6 space-y-4 border-t border-[#DFDAD0] shrink-0">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-[#FAF9F6] rounded-xl p-1 flex items-center justify-between border border-[#DFDAD0] h-14">
              <button onClick={() => setDuration(Math.max(5, duration - 15))} className="w-10 h-full flex items-center justify-center hover:bg-[#FAF9F6] border border-[#EAE6DF] rounded-lg transition-colors"><Minus className="w-4 h-4 text-[#777777]" /></button>
              <div className="flex-1 text-center">
                <p className="text-base font-semibold">{duration >= 60 ? `${duration/60} min` : `${duration} s`}</p>
              </div>
              <button onClick={() => setDuration(duration + 15)} className="w-10 h-full flex items-center justify-center hover:bg-[#FAF9F6] border border-[#EAE6DF] rounded-lg transition-colors"><Plus className="w-4 h-4 text-[#777777]" /></button>
            </div>

            <div className="bg-[#FAF9F6] rounded-xl p-1 flex items-center justify-between border border-[#DFDAD0] h-14 relative">
              <button onClick={() => setAmount(prev => Math.max(0, prev - (stakeCurrency === 'IDR' ? 50000 : 0.001)))} className="w-8 h-full flex items-center justify-center hover:bg-[#FAF9F6] border border-[#EAE6DF] rounded-lg transition-colors"><Minus className="w-3 h-3 text-[#777777]" /></button>
              
              <div className="flex-1 text-center flex flex-col items-center justify-center overflow-hidden">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="flex items-center gap-1 text-[8px] font-semibold uppercase leading-none text-primary hover:text-primary/80 transition-colors mb-1">
                      {stakeCurrency} <ChevronDown className="w-2 h-2" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="bg-white border-[#DFDAD0] text-[#111111] rounded-xl">
                    {(['IDR', 'ALX', 'USDT', 'ETH', 'BTC'] as const).map((curr) => (
                      <DropdownMenuItem key={curr} onClick={() => { setStakeCurrency(curr); setAmount(curr === 'IDR' ? 100000 : 0.01); }} className="font-semibold text-[10px] uppercase focus:bg-primary/20">
                        {curr}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                
                <input 
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent text-center text-sm font-semibold outline-none border-none p-0 focus:ring-0 appearance-none text-[#111111]"
                />
              </div>

              <button onClick={() => setAmount(prev => prev + (stakeCurrency === 'IDR' ? 50000 : 0.001))} className="w-8 h-full flex items-center justify-center hover:bg-[#FAF9F6] border border-[#EAE6DF] rounded-lg transition-colors"><Plus className="w-3 h-3 text-[#777777]" /></button>
            </div>
          </div>

          <div className="flex gap-3 h-16">
            <button 
              onClick={() => startTrade('low')}
              disabled={isTrading}
              className={cn(
                "flex-1 rounded-2xl bg-[#EF5350] hover:bg-[#D32F2F] active:scale-95 transition-all flex items-center justify-between px-4 shadow-xl",
                isTrading && "opacity-50 grayscale"
              )}
            >
              <div className="text-left">
                <span className="text-[11px] font-semibold uppercase tracking-tight block leading-none">Down</span>
                <p className="text-[8px] font-bold text-white/85 uppercase mt-1">Turun</p>
              </div>
              <TrendingDown className="w-6 h-6" />
            </button>

            <button className="w-20 h-full bg-[#FAF9F6] rounded-2xl border border-[#DFDAD0] flex items-center justify-center active:scale-95 transition-transform shadow-inner">
              {isTrading ? (
                <div className="flex flex-col items-center">
                  <span className="text-primary font-semibold text-lg leading-none">{timeLeft}</span>
                  <span className="text-[7px] text-[#999999] font-bold uppercase mt-0.5">SEC</span>
                </div>
              ) : <Clock className="w-6 h-6 text-[#777777]" />}
            </button>

            <button 
              onClick={() => startTrade('high')}
              disabled={isTrading}
              className={cn(
                "flex-1 rounded-2xl bg-[#26A69A] hover:bg-[#00897B] active:scale-95 transition-all flex items-center justify-between px-4 shadow-xl",
                isTrading && "opacity-50 grayscale"
              )}
            >
              <div className="text-left">
                <span className="text-[11px] font-semibold uppercase tracking-tight block leading-none">Up</span>
                <p className="text-[8px] font-bold text-white/85 uppercase mt-1">Naik</p>
              </div>
              <TrendingUp className="w-6 h-6" />
            </button>
          </div>
        </div>
      </main>

      <footer className="h-16 bg-[#FAF9F6] border-t border-[#DFDAD0] flex items-center justify-around shrink-0 px-2 pb-safe">
        <button className="flex flex-col items-center gap-1 group w-full" onClick={() => router.push('/')}>
          <LayoutGrid className="w-5 h-5" />
          <span className="text-[8px] font-semibold uppercase text-primary">Beranda</span>
        </button>
        <button className="flex flex-col items-center gap-1 opacity-40 hover:opacity-100 transition-opacity w-full" onClick={() => router.push('/crypto')}>
          <ArrowRightLeft className="w-5 h-5" />
          <span className="text-[8px] font-semibold uppercase">Pasar</span>
        </button>
        <button className="flex flex-col items-center gap-1 opacity-40 hover:opacity-100 transition-opacity w-full">
          <ShoppingBag className="w-5 h-5" />
          <span className="text-[8px] font-semibold uppercase">Perdagangan</span>
        </button>
        <button className="flex flex-col items-center gap-1 opacity-40 hover:opacity-100 transition-opacity w-full">
          <Trophy className="w-5 h-5" />
          <span className="text-[8px] font-semibold uppercase">Futures</span>
        </button>
        <button className="flex flex-col items-center gap-1 opacity-40 hover:opacity-100 transition-opacity w-full">
          <HelpCircle className="w-5 h-5" />
          <span className="text-[8px] font-semibold uppercase">Aset</span>
        </button>
      </footer>
    </div>
  );
}