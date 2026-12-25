"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Fuel,
  ShieldCheck,
  Cpu,
  RefreshCw,
  Coins,
  Layers,
  ArrowUpRight,
  Circle,
  Mountain,
  Activity,
  AlertCircle,
  Zap,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { LogoIcon } from "@/components/ui/logo";
import { useRouter } from "next/navigation";

const NETWORKS = [
  { id: "1", name: "Ethereum", symbol: "ETH", color: "text-blue-600", icon: Cpu },
  { id: "137", name: "Polygon", symbol: "POL", color: "text-purple-600", icon: Zap },
  { id: "56", name: "BNB Chain", symbol: "BNB", color: "text-amber-600", icon: Coins },
  { id: "42161", name: "Arbitrum", symbol: "ETH", color: "text-indigo-600", icon: Layers },
  { id: "10", name: "Optimism", symbol: "ETH", color: "text-red-600", icon: ArrowUpRight },
  { id: "8453", name: "Base", symbol: "ETH", color: "text-blue-500", icon: Circle },
  { id: "43114", name: "Avalanche", symbol: "AVAX", color: "text-rose-600", icon: Mountain },
  { id: "59144", name: "Linea", symbol: "ETH", color: "text-slate-900", icon: Activity },
];

function fmtGwei(raw: any, compact: boolean = false): string {
  const n = parseFloat(String(raw ?? "0"));
  if (!Number.isFinite(n) || n <= 0) return "0.00";
  if (compact) {
    if (n < 1) return n.toFixed(2);
    if (n < 10) return n.toFixed(1);
    return Math.round(n).toString();
  }
  if (n < 1) return n.toFixed(4);
  if (n < 10) return n.toFixed(3);
  return n.toFixed(2);
}

