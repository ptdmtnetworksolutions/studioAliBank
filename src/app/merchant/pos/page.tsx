"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Delete,
  QrCode,
  History,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Smartphone,
  Globe,
  Share2,
  X,
  RefreshCw,
  CreditCard,
  Wifi,
  Keyboard,
  PhoneCall,
  Printer,
  Settings,
  Ban,
  Receipt,
  Copy,
  Lock,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useUser, useFirestore } from "@/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { LogoIcon } from "@/components/ui/logo";
import { detectCardBin } from "@/lib/bin-detector";
import { validateLuhnChecksum } from "@/lib/payment-anomaly-detector";
import {
  DEFAULT_EDC_CONFIG,
  EdcPaymentMode,
  EdcTerminalConfig,
  EdcTransactionRecord,
  formatHtmlReceipt,
  formatRupiah,
  formatThermalReceiptText,
  getEntryModeLabel,
} from "@/lib/edc-terminal";

const POS_CATEGORIES = [
  "Retail",
  "Food & Beverage",
  "Service",
  "Digital Goods",
  "Others",
];

const EDC_MODES: Array<{
  id: EdcPaymentMode;
  label: string;
  sub: string;
  badge: string;
  icon: typeof QrCode;
}> = [
  { id: "QRIS", label: "QRIS Dinamis", sub: "Scan semua e-wallet & m-banking", badge: "LIVE", icon: QrCode },
  { id: "ALL_DOKU", label: "VA & E-Wallet", sub: "BCA, Mandiri, BRI, BNI, OVO, DANA", badge: "LIVE", icon: Globe },
  { id: "SOFTPOS_NFC", label: "SoftPOS NFC", sub: "Tap kartu contactless di HP/EDC", badge: "NFC", icon: Wifi },
  { id: "CARD_3DS", label: "Kartu 3DS", sub: "Visa / Mastercard / JCB + OTP", badge: "3DS 2.x", icon: CreditCard },
  { id: "MOTO_2DS", label: "2DS (MOTO)", sub: "Mail / Telephone Order (Acquirer)", badge: "MOTO", icon: PhoneCall },
  { id: "MKI", label: "MKI Key-In", sub: "Input nomor kartu manual di EDC", badge: "MKI", icon: Keyboard },
];

interface ShiftSummary {
  date: string;
  totalApprovedCount: number;
  totalApprovedIdr: number;
  totalVoidCount: number;
  totalVoidIdr: number;
  totalPendingCount: number;
  byMode: Record<EdcPaymentMode, { count: number; totalIdr: number }>;
}

