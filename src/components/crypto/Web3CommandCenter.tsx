"use client";

import { useState, useEffect, useCallback } from "react";
import { ethers } from "ethers";
import {
  ShieldCheck,
  Wallet,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Activity,
  Lock,
  Layers,
  Search,
  KeyRound,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  SUPPORTED_CHAINS,
  SupportedEvmChainKey,
  discoverEip6963Wallets,
  Eip6963WalletProvider,
  ensureCorrectWeb3Chain,
} from "@/lib/web3-chain-guard";

type SuiteTab = "wallet" | "por" | "security" | "rpc";

async function parseJsonSafe(res: Response) {
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("application/json")) {
    throw new Error("Node API sedang sinkronisasi, silakan coba klik ulang dalam beberapa detik.");
  }
  return res.json();
}

export function Web3CommandCenter() {
  const [activeTab, setActiveTab] = useState<SuiteTab>("por");

  // EIP-6963 Multi-Wallet & SIWE
  const [wallets, setWallets] = useState<Eip6963WalletProvider[]>([]);
  const [selectedWallet, setSelectedWallet] = useState<Eip6963WalletProvider | null>(null);
  const [connectedAddress, setConnectedAddress] = useState<string>("");
  const [activeChainId, setActiveChainId] = useState<string>("");
  const [siweVerified, setSiweVerified] = useState<boolean>(false);
  const [siweStatus, setSiweStatus] = useState<string>("");
  const [walletBusy, setWalletBusy] = useState<boolean>(false);

  // Proof-of-Reserves
  const [porData, setPorData] = useState<any>(null);
  const [porLoading, setPorLoading] = useState<boolean>(false);

  // Security Scanner
  const [scanAddress, setScanAddress] = useState<string>("");
  const [scanResult, setScanResult] = useState<any>(null);
  const [scanLoading, setScanLoading] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string>("");
  const [revokingKey, setRevokingKey] = useState<string>("");

  // 6-Chain RPC Health
  const [rpcHealth, setRpcHealth] = useState<any[]>([]);
  const [rpcLoading, setRpcLoading] = useState<boolean>(false);

  const loadPor = useCallback(async () => {
    setPorLoading(true);
    try {
      const res = await fetch("/api/web3/proof-of-reserves", { cache: "no-store" });
      const data = await res.json();
      if (data?.ok) setPorData(data);
    } catch {} finally {
      setPorLoading(false);
    }
  }, []);

  const loadRpcHealth = useCallback(async () => {
    setRpcLoading(true);
    try {
      const res = await fetch("/api/web3/security-scan?mode=health", { cache: "no-store" });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.chains)) setRpcHealth(data.chains);
    } catch {} finally {
      setRpcLoading(false);
    }
  }, []);

  useEffect(() => {
    discoverEip6963Wallets().then(setWallets).catch(() => {});
    loadPor();
  }, [loadPor]);

  useEffect(() => {
    if (activeTab === "rpc" && rpcHealth.length === 0) {
      loadRpcHealth();
    }
  }, [activeTab, rpcHealth.length, loadRpcHealth]);

  const handleConnectWallet = async (wp: Eip6963WalletProvider) => {
    setWalletBusy(true);
    setSiweStatus("");
    try {
      const accounts: string[] = await wp.provider.request({ method: "eth_requestAccounts" });
      const chainId: string = await wp.provider.request({ method: "eth_chainId" });
      if (accounts?.[0]) {
        const addr = ethers.getAddress(accounts[0]);
        setSelectedWallet(wp);
        setConnectedAddress(addr);
        setScanAddress(addr);
        setActiveChainId(chainId);
        setSiweVerified(false);
      }
    } catch (e: any) {
      setSiweStatus(e?.message || "Koneksi dompet dibatalkan.");
    } finally {
      setWalletBusy(false);
    }
  };

  const handleSwitchChain = async (chainKey: SupportedEvmChainKey) => {
    if (!selectedWallet) return;
    setWalletBusy(true);
    setSiweStatus("");
    try {
      const r = await ensureCorrectWeb3Chain(selectedWallet.provider, chainKey);
      setActiveChainId(r.activeChainId);
      setSiweStatus(`Berhasil beralih ke ${SUPPORTED_CHAINS[chainKey].chainName}.`);
    } catch (e: any) {
      setSiweStatus(e?.message || "Gagal berpindah jaringan.");
    } finally {
      setWalletBusy(false);
    }
  };

  const handleSiweVerify = async () => {
    if (!selectedWallet || !connectedAddress) return;
    setWalletBusy(true);
    setSiweStatus("");
    try {
      const chainDec = activeChainId ? parseInt(activeChainId, 16) : 137;
      const nonceRes = await fetch(
        `/api/web3/siwe?address=${encodeURIComponent(connectedAddress)}&chainId=${chainDec}`,
        { cache: "no-store" }
      );
      const nonceJson = await parseJsonSafe(nonceRes);
      if (!nonceJson?.ok || !nonceJson?.message) {
        throw new Error(nonceJson?.error || "Gagal mengambil nonce SIWE.");
      }

      const browserProvider = new ethers.BrowserProvider(selectedWallet.provider);
      const signer = await browserProvider.getSigner();
      const signature = await signer.signMessage(nonceJson.message);

      const verifyRes = await fetch("/api/web3/siwe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: connectedAddress,
          message: nonceJson.message,
          signature,
        }),
      });
      const verifyJson = await parseJsonSafe(verifyRes);
      if (!verifyJson?.ok) {
        throw new Error(verifyJson?.error || "Verifikasi tanda tangan SIWE gagal.");
      }
      setSiweVerified(true);
      setSiweStatus("Kepemilikan dompet terverifikasi secara kriptografis (EIP-4361 SIWE).");
    } catch (e: any) {
      setSiweStatus(e?.message || "Verifikasi SIWE dibatalkan.");
    } finally {
      setWalletBusy(false);
    }
  };

  const handleRunSecurityScan = async () => {
    const target = (scanAddress || connectedAddress).trim();
    if (!target) {
      setScanError("Masukkan alamat dompet EVM (0x...) terlebih dahulu.");
      return;
    }
    setScanLoading(true);
    setScanError("");
    try {
      const res = await fetch(
        `/api/web3/security-scan?address=${encodeURIComponent(target)}&chain=POLYGON`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!data?.ok) throw new Error(data?.error || "Gagal memindai alamat.");
      setScanResult(data);
    } catch (e: any) {
      setScanError(e?.message || "Pemindaian gagal.");
    } finally {
      setScanLoading(false);
    }
  };

  const handleRevokeAllowance = async (tokenAddress: string, spenderAddress: string) => {
    if (!selectedWallet) {
      setScanError("Hubungkan dompet Web3 di tab Multi-Wallet terlebih dahulu untuk melakukan Revoke.");
      return;
    }
    const key = `${tokenAddress}:${spenderAddress}`;
    setRevokingKey(key);
    setScanError("");
    try {
      await ensureCorrectWeb3Chain(selectedWallet.provider, "POLYGON");
      const browserProvider = new ethers.BrowserProvider(selectedWallet.provider);
      const signer = await browserProvider.getSigner();
      const erc20 = new ethers.Contract(
        tokenAddress,
        ["function approve(address spender, uint256 amount) returns (bool)"],
        signer
      );
      const tx = await erc20.approve(spenderAddress, BigInt(0));
      await tx.wait(1);
      await handleRunSecurityScan();
    } catch (e: any) {
      setScanError(e?.message || "Transaksi Revoke dibatalkan atau gagal.");
    } finally {
      setRevokingKey("");
    }
  };

  return (
    <Card className="bg-white border border-[#DFDAD0] rounded-2xl p-6 space-y-6 shadow-none">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#EAE6DF] pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-[0.14em] px-2.5 py-0.5 rounded-sm bg-[#F4B728]/15 text-[#9A6B06]">
              <ShieldCheck className="w-3 h-3" />
              AliBank Web3 V4 Institutional Suite
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#666666]">
              6 EVM Chains • Ed25519 • EIP-6963 • SIWE
            </span>
          </div>
          <h3 className="font-serif text-xl font-bold text-[#111111] tracking-tight">
            Pusat Kendali On-Chain, Proof-of-Reserves & Keamanan DeFi
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-[#FAF9F6] p-1 rounded-xl border border-[#DFDAD0]">
          {[
            { id: "por" as SuiteTab, label: "Proof-of-Reserves", icon: Lock },
            { id: "wallet" as SuiteTab, label: "Multi-Wallet & SIWE", icon: Wallet },
            { id: "security" as SuiteTab, label: "Approval Guard", icon: ShieldCheck },
            { id: "rpc" as SuiteTab, label: "6-Chain RPC & Gas", icon: Activity },
          ].map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors",
                  isActive
                    ? "bg-[#111111] text-white"
                    : "text-[#555555] hover:text-[#111111] hover:bg-white"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: LIVE ON-CHAIN PROOF OF RESERVES */}
      {activeTab === "por" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#555555]">
              Verifikasi langsung saldo riil brankas <span className="font-mono text-[#111111]">AliBankVault</span> (Ethereum) dan Treasury <span className="font-mono text-[#111111]">ALX/USDT/POL</span> (Polygon) melalui RPC publik.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={loadPor}
              disabled={porLoading}
              className="border-[#DFDAD0] bg-[#FAF9F6] text-[#111111] hover:bg-white rounded-lg text-xs font-semibold"
            >
              <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", porLoading && "animate-spin")} />
              Verifikasi Ulang
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(porData?.reserves || []).map((item: any) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#666666]">
                      {item.chain}
                    </span>
                    <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-sm">
                      Block #{item.blockNumber ? item.blockNumber.toLocaleString() : "—"}
                    </span>
                  </div>
                  <p className="font-serif font-bold text-sm text-[#111111]">{item.label}</p>
                  <p className="text-2xl font-mono font-bold text-[#111111] mt-2">
                    {Number(item.balance || 0).toLocaleString("en-US", { maximumFractionDigits: 6 })}{" "}
                    <span className="text-xs font-semibold text-[#9A6B06]">{item.asset}</span>
                  </p>
                  {item.totalSupply ? (
                    <p className="text-[11px] font-mono text-[#666666] mt-1">
                      Total Supply: {Number(item.totalSupply).toLocaleString("en-US")} {item.asset}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#EAE6DF] text-[11px]">
                  <span className="font-mono text-[#666666]">
                    {item.address.slice(0, 8)}...{item.address.slice(-6)}
                  </span>
                  <a
                    href={item.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#111111] hover:underline"
                  >
                    Audit Explorer <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: EIP-6963 MULTI-WALLET & SIWE */}
      {activeTab === "wallet" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-[#666666]">
              1. Deteksi Dompet EIP-6963 ({wallets.length} Terdeteksi)
            </p>
            {wallets.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] text-xs text-[#555555]">
                Belum ada ekstensi dompet Web3 (MetaMask, Rabby, Trust Wallet, OKX, Phantom, atau Coinbase Wallet) yang terdeteksi di browser ini.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {wallets.map((wp) => {
                  const isCurrent = selectedWallet?.uuid === wp.uuid;
                  return (
                    <button
                      key={wp.uuid}
                      onClick={() => handleConnectWallet(wp)}
                      disabled={walletBusy}
                      className={cn(
                        "flex items-center gap-3 p-3.5 rounded-xl border text-left transition-colors",
                        isCurrent
                          ? "bg-[#111111] text-white border-[#111111]"
                          : "bg-[#FAF9F6] text-[#111111] border-[#DFDAD0] hover:bg-white"
                      )}
                    >
                      {wp.icon ? (
                        <img src={wp.icon} alt={wp.name} className="w-7 h-7 rounded-lg shrink-0" />
                      ) : (
                        <Wallet className="w-6 h-6 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{wp.name}</p>
                        <p className={cn("text-[10px] font-mono truncate", isCurrent ? "text-white/70" : "text-[#666666]")}>
                          {isCurrent ? "Terhubung" : "Klik untuk hubungkan"}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {connectedAddress && (
              <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-[#666666]">ALAMAT TERHUBUNG</span>
                  {siweVerified ? (
                    <Badge className="bg-emerald-600 text-white text-[10px] font-mono">
                      <CheckCircle2 className="w-3 h-3 mr-1" /> SIWE VERIFIED
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-[#DFDAD0] text-[#666666] text-[10px] font-mono">
                      BELUM TANDA TANGAN SIWE
                    </Badge>
                  )}
                </div>
                <p className="font-mono text-xs text-[#111111] break-all">{connectedAddress}</p>
                <Button
                  onClick={handleSiweVerify}
                  disabled={walletBusy}
                  className="w-full bg-[#111111] hover:bg-[#222222] text-white font-semibold rounded-xl h-10 text-xs"
                >
                  <KeyRound className="w-3.5 h-3.5 mr-2" />
                  Verifikasi Kepemilikan Dompet (EIP-4361 SIWE)
                </Button>
              </div>
            )}

            {siweStatus && (
              <p className="text-xs text-[#555555] bg-[#FAF9F6] border border-[#DFDAD0] rounded-lg px-3 py-2">
                {siweStatus}
              </p>
            )}
          </div>

          <div className="space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-[#666666]">
              2. Ganti Jaringan EVM Cepat (6 Mainnet)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(Object.keys(SUPPORTED_CHAINS) as SupportedEvmChainKey[]).map((key) => {
                const c = SUPPORTED_CHAINS[key];
                const isSelected = activeChainId.toLowerCase() === c.chainIdHex.toLowerCase();
                return (
                  <button
                    key={key}
                    onClick={() => handleSwitchChain(key)}
                    disabled={!selectedWallet || walletBusy}
                    className={cn(
                      "p-3 rounded-xl border text-left transition-colors disabled:opacity-50",
                      isSelected
                        ? "bg-[#F4B728]/20 border-[#F4B728] text-[#111111]"
                        : "bg-[#FAF9F6] border-[#DFDAD0] text-[#111111] hover:bg-white"
                    )}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <Layers className="w-3.5 h-3.5 text-[#9A6B06]" />
                      <span className="text-[10px] font-mono text-[#666666]">#{c.chainIdDecimal}</span>
                    </div>
                    <p className="text-xs font-semibold">{c.shortName}</p>
                    <p className="text-[10px] font-mono text-[#666666]">{c.nativeCurrency.symbol}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ERC-20 ALLOWANCE & SECURITY GUARD */}
      {activeTab === "security" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#666666] absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={scanAddress}
                onChange={(e) => setScanAddress(e.target.value)}
                placeholder="Masukkan alamat EVM 0x... untuk audit ERC-20 Allowance (Polygon)"
                className="pl-9 h-10 bg-[#FAF9F6] border-[#DFDAD0] rounded-xl text-xs font-mono"
              />
            </div>
            <Button
              onClick={handleRunSecurityScan}
              disabled={scanLoading}
              className="bg-[#111111] hover:bg-[#222222] text-white rounded-xl h-10 px-5 text-xs font-semibold"
            >
              {scanLoading ? <RefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 mr-2" />}
              Pindai Keamanan
            </Button>
          </div>

          {scanError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {scanError}
            </div>
          )}

          {scanResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0]">
                  <p className="text-[10px] font-mono text-[#666666]">STATUS RISIKO</p>
                  <p
                    className={cn(
                      "text-sm font-bold mt-1",
                      scanResult.riskScore === "SAFE"
                        ? "text-emerald-700"
                        : scanResult.riskScore === "CAUTION"
                        ? "text-amber-700"
                        : "text-rose-700"
                    )}
                  >
                    {scanResult.riskScore}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0]">
                  <p className="text-[10px] font-mono text-[#666666]">TIPE AKUN</p>
                  <p className="text-sm font-bold text-[#111111] mt-1">
                    {scanResult.accountType === "SMART_CONTRACT" ? "Smart Contract" : "EOA Wallet"}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0]">
                  <p className="text-[10px] font-mono text-[#666666]">SALDO NATIVE</p>
                  <p className="text-sm font-mono font-bold text-[#111111] mt-1">
                    {scanResult.nativeBalance} {scanResult.nativeSymbol}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0]">
                  <p className="text-[10px] font-mono text-[#666666]">APPROVAL AKTIF</p>
                  <p className="text-sm font-mono font-bold text-[#111111] mt-1">
                    {scanResult.activeAllowances?.length || 0} Kontrak
                  </p>
                </div>
              </div>

              {scanResult.activeAllowances?.length === 0 ? (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Tidak ditemukan approval unlimited/aktif yang berisiko pada token utama Polygon (ALX, USDT, USDC).
                </div>
              ) : (
                <div className="space-y-2">
                  {scanResult.activeAllowances.map((a: any) => {
                    const rk = `${a.tokenAddress}:${a.spenderAddress}`;
                    return (
                      <div
                        key={rk}
                        className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-rose-600" />
                            <span className="text-xs font-bold text-[#111111]">
                              {a.tokenSymbol} → {a.spenderName}
                            </span>
                            <Badge className="bg-rose-100 text-rose-800 border-none text-[10px] font-mono">
                              {a.allowanceFormatted}
                            </Badge>
                          </div>
                          <p className="text-[11px] font-mono text-[#666666]">{a.spenderAddress}</p>
                        </div>
                        <Button
                          size="sm"
                          onClick={() => handleRevokeAllowance(a.tokenAddress, a.spenderAddress)}
                          disabled={revokingKey === rk}
                          className="bg-[#111111] hover:bg-[#222222] text-white text-xs rounded-lg"
                        >
                          {revokingKey === rk ? "Memproses Revoke..." : "Revoke (Set 0)"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: 6-CHAIN RPC & EIP-1559 GAS TELEMETRY */}
      {activeTab === "rpc" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#555555]">
              Pemantauan real-time ketinggian blok, latensi RPC, dan biaya gas EIP-1559 lintas 6 jaringan EVM.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={loadRpcHealth}
              disabled={rpcLoading}
              className="border-[#DFDAD0] bg-[#FAF9F6] text-[#111111] hover:bg-white rounded-lg text-xs font-semibold"
            >
              <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", rpcLoading && "animate-spin")} />
              Refresh Node
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {rpcHealth.map((c: any) => (
              <div
                key={c.chain}
                className="p-4 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-serif font-bold text-sm text-[#111111]">{c.chainName}</span>
                  <span
                    className={cn(
                      "text-[10px] font-mono px-2 py-0.5 rounded-sm border",
                      c.status === "HEALTHY"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : c.status === "DEGRADED"
                        ? "bg-amber-50 text-amber-700 border-amber-200"
                        : "bg-rose-50 text-rose-700 border-rose-200"
                    )}
                  >
                    {c.status}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div>
                    <p className="text-[#666666]">BLOCK</p>
                    <p className="text-[#111111] font-semibold">
                      #{c.blockNumber ? c.blockNumber.toLocaleString() : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#666666]">LATENSI</p>
                    <p className="text-[#111111] font-semibold">{c.latencyMs} ms</p>
                  </div>
                  <div>
                    <p className="text-[#666666]">GAS (GWEI)</p>
                    <p className="text-[#111111] font-semibold">{c.gasPriceGwei} Gwei</p>
                  </div>
                  <div>
                    <p className="text-[#666666]">MAX FEE</p>
                    <p className="text-[#111111] font-semibold">{c.maxFeeGwei} Gwei</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