export function GasStation() {
  const router = useRouter();
  const [selectedNetwork, setSelectedNetwork] = useState(NETWORKS[0]);
  const [isEip1559, setIsEip1559] = useState(true);
  const [gasData, setGasData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);

  const fetchGasPrices = useCallback(async () => {
    setIsError(false);
    try {
      const res = await fetch(`/api/network/gas?networkId=${selectedNetwork.id}&t=${Date.now()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });

      if (!res.ok) throw new Error("API Unreachable");
      const data = await res.json();

      if (data && !data.error && (data.medium || data.standard || data.estimatedBaseFee)) {
        setGasData(data);
        setIsLoading(false);
      } else {
        setIsError(true);
        setIsLoading(false);
      }
    } catch (e) {
      console.warn("[Gas Terminal] Sync failed:", e);
      setIsError(true);
      setIsLoading(false);
    }
  }, [selectedNetwork.id]);

  useEffect(() => {
    fetchGasPrices();
    const interval = setInterval(fetchGasPrices, 30000);
    return () => clearInterval(interval);
  }, [fetchGasPrices]);

  const fastTier = gasData?.high || gasData?.fast;
  const stdTier = gasData?.medium || gasData?.standard;
  const ecoTier = gasData?.low || gasData?.safeLow;

  const badgeRaw = isEip1559
    ? stdTier?.suggestedMaxFeePerGas || gasData?.estimatedBaseFee
    : gasData?.estimatedBaseFee;
  const displayGas = fmtGwei(badgeRaw, true);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAF9F6] hover:bg-white transition-all group active:scale-95 border border-[#DFDAD0] shadow-sm cursor-pointer"
        >
          <div className="w-5 h-5 flex items-center justify-center relative">
            <Fuel
              className={cn(
                "w-4 h-4 transition-colors",
                isError ? "text-rose-500" : "text-[#555555] group-hover:text-[#111111]"
              )}
            />
            <div
              className={cn(
                "absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full border border-white flex items-center justify-center p-0.5 shadow-sm",
                selectedNetwork.color.replace("text-", "bg-")
              )}
            >
              <selectedNetwork.icon className="text-white w-[80%] h-[80%]" />
            </div>
          </div>
          <span
            className={cn(
              "text-[11px] font-mono font-semibold",
              isError ? "text-rose-600" : "text-[#111111]"
            )}
          >
            {isLoading ? "..." : isError ? "OFF" : `${displayGas} GWEI`}
          </span>
        </button>
      </PopoverTrigger>

      <PopoverContent
        className="w-[360px] rounded-2xl p-6 bg-white border border-[#DFDAD0] shadow-2xl z-[100]"
        align="end"
        sideOffset={12}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <h3 className="font-serif text-base font-bold text-[#111111] tracking-tight">
                Gas Terminal Pro
              </h3>
              <p className="text-[10px] font-mono text-[#666666] uppercase tracking-wider">
                {gasData?.blockNumber
                  ? `${selectedNetwork.name} • Block #${Number(gasData.blockNumber).toLocaleString()}`
                  : "Real-Time Multi-RPC Feed"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                checked={isEip1559}
                onCheckedChange={setIsEip1559}
                className="scale-75 data-[state=checked]:bg-[#F4B728]"
              />
              <span className="text-[10px] font-mono font-semibold text-[#555555] uppercase">
                EIP-1559
              </span>
            </div>
          </div>

          {/* Pemilih 8 Node Jaringan (1-klik langsung, tanpa bentrok z-index dropdown) */}
          <div className="space-y-2">
            <label className="text-[10px] font-mono font-semibold text-[#666666] uppercase tracking-wider">
              Pilih Node Jaringan
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {NETWORKS.map((net) => {
                const active = selectedNetwork.id === net.id;
                const Icon = net.icon;
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => {
                      if (net.id !== selectedNetwork.id) {
                        setSelectedNetwork(net);
                        setIsLoading(true);
                      }
                    }}
                    className={cn(
                      "flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer",
                      active
                        ? "bg-[#111111] text-white border-[#111111]"
                        : "bg-[#FAF9F6] text-[#111111] border-[#DFDAD0] hover:bg-white"
                    )}
                  >
                    <Icon className={cn("w-3.5 h-3.5 shrink-0", active ? "text-[#F4B728]" : net.color)} />
                    <span className="text-[11px] font-semibold truncate">{net.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {isError ? (
            <div className="p-5 rounded-xl bg-rose-50 border border-rose-200 text-center space-y-3">
              <AlertCircle className="w-7 h-7 text-rose-600 mx-auto" />
              <p className="text-[11px] font-semibold text-rose-700">
                Node {selectedNetwork.name} sedang sibuk
              </p>
              <Button
                onClick={() => {
                  setIsLoading(true);
                  fetchGasPrices();
                }}
                size="sm"
                variant="outline"
                className="h-8 rounded-lg text-[11px] font-semibold border-rose-200"
              >
                Hubungkan Kembali
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between bg-[#FAF9F6] px-4 py-3 rounded-xl border border-[#DFDAD0]">
                <span className="text-[10px] font-mono font-semibold text-[#666666] uppercase">
                  Base Network Fee
                </span>
                <span className="text-sm font-mono font-bold text-[#111111]">
                  {isLoading ? "..." : fmtGwei(gasData?.estimatedBaseFee)} GWEI
                </span>
              </div>

              <Card className="border-[#DFDAD0] bg-[#FAF9F6] rounded-xl p-4 shadow-none">
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#555555]">
                        {isEip1559 ? "Max Fee (EIP-1559)" : "Priority Tips (GWEI)"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsLoading(true);
                        fetchGasPrices();
                      }}
                      className="text-[#666666] hover:text-[#111111] cursor-pointer"
                      title="Refresh Gas"
                    >
                      <RefreshCw className={cn("w-3.5 h-3.5", isLoading && "animate-spin")} />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <GasPriceRow
                      label="Instant"
                      color="text-emerald-700"
                      value={
                        isLoading
                          ? "..."
                          : fmtGwei(
                              isEip1559
                                ? fastTier?.suggestedMaxFeePerGas
                                : fastTier?.suggestedMaxPriorityFeePerGas
                            )
                      }
                      desc="Konfirmasi < 15 detik"
                    />
                    <div className="h-px bg-[#DFDAD0]" />
                    <GasPriceRow
                      label="Standard"
                      color="text-[#111111]"
                      value={
                        isLoading
                          ? "..."
                          : fmtGwei(
                              isEip1559
                                ? stdTier?.suggestedMaxFeePerGas
                                : stdTier?.suggestedMaxPriorityFeePerGas
                            )
                      }
                      desc="Konfirmasi < 1 menit"
                    />
                    <div className="h-px bg-[#DFDAD0]" />
                    <GasPriceRow
                      label="Economy"
                      color="text-[#666666]"
                      value={
                        isLoading
                          ? "..."
                          : fmtGwei(
                              isEip1559
                                ? ecoTier?.suggestedMaxFeePerGas
                                : ecoTier?.suggestedMaxPriorityFeePerGas
                            )
                      }
                      desc="Konfirmasi < 5 menit"
                    />
                  </div>
                </div>
              </Card>

              <Button
                onClick={() => router.push("/crypto/convert")}
                className="w-full h-11 bg-[#111111] hover:bg-[#222222] text-white rounded-xl font-semibold text-xs tracking-wider uppercase"
              >
                Isi Saldo {selectedNetwork.symbol}
              </Button>
            </>
          )}

          <div className="flex items-center justify-center gap-2 opacity-60">
            <LogoIcon className="w-4 h-4" />
            <span className="text-[9px] font-mono uppercase tracking-[0.2em] text-[#555555]">
              AliBank Web3 V4 Infrastructure
            </span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function GasPriceRow({
  label,
  value,
  color,
  desc,
}: {
  label: string;
  value: string;
  color?: string;
  desc: string;
}) {
  return (
    <div className="flex justify-between items-center">
      <div>
        <span className={cn("text-xs font-bold", color || "text-[#111111]")}>{label}</span>
        <p className="text-[10px] text-[#666666]">{desc}</p>
      </div>
      <div className="flex items-center gap-1 font-mono">
        <span className="text-sm font-bold text-[#111111]">{value}</span>
        <span className="text-[10px] text-[#666666]">GWEI</span>
      </div>
    </div>
  );
}