export default function PosTerminalPage() {
  const router = useRouter();
  const { user, isUserLoading } = useUser();
  const db = useFirestore();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<"terminal" | "settlement" | "settings">("terminal");
  const [amount, setAmount] = useState("0");
  const [selectedCategory, setSelectedCategory] = useState("Retail");
  const [selectedMode, setSelectedMode] = useState<EdcPaymentMode>("QRIS");
  const [customerName, setCustomerName] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  // Step state
  const [step, setStep] = useState<"input" | "card_entry" | "awaiting" | "approved">("input");
  const [activeTx, setActiveTx] = useState<EdcTransactionRecord | null>(null);
  const [paymentUrl, setPaymentUrl] = useState<string>("");
  const [pciNotice, setPciNotice] = useState<string>("");

  // NFC & Card Entry state (Hanya di memori sesi, tidak pernah disimpan ke storage)
  const [nfcWaiting, setNfcWaiting] = useState(false);
  const [nfcStatusMsg, setNfcStatusMsg] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardHolderName, setCardHolderName] = useState("");
  const [motoRef, setMotoRef] = useState("");
  const [attestationToken, setAttestationToken] = useState("");
  const [quickCopyPan, setQuickCopyPan] = useState("");
  const [quickCopyExpiry, setQuickCopyExpiry] = useState("");

  // Hardware & Bridge state
  const [hasAndroidBridge, setHasAndroidBridge] = useState(false);
  const [nfcSupported, setNfcSupported] = useState(false);
  const [pairedPrinters, setPairedPrinters] = useState<Array<{ name: string; address: string }>>([]);
  const [selectedPrinterAddr, setSelectedPrinterAddr] = useState("");

  // Settlement & Config state
  const [edcConfig, setEdcConfig] = useState<EdcTerminalConfig>(DEFAULT_EDC_CONFIG);
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [history, setHistory] = useState<EdcTransactionRecord[]>([]);
  const [loadingShift, setLoadingShift] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    try {
      if (user && typeof (user as any).getIdToken === "function") {
        const token = await (user as any).getIdToken();
        if (token) headers["Authorization"] = `Bearer ${token}`;
      }
    } catch {}
    return headers;
  }, [user]);

  // Deteksi Android POS Bridge (NFC + Bluetooth Thermal Printer)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const bridge = (window as any).AndroidBridge;
    if (bridge) {
      setHasAndroidBridge(true);
      try {
        setNfcSupported(Boolean(bridge.isNfcSupported?.()));
      } catch {}
      try {
        const rawPrinters = bridge.getPairedPrinters?.();
        if (rawPrinters) {
          const parsed = JSON.parse(rawPrinters);
          if (Array.isArray(parsed)) {
            setPairedPrinters(parsed);
            if (parsed.length > 0 && parsed[0]?.address) {
              setSelectedPrinterAddr(String(parsed[0].address));
            }
          }
        }
      } catch {}
    }
  }, []);

  // Load settlement & config dari backend
  const loadShiftData = useCallback(async () => {
    if (!user) return;
    setLoadingShift(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/payments/edc?action=settlement", {
        headers,
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.config) setEdcConfig(data.config);
        if (data.summary) setSummary(data.summary);
        if (Array.isArray(data.transactions)) setHistory(data.transactions);
      }
    } catch {}
    setLoadingShift(false);
  }, [user, getAuthHeaders]);

  useEffect(() => {
    loadShiftData();
  }, [loadShiftData]);

  // Real-time BIN & Luhn check untuk kartu NFC / MKI / 2DS
  const cardPreview = useMemo(() => {
    const clean = cardNumber.replace(/\D/g, "");
    if (clean.length < 6) return null;
    const bin = detectCardBin(clean);
    const luhnOk = clean.length >= 13 ? validateLuhnChecksum(clean) : false;
    return { bin, luhnOk, length: clean.length };
  }, [cardNumber]);

  // Kirim transaksi ke /api/payments/edc
  const submitEdcCharge = useCallback(
    async (overrides?: {
      mode?: EdcPaymentMode;
      cardNumber?: string;
      cardExpiry?: string;
      cardHolderName?: string;
      attestationToken?: string;
    }) => {
      const numericAmount = Math.round(Number(amount || 0));
      if (!user || numericAmount < 1000) {
        toast({
          title: "Nominal Tidak Valid",
          description: "Masukkan nominal minimal Rp 1.000.",
          variant: "destructive",
        });
        return;
      }

      const mode = overrides?.mode || selectedMode;
      const panToSend = (overrides?.cardNumber ?? cardNumber).replace(/\D/g, "");
      const expToSend = overrides?.cardExpiry ?? cardExpiry;
      const holderToSend = overrides?.cardHolderName ?? cardHolderName;
      const attToSend = overrides?.attestationToken ?? attestationToken;

      setIsProcessing(true);
      setPciNotice("");

      try {
        const invoiceId = `EDCINV-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

        // Catat invoice merchant di Firestore (jika aktif)
        if (db) {
          try {
            await addDoc(collection(db, "merchants", user.uid, "invoices"), {
              invoiceId,
              merchantId: user.uid,
              customerName: customerName.trim() || holderToSend.trim() || "Pelanggan EDC",
              amountIdr: numericAmount,
              status: "unpaid",
              category: selectedCategory,
              paymentMode: mode,
              createdAt: new Date().toISOString(),
              timestamp: serverTimestamp(),
              source: "ALIBANK_EDC_V4",
            });
          } catch {}
        }

        const headers = await getAuthHeaders();
        const res = await fetch("/api/payments/edc", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            action: "charge",
            mode,
            amountIdr: numericAmount,
            category: selectedCategory,
            invoiceId,
            customerName: customerName.trim() || holderToSend.trim() || "Pelanggan EDC",
            customerEmail: user.email || "pelanggan@alibank.id",
            cardNumber: panToSend || undefined,
            cardExpiry: expToSend || undefined,
            cardHolderName: holderToSend || undefined,
            motoReference: motoRef.trim() || undefined,
            attestationToken: attToSend || undefined,
            idempotencyKey: invoiceId,
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Gagal memproses transaksi EDC.");
        }

        // Simpan sementara di memori sesi untuk tombol Isi Cepat NFC (dihapus otomatis saat selesai/reset)
        if (panToSend) setQuickCopyPan(panToSend);
        if (expToSend) setQuickCopyExpiry(expToSend);
        setCardNumber("");
        setCardExpiry("");
        setActiveTx(data.transaction);
        setPaymentUrl(data.paymentUrl || data.transaction?.paymentUrl || "");
        if (data.pciNotice) setPciNotice(data.pciNotice);

        if (data.transaction?.status === "APPROVED") {
          setStep("approved");
          (window as any).AndroidBridge?.vibrate?.();
          toast({
            title: "Transaksi Disetujui!",
            description: `${formatRupiah(numericAmount)} (${getEntryModeLabel(mode)}) berhasil.`,
          });
        } else {
          setStep("awaiting");
          toast({
            title: "Sesi Pembayaran Siap",
            description: `Lanjutkan pembayaran ${getEntryModeLabel(mode)} di layar pelanggan.`,
          });
        }

        loadShiftData();
      } catch (err: any) {
        toast({
          title: "Transaksi Ditolak",
          description: err?.message || "Terjadi kesalahan saat menghubungi host EDC.",
          variant: "destructive",
        });
      } finally {
        setIsProcessing(false);
        setNfcWaiting(false);
      }
    },
    [
      amount,
      user,
      selectedMode,
      cardNumber,
      cardExpiry,
      cardHolderName,
      attestationToken,
      motoRef,
      customerName,
      selectedCategory,
      db,
      getAuthHeaders,
      toast,
      loadShiftData,
    ]
  );

  // Pasang callback NFC dari Android WebView (MainActivity.kt)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleNativeNfc = (
      number: string,
      expiry: string,
      _cvv: string,
      name: string,
      bank: string,
      type: string,
      network: string,
      attestation: string
    ) => {
      setNfcWaiting(false);
      setNfcStatusMsg(`Kartu ${bank} (${type} ${network}) terbaca. Memproses...`);
      setCardNumber(number);
      setCardExpiry(expiry);
      setCardHolderName(name || "CONTACTLESS CARDHOLDER");
      setAttestationToken(attestation || "");
      (window as any).AndroidBridge?.vibrate?.();

      submitEdcCharge({
        mode: "SOFTPOS_NFC",
        cardNumber: number,
        cardExpiry: expiry,
        cardHolderName: name || "CONTACTLESS CARDHOLDER",
        attestationToken: attestation || "",
      });
    };
    (window as any).onAndroidNfcRead = handleNativeNfc;
    (window as any).onNfcCardTapped = handleNativeNfc;
    (window as any).setNfcStatus = (status: string) => {
      if (status === "scanning") setNfcWaiting(true);
      else setNfcWaiting(false);
    };

    (window as any).setNfcError = (err: string) => {
      setNfcWaiting(false);
      setNfcStatusMsg(err || "Gagal membaca kartu NFC.");
      toast({
        title: "NFC Gagal Dibaca",
        description: err || "Tempelkan kembali kartu contactless ke bagian belakang perangkat.",
        variant: "destructive",
      });
    };

    return () => {
      delete (window as any).onAndroidNfcRead;
      delete (window as any).onNfcCardTapped;
      delete (window as any).setNfcError;
      delete (window as any).setNfcStatus;
    };
  }, [submitEdcCharge, toast]);

  // Polling status DOKU live tiap 3 detik selama step === 'awaiting'
  const checkLiveStatus = useCallback(async () => {
    if (!activeTx?.orderId || !user) return;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/payments/edc?action=status&orderId=${encodeURIComponent(activeTx.orderId)}`,
        { headers, credentials: "include" }
      );
      const data = await res.json();
      if (res.ok && data.success && data.transaction) {
        setActiveTx(data.transaction);
        if (data.transaction.status === "APPROVED") {
          setQuickCopyPan("");
          setQuickCopyExpiry("");
          setStep("approved");
          (window as any).AndroidBridge?.vibrate?.();
          toast({
            title: "Pembayaran Diterima!",
            description: `${formatRupiah(data.transaction.amountIdr)} telah terkonfirmasi (${data.transaction.paymentChannel || "AliBank"}).`,
          });
          loadShiftData();
        }
      }
    } catch {}
  }, [activeTx?.orderId, user, getAuthHeaders, toast, loadShiftData]);

  useEffect(() => {
    if (step !== "awaiting" || !activeTx?.orderId) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      return;
    }
    pollTimerRef.current = setInterval(() => {
      checkLiveStatus();
    }, 3500);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [step, activeTx?.orderId, checkLiveStatus]);

  const handleKeyPress = (num: string) => {
    if (amount === "0") {
      setAmount(num === "000" ? "0" : num);
    } else if (amount.length + num.length <= 11) {
      setAmount(amount + num);
    }
  };

  const handleDelete = () => {
    setAmount((prev) => (prev.length > 1 ? prev.slice(0, -1) : "0"));
  };

  const handleProceedFromKeypad = () => {
    const numericAmount = Math.round(Number(amount || 0));
    if (numericAmount < 1000) {
      toast({
        title: "Nominal Terlalu Kecil",
        description: "Minimal transaksi EDC adalah Rp 1.000.",
        variant: "destructive",
      });
      return;
    }

    if (selectedMode === "SOFTPOS_NFC") {
      setStep("card_entry");
      setNfcStatusMsg("Tempelkan kartu Visa / Mastercard / GPN contactless ke sensor NFC.");
      if ((window as any).AndroidBridge?.startNfcScan) {
        setNfcWaiting(true);
        try {
          (window as any).AndroidBridge.startNfcScan(String(numericAmount));
        } catch {
          setNfcWaiting(false);
        }
      }
      return;
    }

    if (selectedMode === "MOTO_2DS" || selectedMode === "MKI") {
      setStep("card_entry");
      return;
    }

    // QRIS, ALL_DOKU, CARD_3DS langsung panggil host DOKU
    submitEdcCharge();
  };

  const handlePrintReceipt = (tx: EdcTransactionRecord) => {
    const thermalText = formatThermalReceiptText(tx, edcConfig);
    const html = formatHtmlReceipt(tx, edcConfig);

    if ((window as any).AndroidBridge?.printThermalReceipt && selectedPrinterAddr) {
      (window as any).AndroidBridge.printThermalReceipt(selectedPrinterAddr, thermalText);
      toast({ title: "Mencetak Struk Thermal", description: "Mengirim ke printer Bluetooth EDC..." });
      return;
    }
    if ((window as any).AndroidBridge?.printHtmlReceipt) {
      (window as any).AndroidBridge.printHtmlReceipt(html, `Struk_${tx.orderId}`);
      toast({ title: "Mencetak Struk", description: "Membuka dialog cetak Android..." });
      return;
    }
    const w = window.open("", "_blank", "width=340,height=600");
    if (w) {
      w.document.write(html);
      w.document.close();
      w.focus();
      w.print();
    }
  };

  const handleVoidTx = async (orderId: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/payments/edc", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ action: "void", orderId, reason: "Void oleh kasir EDC" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Gagal void transaksi.");
      toast({ title: "Transaksi Di-Void", description: `Order ${orderId} telah dibatalkan.` });
      if (activeTx?.orderId === orderId) setActiveTx(data.transaction);
      loadShiftData();
    } catch (err: any) {
      toast({ title: "Gagal Void", description: err?.message, variant: "destructive" });
    }
  };

  const handleCloseBatch = async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/payments/edc", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ action: "settlement_close" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Gagal close batch.");
      toast({
        title: "Settlement Batch Selesai",
        description: `Batch ${data.batch.batchId}: ${data.batch.transactionCount} transaksi (${formatRupiah(data.batch.totalIdr)}).`,
      });
      loadShiftData();
    } catch (err: any) {
      toast({ title: "Settlement Gagal", description: err?.message, variant: "destructive" });
    }
  };

  const handleSaveConfig = async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/payments/edc", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          action: "update_config",
          ...edcConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Gagal menyimpan pengaturan.");
      setEdcConfig(data.config);
      toast({ title: "Konfigurasi EDC Disimpan", description: `TID ${data.config.terminalId} siap digunakan.` });
    } catch (err: any) {
      toast({ title: "Gagal Menyimpan", description: err?.message, variant: "destructive" });
    }
  };

  const resetTerminal = () => {
    setAmount("0");
    setCardNumber("");
    setCardExpiry("");
    setQuickCopyPan("");
    setQuickCopyExpiry("");
    setCardHolderName("");
    setMotoRef("");
    setAttestationToken("");
    setActiveTx(null);
    setPaymentUrl("");
    setPciNotice("");
    setNfcWaiting(false);
    setNfcStatusMsg("");
    setStep("input");
  };

  const copyPaymentLink = () => {
    if (!paymentUrl) return;
    if ((window as any).AndroidBridge?.copyToClipboard) {
      (window as any).AndroidBridge.copyToClipboard(paymentUrl);
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(paymentUrl).catch(() => {});
    }
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
    toast({ title: "Link Disalin", description: "Link pembayaran dapat dikirim ke pelanggan." });
  };

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.replace("/login?next=/merchant/pos");
    }
  }, [isUserLoading, user, router]);

  if (isUserLoading || !user) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#111111] flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-full bg-[#F4B728] flex items-center justify-center font-serif font-bold text-xl text-[#111111] mb-4">A</div>
        <p className="font-serif text-lg font-bold text-[#111111]">Verifikasi Keamanan AliBank EDC</p>
        <p className="text-xs text-[#666666] mt-1">Mengalihkan ke halaman masuk merchant...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111111] pb-20 lg:pb-8 pb-24">
      {/* Header EDC Terminal */}
      <header className="sticky top-0 z-30 border-b border-[#DFDAD0] bg-white/95 backdrop-blur px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.back()}
              className="text-[#444444] hover:text-[#111111] hover:bg-[#F4F1EA]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-2">
              <LogoIcon className="h-7 w-7" />
              <div>
                <h1 className="font-serif text-sm font-bold tracking-tight text-[#111111]">AliBank All-in-One EDC</h1>
                <p className="text-[11px] text-[#666666]">
                  TID: {edcConfig.terminalId} • {hasAndroidBridge ? "Android EDC Aktif" : "Web POS Mode"}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Badge
              variant="outline"
              className={cn(
                "text-[10px] border",
                nfcSupported
                  ? "border-[#F4B728]/50 bg-emerald-50 text-emerald-700"
                  : "border-[#DFDAD0] bg-white text-[#666666]"
              )}
            >
              <Wifi className="h-3 w-3 mr-1" />
              {nfcSupported ? "NFC Siap" : "Web/QR"}
            </Badge>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-2xl mx-auto mt-3 grid grid-cols-3 gap-1.5 bg-white p-1 rounded-xl border border-[#DFDAD0]">
          <button
            onClick={() => setActiveTab("terminal")}
            className={cn(
              "py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition",
              activeTab === "terminal"
                ? "bg-emerald-600 text-white shadow"
                : "text-[#666666] hover:text-[#111111]"
            )}
          >
            <CreditCard className="h-3.5 w-3.5" />
            Terminal
          </button>
          <button
            onClick={() => {
              setActiveTab("settlement");
              loadShiftData();
            }}
            className={cn(
              "py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition",
              activeTab === "settlement"
                ? "bg-emerald-600 text-white shadow"
                : "text-[#666666] hover:text-[#111111]"
            )}
          >
            <History className="h-3.5 w-3.5" />
            Shift & Settlement
          </button>
          <button
            onClick={() => setActiveTab("settings")}
            className={cn(
              "py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition",
              activeTab === "settings"
                ? "bg-emerald-600 text-white shadow"
                : "text-[#666666] hover:text-[#111111]"
            )}
          >
            <Settings className="h-3.5 w-3.5" />
            Pengaturan EDC
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-4">
        {/* ================= TAB 1: TERMINAL EDC ================= */}
        {activeTab === "terminal" && (
          <>
            {step === "input" && (
              <>
                {/* Layar Nominal */}
                <Card className="bg-white border-[#DFDAD0] p-5 rounded-2xl">
                  <div className="flex items-center justify-between text-xs text-[#666666] mb-1">
                    <span>Nominal Tagihan (IDR)</span>
                    <span className="font-mono text-emerald-700">{getEntryModeLabel(selectedMode)}</span>
                  </div>
                  <div className="text-right font-mono text-4xl font-bold tracking-tight text-[#111111] py-2 overflow-x-auto">
                    Rp {Number(amount || 0).toLocaleString("id-ID")}
                  </div>

                  {/* Quick Amount Pills */}
                  <div className="grid grid-cols-4 gap-2 mt-2">
                    {[10000, 25000, 50000, 100000].map((preset) => (
                      <button
                        key={preset}
                        onClick={() => setAmount(String(preset))}
                        className="py-1.5 rounded-lg bg-[#F4F1EA] hover:bg-[#EDE9E0] text-xs font-semibold text-[#222222] border border-[#DFDAD0]"
                      >
                        {(preset / 1000).toLocaleString("id-ID")}rb
                      </button>
                    ))}
                  </div>

                  {/* Kategori & Nama Pelanggan opsional */}
                  <div className="flex gap-1.5 overflow-x-auto pt-3 pb-1">
                    {POS_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setSelectedCategory(cat)}
                        className={cn(
                          "px-3 py-1 rounded-full text-xs whitespace-nowrap border transition",
                          selectedCategory === cat
                            ? "bg-[#F4B728]/20 border-emerald-500 text-emerald-700 font-semibold"
                            : "bg-[#FAF9F6] border-[#DFDAD0] text-[#666666]"
                        )}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </Card>

                {/* Pilih Metode Pembayaran All-in-One */}
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#666666] mb-2">
                    Pilih Saluran Pembayaran EDC
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {EDC_MODES.map((m) => {
                      const Icon = m.icon;
                      const active = selectedMode === m.id;
                      return (
                        <button
                          key={m.id}
                          onClick={() => setSelectedMode(m.id)}
                          className={cn(
                            "text-left p-3 rounded-xl border transition flex flex-col justify-between gap-1.5",
                            active
                              ? "bg-emerald-600/15 border-emerald-500 ring-1 ring-emerald-500/40"
                              : "bg-white border-[#DFDAD0] hover:border-[#DFDAD0]"
                          )}
                        >
                          <div className="flex items-center justify-between w-full">
                            <Icon className={cn("h-4 w-4", active ? "text-emerald-700" : "text-[#666666]")} />
                            <span
                              className={cn(
                                "text-[10px] font-bold px-1.5 py-0.5 rounded",
                                active ? "bg-emerald-500 text-slate-950" : "bg-[#F4F1EA] text-[#444444]"
                              )}
                            >
                              {m.badge}
                            </span>
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#111111]">{m.label}</div>
                            <div className="text-[10px] text-[#666666] leading-tight mt-0.5">{m.sub}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Keypad EDC */}
                <div className="grid grid-cols-3 gap-2">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0"].map((k) => (
                    <button
                      key={k}
                      onClick={() => handleKeyPress(k)}
                      className="h-14 rounded-xl bg-white hover:bg-[#F4F1EA] active:scale-95 border border-[#DFDAD0] text-xl font-bold text-[#111111] transition"
                    >
                      {k}
                    </button>
                  ))}
                  <button
                    onClick={handleDelete}
                    onDoubleClick={() => setAmount("0")}
                    className="h-14 rounded-xl bg-white hover:bg-rose-950/60 active:scale-95 border border-[#DFDAD0] flex items-center justify-center text-rose-700 transition"
                    title="Hapus digit"
                  >
                    <Delete className="h-6 w-6" />
                  </button>
                </div>

                <Button
                  disabled={isProcessing || Number(amount) < 1000}
                  onClick={handleProceedFromKeypad}
                  className="w-full h-14 text-base font-bold rounded-xl bg-[#111111] hover:bg-black text-white shadow-lg shadow-emerald-950/50"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                      Menghubungi Host EDC...
                    </>
                  ) : (
                    <>Tagih {formatRupiah(Number(amount || 0))} • {getEntryModeLabel(selectedMode)}</>
                  )}
                </Button>
              </>
            )}

            {/* ================= STEP 2: NFC TAP / MKI / 2DS (MOTO) ================= */}
            {step === "card_entry" && (
              <Card className="bg-white border-[#DFDAD0] p-5 rounded-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <Badge className="bg-[#F4B728]/20 text-emerald-700 border-[#F4B728]/50 mb-1">
                      {getEntryModeLabel(selectedMode)}
                    </Badge>
                    <h2 className="font-serif text-lg font-bold text-[#111111]">{formatRupiah(Number(amount || 0))}</h2>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setStep("input")}
                    className="text-[#666666] hover:text-[#111111]"
                  >
                    <X className="h-5 w-5" />
                  </Button>
                </div>

                {selectedMode === "SOFTPOS_NFC" && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center space-y-2">
                    <div className="mx-auto w-14 h-14 rounded-full bg-emerald-50 flex items-center justify-center">
                      <Wifi className={cn("h-7 w-7 text-emerald-700", nfcWaiting && "animate-pulse")} />
                    </div>
                    <div className="text-sm font-bold text-[#111111]">
                      {nfcWaiting ? "Menunggu Tap Kartu NFC..." : "Siap Membaca Kartu Contactless"}
                    </div>
                    <p className="text-xs text-[#444444]">{nfcStatusMsg}</p>
                    {hasAndroidBridge && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setNfcWaiting(true);
                          (window as any).AndroidBridge?.startNfcScan?.(String(amount));
                        }}
                        className="border-emerald-500/50 text-emerald-700 hover:bg-emerald-950"
                      >
                        <Smartphone className="h-4 w-4 mr-1.5" />
                        Aktifkan Sensor NFC Lagi
                      </Button>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-amber-200 bg-amber-950/20 p-3 flex items-start gap-2 text-xs text-amber-900">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    Standar PCI-DSS: Nomor kartu hanya divalidasi di memori (Luhn & BIN) dan{" "}
                    <strong>tidak pernah disimpan</strong> ke database. CVV/OTP diverifikasi langsung melalui layar terenkripsi AliBank 3D-Secure.
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-[#666666] block mb-1">Nomor Kartu (PAN 16 Digit)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value.replace(/[^\d\s]/g, "").slice(0, 23))}
                      placeholder="4xxx xxxx xxxx xxxx"
                      className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3.5 py-2.5 font-mono text-base text-[#111111] focus:outline-none focus:border-emerald-500"
                    />
                    {cardPreview && (
                      <div className="mt-1.5 flex items-center justify-between text-xs">
                        <span className="text-[#444444]">
                          {cardPreview.bin.bank.name} • <strong>{cardPreview.bin.network}</strong> ({cardPreview.bin.cardType})
                        </span>
                        <span className={cardPreview.luhnOk ? "text-emerald-700 font-semibold" : "text-amber-700"}>
                          {cardPreview.luhnOk ? "Luhn Valid" : `${cardPreview.length} digit`}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-[#666666] block mb-1">Masa Berlaku (MM/YY)</label>
                      <input
                        type="text"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value.slice(0, 7))}
                        placeholder="12/28"
                        className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3.5 py-2.5 font-mono text-sm text-[#111111] focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-[#666666] block mb-1">Nama Pemegang Kartu</label>
                      <input
                        type="text"
                        value={cardHolderName}
                        onChange={(e) => setCardHolderName(e.target.value)}
                        placeholder="Sesuai kartu"
                        className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {selectedMode === "MOTO_2DS" && (
                    <div>
                      <label className="text-xs text-[#666666] block mb-1">
                        Referensi Pesanan Telepon / Email (Wajib untuk 2DS MOTO)
                      </label>
                      <input
                        type="text"
                        value={motoRef}
                        onChange={(e) => setMotoRef(e.target.value)}
                        placeholder="Contoh: TEL-20261225-001 / WhatsApp Order #42"
                        className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  )}
                </div>

                <Button
                  disabled={isProcessing || !cardPreview?.luhnOk}
                  onClick={() => submitEdcCharge()}
                  className="w-full h-12 font-bold rounded-xl bg-[#111111] hover:bg-black text-white"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Memproses ke Acquirer...
                    </>
                  ) : (
                    <>Lanjutkan Otorisasi {getEntryModeLabel(selectedMode)}</>
                  )}
                </Button>
              </Card>
            )}

            {/* ================= STEP 3: MENUNGGU PEMBAYARAN / 3DS / QRIS ================= */}
            {step === "awaiting" && activeTx && (
              <Card className="bg-white border-[#DFDAD0] p-5 rounded-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <Badge className="bg-amber-50 text-amber-800 border-amber-300">
                      Menunggu Pembayaran • {activeTx.entryModeLabel}
                    </Badge>
                    <h2 className="font-serif text-2xl font-bold text-[#111111] mt-1">
                      {formatRupiah(activeTx.amountIdr)}
                    </h2>
                    <p className="text-xs font-mono text-[#666666]">{activeTx.orderId}</p>
                  </div>
                  <Loader2 className="h-7 w-7 text-emerald-700 animate-spin" />
                </div>

                {activeTx.maskedPan && (
                  <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[#666666]">Kartu Terdeteksi</span>
                      <span className="font-mono text-[#111111]">{activeTx.maskedPan}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#666666]">Penerbit / Jaringan</span>
                      <span className="text-[#222222]">
                        {activeTx.cardBank} ({activeTx.cardBrand})
                      </span>
                    </div>
                    {activeTx.emvAid && (
                      <div className="flex justify-between">
                        <span className="text-[#666666]">EMV AID / Trace</span>
                        <span className="font-mono text-[#444444]">
                          {activeTx.emvAid} / {activeTx.stan}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {pciNotice && (
                  <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs text-sky-900">
                    {pciNotice}
                  </div>
                )}

                {paymentUrl && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-[#F4B728]/50 overflow-hidden bg-[#FAF9F6]">
                      <div className="px-3.5 py-2 bg-emerald-600/15 border-b border-emerald-200 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="h-4 w-4 text-emerald-700" />
                          <span className="text-xs font-bold text-emerald-700">
                            Layar Pembayaran Aman AliBank ({activeTx.entryModeLabel})
                          </span>
                        </div>
                        <Badge className="bg-emerald-600 text-white text-[10px]">LIVE</Badge>
                      </div>

                      {(quickCopyPan || quickCopyExpiry) && (
                        <div className="px-3 py-2 bg-white border-b border-[#DFDAD0] flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold text-[#666666]">Isi Cepat NFC:</span>
                          {quickCopyPan && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-[11px] border-[#DFDAD0] bg-[#FAF9F6] text-[#222222]"
                              onClick={() => {
                                if ((window as any).AndroidBridge?.copyToClipboard) {
                                  (window as any).AndroidBridge.copyToClipboard(quickCopyPan);
                                } else {
                                  navigator.clipboard?.writeText(quickCopyPan).catch(() => {});
                                }
                                toast({ title: "Nomor Kartu Disalin", description: "Tempel pada kolom Nomor Kartu di bawah." });
                              }}
                            >
                              Salin No. Kartu
                            </Button>
                          )}
                          {quickCopyExpiry && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-[11px] border-[#DFDAD0] bg-[#FAF9F6] text-[#222222]"
                              onClick={() => {
                                const m = quickCopyExpiry.match(/^(\d{4})-(\d{2})$/);
                                const mmYy = m ? `${m[2]}/${m[1].slice(-2)}` : quickCopyExpiry;
                                if ((window as any).AndroidBridge?.copyToClipboard) {
                                  (window as any).AndroidBridge.copyToClipboard(mmYy);
                                } else {
                                  navigator.clipboard?.writeText(mmYy).catch(() => {});
                                }
                                toast({ title: `Expiry (${mmYy}) Disalin`, description: "Tempel pada kolom Masa Berlaku." });
                              }}
                            >
                              Salin Expiry
                            </Button>
                          )}
                        </div>
                      )}

                      <div className="w-full h-[460px] bg-white">
                        <iframe
                          src={paymentUrl}
                          title="AliBank Secure Payment Terminal"
                          className="w-full h-full border-0"
                          allow="payment *"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        onClick={copyPaymentLink}
                        className="border-[#DFDAD0] bg-[#FAF9F6] text-[#222222] hover:bg-[#F4F1EA]"
                      >
                        {copiedUrl ? <Check className="h-4 w-4 mr-1.5 text-emerald-700" /> : <Copy className="h-4 w-4 mr-1.5" />}
                        {copiedUrl ? "Tersalin" : "Salin Link"}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={checkLiveStatus}
                        className="border-[#DFDAD0] bg-[#FAF9F6] text-[#222222] hover:bg-[#F4F1EA]"
                      >
                        <RefreshCw className="h-4 w-4 mr-1.5" />
                        Cek Status Live
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-[#DFDAD0] text-xs text-[#666666]">
                  <span>Status diperiksa otomatis tiap 3,5 detik</span>
                  <button onClick={resetTerminal} className="text-rose-700 hover:underline font-semibold">
                    Batalkan & Kembali
                  </button>
                </div>
              </Card>
            )}

            {/* ================= STEP 4: TRANSAKSI BERHASIL & STRUK ================= */}
            {step === "approved" && activeTx && (
              <Card className="bg-white border-[#F4B728]/50 p-5 rounded-2xl space-y-4">
                <div className="text-center space-y-1.5">
                  <div className="mx-auto w-14 h-14 rounded-full bg-emerald-50 flex items-center justify-center">
                    <CheckCircle2 className="h-8 w-8 text-emerald-700" />
                  </div>
                  <h2 className="font-serif text-xl font-bold text-[#111111]">Pembayaran Disetujui</h2>
                  <p className="text-2xl font-mono font-bold text-emerald-700">
                    {formatRupiah(activeTx.amountIdr)}
                  </p>
                  <p className="text-xs text-[#666666]">
                    {activeTx.entryModeLabel} • Approval: {activeTx.approvalCode || "-"}
                  </p>
                </div>

                <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3.5 text-xs font-mono space-y-1.5 text-[#444444]">
                  <div className="flex justify-between">
                    <span className="text-[#777777]">Order ID</span>
                    <span>{activeTx.orderId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#777777]">RRN / Trace</span>
                    <span>
                      {activeTx.rrn || "-"} / {activeTx.stan || "-"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#777777]">Channel</span>
                    <span>{activeTx.paymentChannel || activeTx.mode}</span>
                  </div>
                  {activeTx.maskedPan && (
                    <div className="flex justify-between">
                      <span className="text-[#777777]">Kartu</span>
                      <span>
                        {activeTx.maskedPan} ({activeTx.cardBrand})
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    onClick={() => handlePrintReceipt(activeTx)}
                    className="h-11 bg-[#111111] hover:bg-black text-white font-semibold"
                  >
                    <Printer className="h-4 w-4 mr-1.5" />
                    Cetak Struk EDC
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      const txt = formatThermalReceiptText(activeTx, edcConfig);
                      if ((window as any).AndroidBridge?.shareText) {
                        (window as any).AndroidBridge.shareText(txt);
                      } else if (navigator.share) {
                        navigator.share({ title: `Struk ${activeTx.orderId}`, text: txt }).catch(() => {});
                      } else {
                        navigator.clipboard?.writeText(txt).catch(() => {});
                        toast({ title: "Struk Disalin", description: "Teks struk disalin ke clipboard." });
                      }
                    }}
                    className="h-11 border-[#DFDAD0] bg-[#FAF9F6] text-[#222222] hover:bg-[#F4F1EA]"
                  >
                    <Share2 className="h-4 w-4 mr-1.5" />
                    Bagikan Struk
                  </Button>
                </div>

                <Button
                  variant="ghost"
                  onClick={resetTerminal}
                  className="w-full text-[#444444] hover:text-[#111111] hover:bg-[#F4F1EA]"
                >
                  Transaksi Baru
                </Button>
              </Card>
            )}
          </>
        )}

        {/* ================= TAB 2: SHIFT & SETTLEMENT ================= */}
        {activeTab === "settlement" && (
          <div className="space-y-4">
            <Card className="bg-white border-[#DFDAD0] p-4 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-sm font-bold text-[#111111]">Ringkasan Shift Hari Ini</h2>
                  <p className="text-xs text-[#666666]">{summary?.date || new Date().toISOString().slice(0, 10)}</p>
                </div>
                <Button
                  size="sm"
                  onClick={handleCloseBatch}
                  className="bg-[#111111] hover:bg-black text-white text-xs"
                >
                  <Receipt className="h-3.5 w-3.5 mr-1.5" />
                  Close Batch Settlement
                </Button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3">
                  <div className="text-[11px] text-[#666666]">Sukses</div>
                  <div className="text-base font-bold text-emerald-700">
                    {formatRupiah(summary?.totalApprovedIdr || 0)}
                  </div>
                  <div className="text-[10px] text-[#777777]">{summary?.totalApprovedCount || 0} trx</div>
                </div>
                <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3">
                  <div className="text-[11px] text-[#666666]">Pending</div>
                  <div className="text-base font-bold text-amber-700">{summary?.totalPendingCount || 0}</div>
                  <div className="text-[10px] text-[#777777]">Menunggu</div>
                </div>
                <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3">
                  <div className="text-[11px] text-[#666666]">Void</div>
                  <div className="text-base font-bold text-rose-700">
                    {formatRupiah(summary?.totalVoidIdr || 0)}
                  </div>
                  <div className="text-[10px] text-[#777777]">{summary?.totalVoidCount || 0} trx</div>
                </div>
              </div>
            </Card>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#666666]">
                  Riwayat Transaksi Terminal ({history.length})
                </h3>
                <button
                  onClick={loadShiftData}
                  className="text-xs text-emerald-700 flex items-center gap-1 hover:underline"
                >
                  <RefreshCw className={cn("h-3 w-3", loadingShift && "animate-spin")} />
                  Segarkan
                </button>
              </div>

              {history.length === 0 ? (
                <Card className="bg-white border-[#DFDAD0] p-6 text-center text-xs text-[#666666]">
                  Belum ada transaksi EDC pada perangkat ini.
                </Card>
              ) : (
                history.map((tx) => (
                  <Card
                    key={tx.orderId}
                    className="bg-white border-[#DFDAD0] p-3.5 rounded-xl flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#111111]">{formatRupiah(tx.amountIdr)}</span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px]",
                            tx.status === "APPROVED"
                              ? "border-[#F4B728]/50 text-emerald-700"
                              : tx.status === "VOIDED"
                              ? "border-rose-500/40 text-rose-700"
                              : "border-amber-300 text-amber-800"
                          )}
                        >
                          {tx.status}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-[#666666] truncate mt-0.5">
                        {tx.entryModeLabel} • {tx.orderId}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handlePrintReceipt(tx)}
                        className="h-8 w-8 text-[#444444] hover:text-[#111111] hover:bg-[#F4F1EA]"
                        title="Cetak Struk"
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                      {tx.status !== "VOIDED" && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleVoidTx(tx.orderId)}
                          className="h-8 w-8 text-rose-700 hover:text-rose-700 hover:bg-rose-50"
                          title="Void Transaksi"
                        >
                          <Ban className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </Card>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 3: PENGATURAN EDC ================= */}
        {activeTab === "settings" && (
          <Card className="bg-white border-[#DFDAD0] p-5 rounded-2xl space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-700" />
              <h2 className="font-serif text-sm font-bold text-[#111111]">Profil Terminal & Kepatuhan Acquirer</h2>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="text-xs text-[#666666] block mb-1">Nama Merchant di Struk</label>
                <input
                  type="text"
                  value={edcConfig.merchantName}
                  onChange={(e) => setEdcConfig({ ...edcConfig, merchantName: e.target.value })}
                  className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3 py-2 text-[#111111]"
                />
              </div>
              <div>
                <label className="text-xs text-[#666666] block mb-1">Alamat Merchant</label>
                <input
                  type="text"
                  value={edcConfig.merchantAddress}
                  onChange={(e) => setEdcConfig({ ...edcConfig, merchantAddress: e.target.value })}
                  className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3 py-2 text-[#111111]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#666666] block mb-1">Merchant ID (MID)</label>
                  <input
                    type="text"
                    value={edcConfig.merchantId}
                    onChange={(e) => setEdcConfig({ ...edcConfig, merchantId: e.target.value })}
                    className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3 py-2 font-mono text-[#111111]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#666666] block mb-1">Terminal ID (TID)</label>
                  <input
                    type="text"
                    value={edcConfig.terminalId}
                    onChange={(e) => setEdcConfig({ ...edcConfig, terminalId: e.target.value })}
                    className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3 py-2 font-mono text-[#111111]"
                  />
                </div>
              </div>

              {pairedPrinters.length > 0 && (
                <div>
                  <label className="text-xs text-[#666666] block mb-1">Printer Thermal Bluetooth EDC</label>
                  <select
                    value={selectedPrinterAddr}
                    onChange={(e) => setSelectedPrinterAddr(e.target.value)}
                    className="w-full rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] px-3 py-2 text-[#111111]"
                  >
                    {pairedPrinters.map((p) => (
                      <option key={p.address} value={p.address}>
                        {p.name} ({p.address})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[#111111]">Izin Acquirer MID untuk 2DS (MOTO) & MKI</div>
                  <div className="text-[11px] text-[#666666]">
                    Jika nonaktif, transaksi 2DS/MKI otomatis diarahkan aman ke verifikasi 3D-Secure AliBank.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={edcConfig.allowMotoMki}
                  onChange={(e) => setEdcConfig({ ...edcConfig, allowMotoMki: e.target.checked })}
                  className="h-5 w-5 accent-emerald-500"
                />
              </div>
            </div>

            <Button
              onClick={handleSaveConfig}
              className="w-full h-11 bg-[#111111] hover:bg-black text-white font-semibold"
            >
              Simpan Konfigurasi Terminal
            </Button>
          </Card>
        )}
      </main>
    </div>
  );
}
