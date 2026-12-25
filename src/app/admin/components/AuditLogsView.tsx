"use client";

import { useState, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Activity,
  Database,
  ShieldAlert,
  AlertTriangle,
  ExternalLink,
  Cpu,
  Clock,
  RefreshCw,
  CheckCircle2,
  Radio,
  UploadCloud,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
type FilterMode = "all" | "critical" | "high" | "ctr" | "unsynced";

// Lengkap 100% seluruh kategori transaksi sah di codebase AliBank (nol false positive PPATK-CLIENT-PHANTOM)
const LEGIT_CATEGORIES = new Set([
  "Withdraw",
  "Crypto Withdrawal",
  "External Inflow",
  "EDC Void",
  "EDC Settlement",
  "Trading",
  "TopUp",
  "Transfer",
  "P2P Transfer",
  "Crypto Transfer",
  "Internal Transfer",
  "Game",
  "Game Shop",
  "Game Purchase",
  "Investasi",
  "Savings Portfolio",
  "Crypto Deposit",
  "Deposit",
  "External Settlement",
  "DOKU Checkout Instan",
  "Cash Delivery",
  "Kliring Penarikan",
  "Kliring Manual",
  "Kliring On-Chain",
  "SoftPOS EDC Contactless",
  "Market Execution",
  "Market Trade",
  "Trade-X",
  "Trade-X Win",
  "Trade-X Capture",
  "Ali-Spin Win",
  "Ali-Spin Capture",
  "Game Win",
  "Futures",
  "Futures Entry",
  "Futures Settlement",
  "Crypto Reward",
  "DeFi Staking Reward",
  "Staking",
  "Yield Claim",
  "Adjustment",
  "Manual Adjustment",
  "Clawback / Write-off",
  "Refund Penarikan",
  "Debt Restructuring",
  "Verifikasi Identitas",
  "Security Lock",
  "Security Alert",
  "Tokenomics",
]);

interface ClassifiedLog {
  riskLevel: RiskLevel;
  riskScore: number;
  ruleCodes: string[];
  reasons: string[];
  requiresCtr: boolean;
  sentinelStatus: string;
  sentinelAlertId: string | null;
  sentinelDecision: string | null;
  isVoid: boolean;
}

function classifyAuditLog(log: any): ClassifiedLog {
  const rawAmt = Number(log?.amountIdr || 0);
  const absAmt = Math.abs(rawAmt);
  const isVoid = log?.category === "EDC Void" || rawAmt < 0;

  if (log?.amlRiskLevel) {
    const level = String(log.amlRiskLevel).toUpperCase() as RiskLevel;
    const codes: string[] = Array.isArray(log.amlRuleCodes) ? log.amlRuleCodes : [];
    const reasons: string[] = Array.isArray(log.amlReasons) ? log.amlReasons : [];
    return {
      riskLevel: ["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(level) ? level : "LOW",
      riskScore: Number(log.amlRiskScore || 0),
      ruleCodes: codes,
      reasons,
      requiresCtr: Boolean(log.amlRequiresCtr) || codes.includes("PPATK-CTR-500M") || absAmt >= 500_000_000,
      sentinelStatus: String(log.sentinelSyncStatus || "LOCAL-ONLY"),
      sentinelAlertId: log.sentinelAlertId || null,
      sentinelDecision: log.sentinelDecision || null,
      isVoid,
    };
  }

  const isManual = log?.category === "Manual Adjustment" || log?.category === "Adjustment";
  const isUnknown = log?.source === "client" && !isManual && !LEGIT_CATEGORIES.has(log?.category);
  const ruleCodes: string[] = [];
  const reasons: string[] = [];
  let score = 0;

  if (absAmt >= 500_000_000) {
    score += 65;
    ruleCodes.push("PPATK-CTR-500M");
    reasons.push("Transaksi tunggal >= Rp 500 Juta (wajib pelaporan LTKT/CTR PPATK).");
  } else if (absAmt >= 400_000_000) {
    score += 55;
    ruleCodes.push("PPATK-TKM-STRUCTURING");
    reasons.push("Nominal berada pada rentang indikasi structuring (Rp 400 Jt–Rp 499 Jt).");
  }

  if (isUnknown) {
    score += 80;
    ruleCodes.push("PPATK-CLIENT-PHANTOM");
    reasons.push("Kategori entri berasal dari client-side di luar daftar kanal resmi AliBank.");
  }

  if (isManual && absAmt > 10_000_000) {
    score += 45;
    ruleCodes.push("PPATK-MANUAL-ADJ-HV");
    reasons.push("Penyesuaian saldo manual bernilai > Rp 10 Juta.");
  } else if (absAmt > 50_000_000 && score < 25) {
    score = 30;
    reasons.push("Transaksi bernilai besar (> Rp 50 Juta) dalam pemantauan berkala.");
  }

  const clamped = Math.min(100, score);
  const riskLevel: RiskLevel =
    clamped >= 80 ? "CRITICAL" : clamped >= 50 ? "HIGH" : clamped >= 25 ? "MEDIUM" : "LOW";

  return {
    riskLevel,
    riskScore: clamped,
    ruleCodes,
    reasons,
    requiresCtr: absAmt >= 500_000_000,
    sentinelStatus: "LEGACY",
    sentinelAlertId: null,
    sentinelDecision: null,
    isVoid,
  };
}

function getRiskBadgeClass(level: RiskLevel) {
  switch (level) {
    case "CRITICAL":
      return "bg-rose-600 text-white border-rose-700";
    case "HIGH":
      return "bg-orange-100 text-orange-800 border-orange-300";
    case "MEDIUM":
      return "bg-amber-100 text-amber-800 border-amber-300";
    default:
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
}

function getSentinelBadgeClass(status: string) {
  switch (status) {
    case "SENT":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PENDING":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "FAILED":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-[#FAF9F6] text-[#666666] border-[#DFDAD0]";
  }
}

export function AuditLogsView({ auditLogs }: any) {
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterMode>("all");
  const [selectedLog, setSelectedLog] = useState<any>(null);
  const [testingSentinel, setTestingSentinel] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [sentinelProbeMsg, setSentinelProbeMsg] = useState<string | null>(null);
  const itemsPerPage = 15;

  const enrichedLogs = useMemo(() => {
    if (!Array.isArray(auditLogs)) return [];
    return auditLogs.map((log: any) => ({
      ...log,
      _aml: classifyAuditLog(log),
    }));
  }, [auditLogs]);

  const stats = useMemo(() => {
    let totalValue = 0;
    let criticalCount = 0;
    let highCount = 0;
    let ctrCount = 0;
    let sentCount = 0;
    let unsyncedCount = 0;

    for (const item of enrichedLogs) {
      const amt = Number(item.amountIdr || 0);
      if (amt > 0) totalValue += amt;
      if (item._aml.riskLevel === "CRITICAL") criticalCount++;
      if (item._aml.riskLevel === "HIGH" || item._aml.riskLevel === "CRITICAL") highCount++;
      if (item._aml.requiresCtr) ctrCount++;
      if (item._aml.sentinelStatus === "SENT") sentCount++;
      if (item._aml.sentinelStatus === "FAILED" || item._aml.sentinelStatus === "PENDING") unsyncedCount++;
    }

    return { totalValue, criticalCount, highCount, ctrCount, sentCount, unsyncedCount };
  }, [enrichedLogs]);

  const filteredLogs = useMemo(() => {
    let logs = enrichedLogs;
    if (activeFilter === "critical") {
      logs = logs.filter((l: any) => l._aml.riskLevel === "CRITICAL");
    } else if (activeFilter === "high") {
      logs = logs.filter((l: any) => l._aml.riskLevel === "HIGH" || l._aml.riskLevel === "CRITICAL");
    } else if (activeFilter === "ctr") {
      logs = logs.filter((l: any) => l._aml.requiresCtr);
    } else if (activeFilter === "unsynced") {
      logs = logs.filter((l: any) => l._aml.sentinelStatus === "FAILED" || l._aml.sentinelStatus === "PENDING");
    }

    if (!searchTerm.trim()) return logs;
    const s = searchTerm.toLowerCase();
    return logs.filter(
      (log: any) =>
        String(log.id || "").toLowerCase().includes(s) ||
        String(log.description || "").toLowerCase().includes(s) ||
        String(log.category || "").toLowerCase().includes(s) ||
        String(log.userEmail || "").toLowerCase().includes(s) ||
        String(log.gateway || "").toLowerCase().includes(s) ||
        (log._aml.ruleCodes || []).some((c: string) => c.toLowerCase().includes(s))
    );
  }, [enrichedLogs, activeFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / itemsPerPage));
  const paginatedLogs = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredLogs.slice(start, start + itemsPerPage);
  }, [filteredLogs, currentPage]);

  const handleTestSentinel = async () => {
    setTestingSentinel(true);
    setSentinelProbeMsg(null);
    try {
      const res = await fetch("/api/admin/sentinel-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountIdr: 150000 }),
      });
      const json = await res.json();
      if (json?.ok) {
        setSentinelProbeMsg(
          `Terhubung ke Tarroz Sentinel via ${json.targetUrl || "ingest"} (HTTP ${json.httpStatus || 200}, TX: ${json.txId}, Decision: ${json.result?.sentinelDecision || "ALLOW"})`
        );
      } else {
        const errDetail = json?.error || json?.result?.sentinelError || "Unknown error";
        const httpDetail = json?.httpStatus ? `HTTP ${json.httpStatus}` : "Network/Timeout";
        setSentinelProbeMsg(
          `Status Sentinel: ${json?.result?.sentinelSyncStatus || "FAILED"} (${httpDetail} @ ${json?.targetUrl || "sentinel"}) — ${errDetail}`
        );
      }
    } catch (e: any) {
      setSentinelProbeMsg(`Gagal menghubungi endpoint uji Sentinel: ${e?.message || "network error"}`);
    } finally {
      setTestingSentinel(false);
    }
  };

  const handleBackfillSentinel = async () => {
    setBackfilling(true);
    setSentinelProbeMsg(null);
    try {
      const realLogs = enrichedLogs
        .filter((l: any) => Math.abs(Number(l.amountIdr || 0)) > 0)
        .slice(0, 30)
        .map((l: any) => ({
          id: l.id,
          category: l.category,
          amountIdr: l.amountIdr,
          cryptoAmount: l.cryptoAmount,
          cryptoCurrency: l.cryptoCurrency || l.asset,
          senderId: l.senderId,
          recipientId: l.recipientId,
          recipient: l.recipient,
          userEmail: l.userEmail,
          gateway: l.gateway,
          description: l.description,
        }));

      const res = await fetch("/api/admin/sentinel-backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 30, logs: realLogs }),
      });
      const json = await res.json();
      if (json?.ok) {
        setSentinelProbeMsg(
          `Sinkronisasi riwayat riil selesai via ${json.targetUrl || "Sentinel"}: ${json.sent} baru dikirim, ${json.duplicate} sudah ada (idempoten), ${json.skipped} dilewati.`
        );
      } else {
        const firstErr = json?.errors?.[0];
        setSentinelProbeMsg(
          `Backfill Sentinel selesai dengan ${json?.failed || 0} gagal (${json?.sent || 0} terkirim). ${firstErr ? `Error: HTTP ${firstErr.httpStatus || "ERR"} — ${firstErr.error}` : ""}`
        );
      }
    } catch (e: any) {
      setSentinelProbeMsg(`Gagal menyinkronkan riwayat ke Sentinel: ${e?.message || "network error"}`);
    } finally {
      setBackfilling(false);
    }
  };

  return (
    <div className="animate-in fade-in duration-500 space-y-8">
      <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-1">
            <h2 className="text-3xl font-serif font-bold tracking-tight text-[#111111]">
              Pusat Audit & AML PPATK
            </h2>
            <Badge className="bg-[#111111] text-white font-semibold text-[9px] h-5 uppercase px-2.5">
              Tarroz Sentinel Sync
            </Badge>
          </div>
          <p className="text-xs text-[#666666]">
            Deteksi otomatis LTKT/CTR (&ge; Rp 500 Jt), Structuring/Smurfing, Velocity Burst, dan telemetri real-time ke Tarroz Sentinel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleTestSentinel}
            disabled={testingSentinel || backfilling}
            className="border-[#DFDAD0] bg-white hover:bg-[#FAF9F6] text-[#111111] text-xs font-semibold gap-1.5"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", testingSentinel && "animate-spin")} />
            {testingSentinel ? "Menguji..." : "Uji Koneksi Sentinel"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleBackfillSentinel}
            disabled={backfilling || testingSentinel}
            className="border-[#DFDAD0] bg-white hover:bg-[#FAF9F6] text-[#111111] text-xs font-semibold gap-1.5"
          >
            <UploadCloud className={cn("w-3.5 h-3.5", backfilling && "animate-pulse")} />
            {backfilling ? "Menyinkronkan..." : "Sinkronkan Riwayat Riil"}
          </Button>
          <a
            href="https://sentinel.tarroz.com/sentinel"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-[#111111] hover:bg-black text-white text-xs font-semibold transition-colors"
          >
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            Buka Tarroz Sentinel
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </header>

      {sentinelProbeMsg && (
        <div className="p-3.5 rounded-sm bg-white border border-[#DFDAD0] text-xs text-[#111111] flex items-center justify-between gap-4">
          <span className="font-mono break-all">{sentinelProbeMsg}</span>
          <button
            onClick={() => setSentinelProbeMsg(null)}
            className="text-[10px] text-[#777777] hover:text-[#111111] uppercase font-bold shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* KPI FILTER CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card
          onClick={() => { setActiveFilter("all"); setCurrentPage(1); }}
          className={cn(
            "p-5 rounded-sm border cursor-pointer transition-all bg-white",
            activeFilter === "all" ? "border-[#111111] ring-1 ring-[#111111]" : "border-[#DFDAD0] hover:border-[#999999]"
          )}
        >
          <div className="flex items-center justify-between text-[#777777] mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider">Total Volume Audit</span>
            <Database className="w-4 h-4" />
          </div>
          <p className="text-xl font-serif font-bold text-[#111111] truncate">
            Rp{stats.totalValue.toLocaleString("id-ID", { maximumFractionDigits: 0 })}
          </p>
          <p className="text-[10px] text-[#777777] mt-1">{enrichedLogs.length} entri tercatat</p>
        </Card>

        <Card
          onClick={() => { setActiveFilter("critical"); setCurrentPage(1); }}
          className={cn(
            "p-5 rounded-sm border cursor-pointer transition-all bg-white",
            activeFilter === "critical" ? "border-rose-600 ring-1 ring-rose-600" : "border-[#DFDAD0] hover:border-rose-400"
          )}
        >
          <div className="flex items-center justify-between text-rose-700 mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider">CRITICAL / Anomali</span>
            <ShieldAlert className="w-4 h-4" />
          </div>
          <p className="text-2xl font-serif font-bold text-rose-700">{stats.criticalCount}</p>
          <p className="text-[10px] text-[#777777] mt-1">Skor risiko &ge; 80</p>
        </Card>

        <Card
          onClick={() => { setActiveFilter("high"); setCurrentPage(1); }}
          className={cn(
            "p-5 rounded-sm border cursor-pointer transition-all bg-white",
            activeFilter === "high" ? "border-orange-600 ring-1 ring-orange-600" : "border-[#DFDAD0] hover:border-orange-400"
          )}
        >
          <div className="flex items-center justify-between text-orange-700 mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider">HIGH / Wajib EDD</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-serif font-bold text-orange-700">{stats.highCount}</p>
          <p className="text-[10px] text-[#777777] mt-1">Skor risiko &ge; 50</p>
        </Card>

        <Card
          onClick={() => { setActiveFilter("ctr"); setCurrentPage(1); }}
          className={cn(
            "p-5 rounded-sm border cursor-pointer transition-all bg-white",
            activeFilter === "ctr" ? "border-amber-700 ring-1 ring-amber-700" : "border-[#DFDAD0] hover:border-amber-500"
          )}
        >
          <div className="flex items-center justify-between text-amber-800 mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider">CTR (&ge; Rp 500 Jt)</span>
            <Activity className="w-4 h-4" />
          </div>
          <p className="text-2xl font-serif font-bold text-amber-800">{stats.ctrCount}</p>
          <p className="text-[10px] text-[#777777] mt-1">Wajib LTKT PPATK</p>
        </Card>

        <Card
          onClick={() => { setActiveFilter("unsynced"); setCurrentPage(1); }}
          className={cn(
            "p-5 rounded-sm border cursor-pointer transition-all bg-white",
            activeFilter === "unsynced" ? "border-sky-700 ring-1 ring-sky-700" : "border-[#DFDAD0] hover:border-sky-400"
          )}
        >
          <div className="flex items-center justify-between text-emerald-700 mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider">Sentinel Sync</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-2xl font-serif font-bold text-[#111111]">
            {stats.sentCount}
            <span className="text-xs font-mono font-normal text-[#777777] ml-1.5">
              / {stats.unsyncedCount} antri
            </span>
          </p>
          <p className="text-[10px] text-[#777777] mt-1">Telemetri sentinel.tarroz.com</p>
        </Card>
      </div>

      {/* TABLE CONTAINER */}
      <Card className="bg-white border border-[#DFDAD0] rounded-sm overflow-hidden shadow-xs">
        <div className="p-5 border-b border-[#EAE6DF] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#888888]" />
            <Input
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              placeholder="Cari ID transaksi, email, kategori, atau kode PPATK..."
              className="pl-9 bg-[#FAF9F6] border-[#DFDAD0] text-xs"
            />
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#666666] font-mono">
            <span>Menampilkan {filteredLogs.length} entri</span>
            {activeFilter !== "all" && (
              <button
                onClick={() => setActiveFilter("all")}
                className="underline text-[#111111] font-semibold ml-1"
              >
                Reset filter
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[1040px]">
            <thead className="bg-[#FAF9F6] text-[10px] font-semibold uppercase text-[#666666] tracking-widest border-b border-[#DFDAD0]">
              <tr>
                <th className="px-6 py-4">Kategori & Waktu</th>
                <th className="px-6 py-4">Risiko AML / Aturan PPATK</th>
                <th className="px-6 py-4">Subjek & Gateway</th>
                <th className="px-6 py-4">Status Sentinel</th>
                <th className="px-6 py-4 text-right">Nilai Transaksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE6DF]">
              {paginatedLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-xs text-[#777777]">
                    Tidak ada catatan audit yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log: any, idx: number) => {
                  const aml: ClassifiedLog = log._aml;
                  const amountIdr = Number(log.amountIdr || 0);
                  const tsDisplay =
                    log.timestamp?.toDate?.().toLocaleString("id-ID") ||
                    (typeof log.timestamp === "string"
                      ? new Date(log.timestamp).toLocaleString("id-ID")
                      : log.date || "---");

                  return (
                    <tr
                      key={log.id || idx}
                      onClick={() => setSelectedLog(log)}
                      className={cn(
                        "hover:bg-[#FAF9F6] transition-colors cursor-pointer",
                        aml.riskLevel === "CRITICAL" && "bg-rose-50/40"
                      )}
                    >
                      <td className="px-6 py-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#111111]">
                              {log.category || "Transaksi"}
                            </span>
                            {aml.isVoid && (
                              <Badge className="bg-slate-100 text-slate-700 border border-slate-300 text-[8px] px-1.5 py-0">
                                VOID
                              </Badge>
                            )}
                          </div>
                          <p className="text-[10px] font-mono text-[#777777]">{tsDisplay}</p>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <Badge className={cn("text-[9px] font-bold border px-2 py-0.5", getRiskBadgeClass(aml.riskLevel))}>
                              {aml.riskLevel} ({aml.riskScore})
                            </Badge>
                            {aml.requiresCtr && (
                              <Badge className="bg-amber-600 text-white border-none text-[8px] font-bold px-1.5 py-0.5">
                                CTR PPATK
                              </Badge>
                            )}
                          </div>
                          {aml.ruleCodes.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {aml.ruleCodes.map((code) => (
                                <span
                                  key={code}
                                  className="text-[9px] font-mono px-1.5 py-0.5 bg-[#FAF9F6] border border-[#DFDAD0] text-[#333333] rounded-xs"
                                >
                                  {code}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[10px] text-[#888888]">Tidak ada pelanggaran aturan</span>
                          )}
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <p className="text-xs font-semibold text-[#111111] truncate max-w-[260px]">
                          {log.userEmail || log.senderId || "Sistem AliBank"}
                        </p>
                        <p className="text-[10px] text-[#777777] truncate max-w-[260px]">
                          {log.gateway || log.description || log.id}
                        </p>
                      </td>

                      <td className="px-6 py-4">
                        <Badge className={cn("text-[9px] font-mono font-bold border px-2 py-0.5", getSentinelBadgeClass(aml.sentinelStatus))}>
                          {aml.sentinelStatus}
                        </Badge>
                        {aml.sentinelAlertId && (
                          <p className="text-[9px] font-mono text-rose-700 mt-1">
                            Alert: {aml.sentinelAlertId}
                          </p>
                        )}
                      </td>

                      <td className="px-6 py-4 text-right font-mono">
                        <p className={cn("text-xs font-bold", amountIdr < 0 ? "text-[#777777]" : "text-[#111111]")}>
                          {amountIdr < 0 ? "-" : ""}Rp{Math.abs(amountIdr).toLocaleString("id-ID", { maximumFractionDigits: 0 })}
                        </p>
                        {Number(log.cryptoAmount || 0) > 0 && (
                          <p className="text-[10px] text-[#777777]">
                            {Number(log.cryptoAmount).toLocaleString("en-US", { maximumFractionDigits: 6 })} {log.cryptoCurrency || log.asset || ""}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION */}
        <div className="px-6 py-4 border-t border-[#EAE6DF] flex items-center justify-between bg-[#FAF9F6]">
          <span className="text-xs text-[#666666] font-mono">
            Halaman {currentPage} dari {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 border-[#DFDAD0] bg-white"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-2.5 border-[#DFDAD0] bg-white"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </Card>

      {/* FORENSIC DETAIL DIALOG */}
      <Dialog open={Boolean(selectedLog)} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="max-w-xl bg-white border border-[#DFDAD0] p-0 overflow-hidden">
          {selectedLog && (() => {
            const aml: ClassifiedLog = selectedLog._aml || classifyAuditLog(selectedLog);
            const stripColor =
              aml.riskLevel === "CRITICAL"
                ? "bg-rose-600"
                : aml.riskLevel === "HIGH"
                ? "bg-orange-500"
                : aml.riskLevel === "MEDIUM"
                ? "bg-amber-500"
                : "bg-emerald-600";

            return (
              <>
                <div className={cn("h-1.5 w-full", stripColor)} />
                <div className="p-6 space-y-5">
                  <DialogHeader>
                    <div className="flex items-center justify-between gap-2">
                      <DialogTitle className="font-serif text-lg font-bold text-[#111111]">
                        Detail Forensik AML & Audit
                      </DialogTitle>
                      <Badge className={cn("text-[10px] font-bold border", getRiskBadgeClass(aml.riskLevel))}>
                        {aml.riskLevel} • Skor {aml.riskScore}/100
                      </Badge>
                    </div>
                    <DialogDescription className="font-mono text-[11px] text-[#666666]">
                      Ref ID: {selectedLog.id || "---"}
                    </DialogDescription>
                  </DialogHeader>

                  <div className="grid grid-cols-2 gap-3 text-xs bg-[#FAF9F6] p-4 rounded-sm border border-[#EAE6DF]">
                    <div>
                      <p className="text-[10px] uppercase text-[#777777] font-semibold">Kategori</p>
                      <p className="font-bold text-[#111111] mt-0.5">{selectedLog.category || "-"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#777777] font-semibold">Nominal IDR</p>
                      <p className="font-mono font-bold text-[#111111] mt-0.5">
                        Rp{Number(selectedLog.amountIdr || 0).toLocaleString("id-ID", { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#777777] font-semibold">Subjek / Email</p>
                      <p className="font-medium text-[#111111] mt-0.5 truncate">{selectedLog.userEmail || selectedLog.senderId || "-"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#777777] font-semibold">Telemetri Tarroz Sentinel</p>
                      <p className="font-mono font-bold text-[#111111] mt-0.5">
                        {aml.sentinelStatus}
                        {aml.sentinelDecision ? ` (${aml.sentinelDecision})` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[10px] uppercase text-[#777777] font-bold tracking-wider">
                      Aturan PPATK & Alasan Deteksi
                    </p>
                    {aml.reasons.length > 0 ? (
                      <ul className="space-y-1.5 text-xs text-[#222222] bg-rose-50/50 border border-rose-200/70 p-3.5 rounded-sm">
                        {aml.reasons.map((reason, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <ShieldCheck className="w-3.5 h-3.5 text-rose-700 shrink-0 mt-0.5" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 p-3 rounded-sm">
                        Transaksi lolos pemeriksaan AML standar (tidak ada indikator anomali/structuring/CTR).
                      </p>
                    )}
                  </div>

                  {selectedLog.description && (
                    <div className="space-y-1">
                      <p className="text-[10px] uppercase text-[#777777] font-bold tracking-wider">Deskripsi</p>
                      <p className="text-xs text-[#444444] bg-[#FAF9F6] p-3 rounded-sm border border-[#EAE6DF]">
                        {selectedLog.description}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-[#EAE6DF] text-[10px] font-mono text-[#777777]">
                    <span className="flex items-center gap-1">
                      <Cpu className="w-3 h-3" /> Gateway: {selectedLog.gateway || "AliBank Core"}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {aml.sentinelAlertId ? `Sentinel Alert: ${aml.sentinelAlertId}` : "Audit Terverifikasi"}
                    </span>
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
