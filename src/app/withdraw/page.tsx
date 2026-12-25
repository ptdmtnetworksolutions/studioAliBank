"use client";

import { Navbar } from "@/components/layout/Navbar";
import { Sidebar } from "@/components/layout/Sidebar";
import { 
  ArrowDownToLine, 
  Banknote, 
  Building2, 
  CheckCircle2, 
  ChevronRight, 
  ChevronLeft,
  HelpCircle, 
  Loader2, 
  ShieldCheck,
  Wallet,
  AlertCircle,
  Clock,
  XCircle,
  RotateCcw,
  History,
  Lock,
  ShieldAlert
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { useState, useMemo, useEffect } from "react";
import { useUser, useDoc, useCollection, useFirestore, useMemoFirebase } from "@/firebase";
import { doc, increment, collection, serverTimestamp, query, orderBy, limit, where, getDoc } from "firebase/firestore";
import { proxyUpdateDoc, proxyAddDoc } from "@/lib/firestore-proxy-client";
import { useToast } from "@/hooks/use-toast";
import { useRouter } from "next/navigation";
import { 
  Tooltip, 
  TooltipContent, 
  TooltipProvider, 
  TooltipTrigger 
} from "@/components/ui/tooltip";

const MIN_WITHDRAW_IDR = 50000;

const availableBanks = [
  { id: "bca", name: "Bank Central Asia (BCA)" },
  { id: "mandiri", name: "Bank Mandiri" },
  { id: "bni", name: "Bank Negara Indonesia (BNI)" },
  { id: "bri", name: "Bank Rakyat Indonesia (BRI)" },
  { id: "bsi", name: "Bank Syariah Indonesia (BSI)" },
  { id: "seabank", name: "SeaBank Indonesia" },
  { id: "jago", name: "Bank Jago" },
  { id: "cimb", name: "CIMB Niaga" },
  { id: "permata", name: "Bank Permata" },
  { id: "danamon", name: "Bank Danamon" },
  { id: "btn", name: "Bank Tabungan Negara (BTN)" },
  { id: "nobu", name: "Bank Nationalnobu (Nobu)" },
  { id: "dana", name: "E-Wallet DANA" },
  { id: "ovo", name: "E-Wallet OVO" },
  { id: "gopay", name: "E-Wallet GoPay" },
  { id: "shopeepay", name: "E-Wallet ShopeePay" },
];

export default function WithdrawPage() {
  const { user } = useUser();
  const db = useFirestore();
  const router = useRouter();
  const { toast } = useToast();

  const [amount, setAmount] = useState("");
  const [targetBank, setTargetBank] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [step, setStep] = useState<'form' | 'confirmation' | 'success'>('form');

  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(true);

  useEffect(() => {
    setMounted(true);
    const handleResize = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const userDocRef = useMemoFirebase(() => (!db || !user) ? null : doc(db, "users", user.uid), [db, user]);
  const { data: userData } = useDoc(userDocRef);

  const txQuery = useMemoFirebase(
    () => (!db || !user) ? null : query(collection(db, "users", user.uid, "transactions"), orderBy("timestamp", "desc"), limit(30)),
    [db, user]
  );
  const { data: recentTx } = useCollection(txQuery);

  const withdrawReqQuery = useMemoFirebase(
    () => (!db || !user) ? null : query(collection(db, "topup_requests"), where("userId", "==", user.uid)),
    [db, user]
  );
  const { data: userClearingRequests } = useCollection(withdrawReqQuery);

  const withdrawHistory = useMemo(() => {
    if (!recentTx) return [];
    return recentTx.filter(
      (t: any) =>
        t.category === "Withdraw" ||
        (typeof t.description === "string" && t.description.startsWith("Withdraw:"))
    ).slice(0, 6);
  }, [recentTx]);

  const selectedBankName = useMemo(() => {
    return availableBanks.find((b) => b.id === targetBank)?.name || targetBank.toUpperCase();
  }, [targetBank]);

  const handleReviewWithdraw = () => {
    if (userData?.isSuspended) {
      toast({
        variant: "destructive",
        title: "Akun Ditangguhkan",
        description: userData.securityLockReason || "Akun Anda sedang dibekukan oleh sistem keamanan AliBank. Penarikan dana tidak dapat dilakukan.",
      });
      return;
    }
    if (userData?.tier === "Suspended (Debt)") {
      toast({
        variant: "destructive",
        title: "Kewajiban Belum Diselesaikan",
        description: "Akun Anda memiliki kewajiban penyelesaian tagihan. Silakan selesaikan restrukturisasi sebelum melakukan penarikan.",
      });
      return;
    }
    if (userData?.kycStatus !== 'verified') {
      toast({
        variant: "destructive",
        title: "Verifikasi Identitas (KYC) Diperlukan",
        description: "Demi kepatuhan regulasi perbankan, penarikan dana mewajibkan akun terverifikasi KYC. Silakan verifikasi identitas Anda di menu Pengaturan.",
      });
      return;
    }

    const cleanAcc = accountNumber.replace(/\D/g, "");
    const numAmount = parseFloat(amount);

    if (!targetBank) {
      toast({ variant: "destructive", title: "Pilih Bank Tujuan", description: "Silakan pilih bank atau e-wallet tujuan pencairan." });
      return;
    }
    if (cleanAcc.length < 6) {
      toast({ variant: "destructive", title: "Nomor Rekening Tidak Valid", description: "Masukkan nomor rekening atau nomor e-wallet yang valid (minimal 6 digit angka)." });
      return;
    }
    if (accountName.trim().length < 2) {
      toast({ variant: "destructive", title: "Nama Pemilik Rekening Wajib Diisi", description: "Masukkan nama lengkap sesuai buku tabungan atau akun tujuan." });
      return;
    }
    if (isNaN(numAmount) || numAmount < MIN_WITHDRAW_IDR) {
      toast({ variant: "destructive", title: "Nominal Minimum Rp 50.000", description: `Minimum penarikan tunai adalah Rp ${MIN_WITHDRAW_IDR.toLocaleString("id-ID")}.` });
      return;
    }
    if (numAmount > (userData?.totalBalance || 0)) {
      toast({ variant: "destructive", title: "Saldo Tidak Cukup", description: "Saldo IDR Anda tidak mencukupi untuk penarikan ini." });
      return;
    }

    setAccountNumber(cleanAcc);
    setStep("confirmation");
  };

  const handleWithdraw = async () => {
    if (isProcessing) return;
    if (!user || !db || !userDocRef || !userData) return;

    if (userData.isSuspended) {
      toast({
        variant: "destructive",
        title: "Akun Ditangguhkan",
        description: userData.securityLockReason || "Akun Anda sedang dibekukan oleh sistem keamanan AliBank.",
      });
      return;
    }

    const numAmount = parseFloat(amount);
    const cleanAccountNumber = accountNumber.replace(/\D/g, "");
    if (isNaN(numAmount) || numAmount < MIN_WITHDRAW_IDR) {
      toast({ variant: "destructive", title: "Nominal Tidak Valid", description: `Minimum penarikan adalah Rp ${MIN_WITHDRAW_IDR.toLocaleString("id-ID")}.` });
      return;
    }
    
    if (numAmount > (userData.totalBalance || 0)) {
      toast({ variant: "destructive", title: "Saldo Tidak Cukup", description: "Saldo IDR Anda tidak mencukupi untuk penarikan ini." });
      return;
    }

    setIsProcessing(true);
    try {
      // 1. Update Saldo User (Potong Saldo Langsung)
      await proxyUpdateDoc(userDocRef, {
        totalBalance: increment(-numAmount)
      });

      // 2. Catat Transaksi dengan status PENDING untuk Verifikasi Gateway
      const txDoc = await proxyAddDoc(collection(db, "users", user.uid, "transactions"), {
        date: new Date().toISOString(),
        description: `Withdraw: ${selectedBankName} (${cleanAccountNumber} a.n. ${accountName.trim()})`,
        category: "Withdraw",
        asset: "IDR",
        amount: numAmount,
        type: "expense",
        status: "pending", 
        bankDetails: {
          bank: targetBank,
          bankName: selectedBankName,
          accountNumber: cleanAccountNumber,
          accountName: accountName.trim()
        },
        timestamp: serverTimestamp()
      });

      // 3. Masukkan ke Antrean Pusat Kliring Admin (topup_requests dengan type: 'withdraw')
      await proxyAddDoc(collection(db, "topup_requests"), {
        type: "withdraw",
        userId: user.uid,
        userName: userData.name || user.displayName || user.email?.split("@")[0] || "Nasabah AliBank",
        userEmail: user.email || "",
        asset: "IDR",
        amount: numAmount,
        totalToTransfer: numAmount,
        txDocId: txDoc.id,
        bankDetails: {
          bank: targetBank,
          bankName: selectedBankName,
          accountNumber: cleanAccountNumber,
          accountName: accountName.trim()
        },
        status: "pending",
        createdAt: serverTimestamp(),
        timestamp: serverTimestamp()
      });

      // 4. LOG AUDIT GLOBAL (KEBUTUHAN MONITORING ADMIN)
      await proxyAddDoc(collection(db, "system", "audit", "global_transactions"), {
        id: `WD-REQ-${Date.now()}`,
        txDocId: txDoc.id,
        category: "Withdraw",
        amountIdr: numAmount,
        description: `Withdraw Request: Rp ${numAmount.toLocaleString('id-ID')} ke ${selectedBankName} (${cleanAccountNumber} a.n. ${accountName.trim()}). Status: PENDING.`,
        status: "pending_verification",
        timestamp: serverTimestamp(),
        userEmail: user.email
      });

      // 5. Kirim Notifikasi
      await proxyAddDoc(collection(db, "users", user.uid, "notifications"), {
        title: "Permintaan Penarikan Diterima",
        message: `Penarikan Rp ${numAmount.toLocaleString('id-ID')} ke ${selectedBankName} (${cleanAccountNumber}) sedang diverifikasi oleh Pusat Kliring AliBank Node.`,
        type: "info",
        category: "transaksi",
        actionUrl: "/transactions/history",
        read: false,
        createdAt: new Date().toISOString()
      });

      setStep('success');
      toast({ title: "Permintaan Dikirim", description: "Dana Anda telah masuk ke antrean Pusat Kliring untuk segera dicairkan." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Gagal", description: err.message });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancelPendingWithdraw = async (tx: any) => {
    if (!user || !db || !userDocRef || cancellingId) return;

    setCancellingId(tx.id);
    try {
      // 1. Verifikasi langsung ke server Firestore agar kebal race condition
      const txRef = doc(db, "users", user.uid, "transactions", tx.id);
      const txSnap = await getDoc(txRef);
      if (!txSnap.exists()) {
        throw new Error("Data transaksi tidak ditemukan.");
      }
      const freshTx = txSnap.data();
      if (freshTx.status !== "pending") {
        throw new Error(
          freshTx.status === "success" || freshTx.status === "approved"
            ? "Permintaan penarikan ini sudah dicairkan oleh admin dan tidak dapat dibatalkan."
            : "Permintaan penarikan ini sudah tidak dalam status pending."
        );
      }

      // 2. Batalkan tiket kliring di topup_requests
      const matchingReq = userClearingRequests?.find(
        (r: any) => r.type === "withdraw" && (r.txDocId === tx.id || (r.status === "pending" && Number(r.amount) === Number(tx.amount)))
      );
      if (matchingReq) {
        const reqRef = doc(db, "topup_requests", matchingReq.id);
        const reqSnap = await getDoc(reqRef);
        if (reqSnap.exists() && reqSnap.data().status !== "pending") {
          throw new Error("Permintaan penarikan ini sudah diproses oleh Pusat Kliring.");
        }
        await proxyUpdateDoc(reqRef, {
          status: "rejected",
          rejectedReason: "Dibatalkan oleh nasabah."
        });
      }

      const refundAmount = Number(freshTx.amount || tx.amount) || 0;
      if (refundAmount > 0) {
        await proxyUpdateDoc(userDocRef, {
          totalBalance: increment(refundAmount)
        });
      }

      // 3. Update status mutasi transaksi tetap kategori 'Withdraw' (hindari kategori 'Adjustment')
      await proxyUpdateDoc(txRef, {
        status: "rejected",
        category: "Withdraw",
        description: `${freshTx.description || tx.description} [DIBATALKAN NASABAH]`
      });

      await proxyAddDoc(collection(db, "users", user.uid, "notifications"), {
        title: "Penarikan Dibatalkan & Saldo Dikembalikan",
        message: `Permintaan penarikan Rp ${refundAmount.toLocaleString("id-ID")} telah dibatalkan dan dana dikembalikan utuh ke saldo utama Anda.`,
        type: "info",
        category: "transaksi",
        actionUrl: "/transactions/history",
        read: false,
        createdAt: new Date().toISOString()
      });

      toast({
        title: "Penarikan Dibatalkan",
        description: `Dana Rp ${refundAmount.toLocaleString("id-ID")} telah dikembalikan ke saldo IDR Anda.`
      });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Gagal Membatalkan", description: err.message });
    } finally {
      setCancellingId(null);
    }
  };

  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  // ─── MOBILE RENDERING ──────────────────────────────────────────────────────
  if (isMobile) {
    if (step === 'success') return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF9F6] p-4 animate-in zoom-in duration-500">
        <div className="w-24 h-24 rounded-full bg-amber-100 flex items-center justify-center mb-6">
          <Clock className="w-12 h-12 text-amber-600 animate-pulse" />
        </div>
        <h2 className="text-3xl font-serif font-bold text-accent text-center tracking-tight mb-2">Sedang Diproses</h2>
        <Card className="w-full max-w-sm liquid-glass border-none rounded-2xl p-8 mb-8 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">Status: Pending Verification</p>
          <p className="text-3xl font-semibold text-primary">Rp {parseFloat(amount).toLocaleString('id-ID')}</p>
          <div className="mt-4 pt-4 border-t border-primary/5 text-[10px] font-bold text-muted-foreground uppercase leading-relaxed">
            Dana akan masuk ke rekening {targetBank.toUpperCase()} ({accountNumber}) setelah diverifikasi oleh AliBank V3 Node (Estimasi 5-15 menit).
          </div>
        </Card>
        <Button className="w-full max-w-sm h-14 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-2xl shadow-xl animate-bounce" onClick={() => router.push('/')}>
          Kembali ke Dashboard
        </Button>
      </div>
    );

    return (
      <TooltipProvider>
        <div className="min-h-screen pb-32 bg-[#FAF9F6]">
          <Navbar />
          
          <main className="container mx-auto px-4 max-w-4xl pt-4">
            <header className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-[#111111] hover:bg-[#222222] text-white flex items-center justify-center shadow-xl p-3">
                  <ArrowDownToLine className="text-white w-8 h-8" />
                </div>
                <div>
                  <h1 className="text-3xl font-serif font-bold text-accent tracking-tight">Withdraw Assets</h1>
                  <p className="text-muted-foreground text-sm font-medium">Cairkan likuiditas IDR ke rekening bank riil Anda.</p>
                </div>
              </div>
              <Badge className="bg-primary/10 text-primary border-primary/20 px-4 py-2 rounded-full font-bold uppercase tracking-widest text-[10px]">
                V3 Node Verification Active
              </Badge>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-8 space-y-6">
                <Card className="liquid-glass border-none rounded-2xl p-8 space-y-8 shadow-2xl">
                  {step === 'form' ? (
                    <>
                      {userData?.isSuspended && (
                        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-3">
                          <Lock className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs font-semibold uppercase text-rose-500 tracking-tight">Akun Dibekukan Sementara</p>
                            <p className="text-[10px] text-muted-foreground font-bold mt-0.5">
                              {userData.securityLockReason || "Akun Anda sedang ditangguhkan oleh sistem keamanan AliBank (Audit Forensik / Rekonsiliasi). Penarikan dana dibekukan."}
                            </p>
                          </div>
                        </div>
                      )}

                      {!userData?.isSuspended && userData?.kycStatus !== 'verified' && (
                        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                            <div>
                              <p className="text-xs font-semibold uppercase text-amber-500 tracking-tight">Verifikasi KYC Diperlukan</p>
                              <p className="text-[10px] text-muted-foreground font-bold mt-0.5">
                                Sesuai regulasi perbankan, penarikan dana mewajibkan verifikasi identitas (KTP).
                              </p>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => router.push('/settings/kyc')}
                            className="h-8 px-3 rounded-xl bg-[#111111] hover:bg-[#222222] text-white text-[9px] font-semibold uppercase shrink-0"
                          >
                            Verifikasi
                          </Button>
                        </div>
                      )}

                      <div className="space-y-6">
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground ml-1">Pilih Bank Tujuan</label>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <HelpCircle className="w-3.5 h-3.5 text-muted-foreground/40 cursor-help" />
                              </TooltipTrigger>
                              <TooltipContent className="bg-accent text-white border-none p-3 rounded-xl max-w-xs">
                                <p className="text-[10px] font-bold">Pilih institusi perbankan tempat dana Anda akan dikirimkan.</p>
                              </TooltipContent>
                            </Tooltip>
                          </div>
                          <Select onValueChange={setTargetBank} value={targetBank}>
                            <SelectTrigger className="h-14 rounded-2xl liquid-glass border-none font-bold text-sm">
                              <SelectValue placeholder="Pilih Bank..." />
                            </SelectTrigger>
                            <SelectContent className="rounded-2xl border-none liquid-glass">
                              {availableBanks.map((bank) => (
                                <SelectItem key={bank.id} value={bank.id} className="font-bold text-xs uppercase">{bank.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div className="space-y-2">
                            <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground ml-1">Nomor Rekening / E-Wallet</label>
                            <Input 
                              placeholder="0000000000"
                              value={accountNumber}
                              onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
                              className="h-14 rounded-2xl liquid-glass border-none font-semibold"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground ml-1">Nama Pemilik Rekening</label>
                            <Input 
                              placeholder="Sesuai Buku Tabungan"
                              value={accountName}
                              onChange={(e) => setAccountName(e.target.value)}
                              className="h-14 rounded-2xl liquid-glass border-none font-semibold"
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground ml-1">Jumlah Penarikan (IDR)</label>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <HelpCircle className="w-3.5 h-3.5 text-muted-foreground/40 cursor-help" />
                              </TooltipTrigger>
                              <TooltipContent className="bg-accent text-white border-none p-3 rounded-xl max-w-xs">
                                <p className="text-[10px] font-bold">Masukkan jumlah nominal yang ingin Anda tarik. Minimum penarikan adalah Rp 50.000.</p>
                              </TooltipContent>
                            </Tooltip>
                          </div>
                          <div className="relative">
                            <span className="absolute left-6 top-1/2 -translate-y-1/2 text-2xl font-semibold text-[#666666]">Rp</span>
                            <Input 
                              type="number" 
                              placeholder="0"
                              value={amount}
                              onChange={(e) => setAmount(e.target.value)}
                              className="h-20 pl-16 text-3xl font-semibold rounded-3xl liquid-glass border-none focus:ring-primary/20"
                            />
                          </div>
                          <div className="flex flex-wrap gap-2 pt-1">
                            {[50000, 100000, 250000, 500000, 1000000].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setAmount(String(preset))}
                                className="px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-[9px] font-semibold uppercase tracking-wider transition-colors"
                              >
                                Rp {(preset / 1000).toLocaleString("id-ID")}rb
                              </button>
                            ))}
                          </div>
                          <div className="flex justify-between px-1 pt-1">
                            <p className="text-[9px] font-semibold text-muted-foreground uppercase">Saldo Tersedia: Rp {userData?.totalBalance?.toLocaleString('id-ID') || "0"}</p>
                            <button 
                              type="button"
                              onClick={() => setAmount(userData?.totalBalance?.toString() || "0")}
                              className="text-[9px] font-semibold text-primary uppercase hover:underline"
                            >
                              Tarik Semua
                            </button>
                          </div>
                        </div>
                      </div>

                      <Button 
                        onClick={handleReviewWithdraw}
                        disabled={!amount || !targetBank || !accountNumber || !accountName}
                        className="w-full h-16 bg-[#111111] hover:bg-[#222222] text-white text-lg font-semibold uppercase rounded-3xl shadow-xl flex items-center justify-center gap-3 transition-all active:scale-95"
                      >
                        REVIEW PENARIKAN <ChevronRight className="w-5 h-5" />
                      </Button>
                    </>
                  ) : (
                    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
                      <div className="text-center space-y-2">
                        <h3 className="text-xl font-semibold uppercase text-accent">Konfirmasi Penarikan</h3>
                        <p className="text-xs text-muted-foreground font-medium">Pastikan data berikut sudah benar sebelum eksekusi.</p>
                      </div>

                      <div className="space-y-4 p-6 rounded-2xl bg-primary/5 border border-primary/10">
                        <div className="flex justify-between py-2 border-b border-primary/5">
                          <span className="text-[10px] font-semibold uppercase text-muted-foreground">Bank Tujuan</span>
                          <span className="text-sm font-semibold text-accent">{selectedBankName}</span>
                        </div>
                        <div className="flex justify-between py-2 border-b border-primary/5">
                          <span className="text-[10px] font-semibold uppercase text-muted-foreground">No. Rekening</span>
                          <span className="text-sm font-semibold text-accent">{accountNumber}</span>
                        </div>
                        <div className="flex justify-between py-2 border-b border-primary/5">
                          <span className="text-[10px] font-semibold uppercase text-muted-foreground">Atas Nama</span>
                          <span className="text-sm font-semibold text-accent">{accountName}</span>
                        </div>
                        <div className="flex justify-between py-4">
                          <span className="text-sm font-semibold uppercase text-accent">Total Dicairkan</span>
                          <span className="text-2xl font-semibold text-primary">Rp {parseFloat(amount).toLocaleString('id-ID')}</span>
                        </div>
                      </div>

                      <div className="flex gap-4">
                        <Button 
                          variant="ghost" 
                          onClick={() => setStep('form')}
                          className="flex-1 h-14 rounded-2xl font-bold uppercase text-[10px] tracking-widest"
                        >
                          Kembali
                        </Button>
                        <Button 
                          onClick={handleWithdraw}
                          disabled={isProcessing}
                          className="flex-[2] h-14 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-2xl shadow-lg"
                        >
                          {isProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : "KONFIRMASI PENARIKAN"}
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>

                {withdrawHistory.length > 0 && (
                  <Card className="liquid-glass border-none rounded-2xl p-6 space-y-4 shadow-xl">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <History className="w-4 h-4 text-primary" />
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-accent">Riwayat & Status Penarikan</h4>
                      </div>
                      <Badge variant="outline" className="text-[8px] font-semibold uppercase border-primary/20 text-primary">
                        Real-time Kliring
                      </Badge>
                    </div>
                    <div className="space-y-3">
                      {withdrawHistory.map((tx: any) => (
                        <div key={tx.id} className="p-4 rounded-2xl bg-[#FAF9F6]/60 border border-[#DFDAD0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-xs font-semibold uppercase text-foreground">{tx.description}</p>
                            <p className="text-[10px] font-bold text-muted-foreground">
                              {tx.date ? new Date(tx.date).toLocaleString("id-ID") : "Baru saja"}
                            </p>
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-3">
                            <div className="text-right">
                              <p className="text-sm font-semibold text-primary">Rp {(Number(tx.amount) || 0).toLocaleString("id-ID")}</p>
                              {tx.status === "pending" ? (
                                <Badge className="bg-amber-500/15 text-amber-500 border-none text-[8px] font-semibold uppercase">Menunggu Kliring</Badge>
                              ) : tx.status === "rejected" ? (
                                <Badge className="bg-rose-500/15 text-rose-500 border-none text-[8px] font-semibold uppercase">Dibatalkan / Refunded</Badge>
                              ) : (
                                <Badge className="bg-emerald-500/15 text-emerald-500 border-none text-[8px] font-semibold uppercase">Dicairkan</Badge>
                              )}
                            </div>
                            {tx.status === "pending" && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={cancellingId === tx.id}
                                onClick={() => handleCancelPendingWithdraw(tx)}
                                className="h-9 px-3 rounded-xl text-[9px] font-semibold uppercase border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                              >
                                {cancellingId === tx.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><RotateCcw className="w-3 h-3 mr-1" /> Batalkan</>}
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}
              </div>

              <div className="lg:col-span-4 space-y-6">
                <Card className="bg-white border border-[#DFDAD0] text-[#111111] shadow-sm rounded-2xl p-8">
                  <div className="flex items-center gap-2 mb-6">
                    <ShieldCheck className="w-6 h-6 text-primary" />
                    <h4 className="text-sm font-semibold uppercase tracking-tight">Withdraw Policy</h4>
                  </div>
                  <ul className="space-y-4">
                    <li className="flex gap-3">
                      <div className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                      <p className="text-[10px] font-bold text-white/70 leading-relaxed uppercase">
                        SETIAP PENARIKAN HARUS MELEWATI VERIFIKASI ALI-NODE V3 UNTUK KEAMANAN ASET.
                      </p>
                    </li>
                    <li className="flex gap-3">
                      <div className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                      <p className="text-[10px] font-bold text-white/70 leading-relaxed uppercase">
                        BIAYA PENARIKAN: <strong className="font-bold text-[#111111]">GRATIS (0%)</strong>. ESTIMASI MASUK KE BANK: 5-15 MENIT.
                      </p>
                    </li>
                  </ul>
                </Card>

                <Card className="liquid-glass rounded-2xl p-6 space-y-4 border-primary/10">
                  <div className="flex items-center gap-3 text-accent">
                    <AlertCircle className="w-5 h-5 text-primary" />
                    <h4 className="text-[10px] font-semibold uppercase tracking-widest">Informasi Riil</h4>
                  </div>
                  <p className="text-[9px] text-muted-foreground font-medium leading-relaxed">
                    Untuk pengiriman dana <strong className="font-semibold text-[#111111]">secara riil</strong> ke rekening bank fisik, transaksi diproses melalui Sistem Kliring Otomatis AliBank dan verifikasi keamanan node.
                  </p>
                </Card>
              </div>
            </div>
          </main>
        </div>
      </TooltipProvider>
    );
  }

  // ─── DESKTOP RENDERING ─────────────────────────────────────────────────────
  return (
    <TooltipProvider>
      <div className="min-h-screen bg-[#FAF9F6] text-[#111111] flex font-body selection:bg-primary/30 w-full">
        {/* SIDEBAR NAVIGATION */}
        <Sidebar />

        {/* MAIN CONTAINER */}
        <main className="lg:ml-64 flex-1 flex flex-col min-w-0 bg-[#FAF9F6] text-[#111111]">
          {/* HEADER */}
          <header className="h-20 bg-white/95 backdrop-blur-md border-b border-[#DFDAD0] flex items-center justify-between px-4 sm:px-6 lg:px-8 sticky top-0 z-40">
            <div className="flex items-center gap-4">
              <h2 className="text-xl font-serif font-bold text-foreground tracking-tight">Tarik Tunai</h2>
              <Badge className="bg-primary/10 text-primary border-primary/20 px-3 h-5 rounded-full font-bold uppercase tracking-widest text-[8px]">
                Layanan Perbankan
              </Badge>
            </div>
            <div className="flex items-center gap-6">
              <button className="p-2 hover:bg-muted rounded-full relative" onClick={() => router.back()}>
                <ChevronLeft className="w-5 h-5 text-muted-foreground" />
              </button>
              <div className="w-8 h-8 rounded-full bg-muted overflow-hidden border border-[#DFDAD0]">
                <div className="w-full h-full flex items-center justify-center bg-primary/10 text-primary font-semibold text-[10px] uppercase">
                  {userData?.name?.[0] || user?.email?.[0] || "U"}
                </div>
              </div>
            </div>
          </header>

          {/* CONTAINER CONTENT */}
          <div className="p-8 space-y-8 max-w-[1200px] w-full mx-auto overflow-y-auto">
            {step === 'success' ? (
              <div className="max-w-md mx-auto py-12 flex flex-col items-center justify-center animate-in zoom-in duration-500">
                <div className="w-24 h-24 rounded-full bg-amber-500/10 flex items-center justify-center mb-6">
                  <Clock className="w-12 h-12 text-amber-500 animate-pulse" />
                </div>
                <h2 className="text-3xl font-serif font-bold text-foreground text-center tracking-tight mb-2">Sedang Diproses</h2>
                <Card className="w-full bg-white border border-[#DFDAD0] rounded-2xl p-8 mb-8 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">Status: Pending Verification</p>
                  <p className="text-3xl font-semibold text-primary">Rp {parseFloat(amount).toLocaleString('id-ID')}</p>
                  <div className="mt-4 pt-4 border-t border-[#DFDAD0] text-[10px] font-bold text-muted-foreground uppercase leading-relaxed">
                    Dana akan masuk ke rekening {targetBank.toUpperCase()} ({accountNumber}) setelah diverifikasi oleh AliBank V3 Node (Estimasi 5-15 menit).
                  </div>
                </Card>
                <Button className="w-full h-14 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-2xl shadow-xl" onClick={() => router.push('/')}>
                  Kembali ke Dashboard
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-8 space-y-6">
                  <Card className="bg-white border border-[#DFDAD0] rounded-2xl p-8 space-y-8 shadow-sm">
                    {step === 'form' ? (
                      <>
                        {userData?.isSuspended && (
                          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-3">
                            <Lock className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                            <div>
                              <p className="text-xs font-semibold uppercase text-rose-500 tracking-tight">Akun Dibekukan Sementara</p>
                              <p className="text-[10px] text-muted-foreground font-bold mt-0.5">
                                {userData.securityLockReason || "Akun Anda sedang ditangguhkan oleh sistem keamanan AliBank (Audit Forensik / Rekonsiliasi). Penarikan dana dibekukan."}
                              </p>
                            </div>
                          </div>
                        )}

                        {!userData?.isSuspended && userData?.kycStatus !== 'verified' && (
                          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-xs font-semibold uppercase text-amber-500 tracking-tight">Verifikasi KYC Diperlukan</p>
                                <p className="text-[10px] text-muted-foreground font-bold mt-0.5">
                                  Sesuai regulasi perbankan, penarikan dana mewajibkan verifikasi identitas (KTP).
                                </p>
                              </div>
                            </div>
                            <Button
                              size="sm"
                              onClick={() => router.push('/settings/kyc')}
                              className="h-8 px-3 rounded-xl bg-[#111111] hover:bg-[#222222] text-white text-[9px] font-semibold uppercase shrink-0"
                            >
                              Verifikasi
                            </Button>
                          </div>
                        )}

                        <div className="space-y-6">
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground ml-1">Pilih Bank Tujuan</label>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <HelpCircle className="w-3.5 h-3.5 text-muted-foreground/40 cursor-help" />
                                </TooltipTrigger>
                                <TooltipContent className="bg-white border border-[#DFDAD0] text-foreground p-3 rounded-xl max-w-xs">
                                  <p className="text-[10px] font-bold">Pilih institusi perbankan tempat dana Anda akan dikirimkan.</p>
                                </TooltipContent>
                              </Tooltip>
                            </div>
                            <Select onValueChange={setTargetBank} value={targetBank}>
                              <SelectTrigger className="h-14 rounded-2xl bg-muted border-none font-bold text-sm text-foreground">
                                <SelectValue placeholder="Pilih Bank..." />
                              </SelectTrigger>
                              <SelectContent className="rounded-2xl border border-[#DFDAD0] bg-card">
                                {availableBanks.map((bank) => (
                                  <SelectItem key={bank.id} value={bank.id} className="font-bold text-xs uppercase">{bank.name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-2">
                              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground ml-1">Nomor Rekening / E-Wallet</label>
                              <Input 
                                placeholder="0000000000"
                                value={accountNumber}
                                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
                                className="h-14 rounded-2xl bg-muted border-none font-semibold text-foreground"
                              />
                            </div>
                            <div className="space-y-2">
                              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground ml-1">Nama Pemilik Rekening</label>
                              <Input 
                                placeholder="Sesuai Buku Tabungan"
                                value={accountName}
                                onChange={(e) => setAccountName(e.target.value)}
                                className="h-14 rounded-2xl bg-muted border-none font-semibold text-foreground"
                              />
                            </div>
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground ml-1">Jumlah Penarikan (IDR)</label>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <HelpCircle className="w-3.5 h-3.5 text-muted-foreground/40 cursor-help" />
                                </TooltipTrigger>
                                <TooltipContent className="bg-white border border-[#DFDAD0] text-foreground p-3 rounded-xl max-w-xs">
                                  <p className="text-[10px] font-bold">Masukkan jumlah nominal yang ingin Anda tarik. Minimum penarikan adalah Rp 50.000.</p>
                                </TooltipContent>
                              </Tooltip>
                            </div>
                            <div className="relative">
                              <span className="absolute left-6 top-1/2 -translate-y-1/2 text-2xl font-semibold text-[#666666]">Rp</span>
                              <Input 
                                type="number" 
                                placeholder="0"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                className="h-20 pl-16 text-3xl font-semibold rounded-3xl bg-muted border-none text-foreground focus:ring-primary/20"
                              />
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1">
                              {[50000, 100000, 250000, 500000, 1000000].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setAmount(String(preset))}
                                  className="px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-[9px] font-semibold uppercase tracking-wider transition-colors"
                                >
                                  Rp {(preset / 1000).toLocaleString("id-ID")}rb
                                </button>
                              ))}
                            </div>
                            <div className="flex justify-between px-1 pt-1">
                              <p className="text-[9px] font-semibold text-muted-foreground uppercase">Saldo Tersedia: Rp {userData?.totalBalance?.toLocaleString('id-ID') || "0"}</p>
                              <button 
                                type="button"
                                onClick={() => setAmount(userData?.totalBalance?.toString() || "0")}
                                className="text-[9px] font-semibold text-primary uppercase hover:underline"
                              >
                                Tarik Semua
                              </button>
                            </div>
                          </div>
                        </div>

                        <Button 
                          onClick={handleReviewWithdraw}
                          disabled={!amount || !targetBank || !accountNumber || !accountName}
                          className="w-full h-16 bg-[#111111] hover:bg-[#222222] text-white text-lg font-semibold uppercase rounded-3xl shadow-xl flex items-center justify-center gap-3 transition-all active:scale-95 border-none"
                        >
                          REVIEW PENARIKAN <ChevronRight className="w-5 h-5" />
                        </Button>
                      </>
                    ) : (
                      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
                        <div className="text-center space-y-2">
                          <h3 className="text-xl font-semibold uppercase text-foreground">Konfirmasi Penarikan</h3>
                          <p className="text-xs text-muted-foreground font-medium">Pastikan data berikut sudah benar sebelum eksekusi.</p>
                        </div>

                        <div className="space-y-4 p-6 rounded-2xl bg-white border border-[#DFDAD0]">
                          <div className="flex justify-between py-2 border-b border-[#DFDAD0]">
                            <span className="text-[10px] font-semibold uppercase text-muted-foreground">Bank Tujuan</span>
                            <span className="text-sm font-semibold text-foreground">{selectedBankName}</span>
                          </div>
                          <div className="flex justify-between py-2 border-b border-[#DFDAD0]">
                            <span className="text-[10px] font-semibold uppercase text-muted-foreground">No. Rekening</span>
                            <span className="text-sm font-semibold text-foreground">{accountNumber}</span>
                          </div>
                          <div className="flex justify-between py-2 border-b border-[#DFDAD0]">
                            <span className="text-[10px] font-semibold uppercase text-muted-foreground">Atas Nama</span>
                            <span className="text-sm font-semibold text-foreground">{accountName}</span>
                          </div>
                          <div className="flex justify-between py-4">
                            <span className="text-sm font-semibold uppercase text-foreground">Total Dicairkan</span>
                            <span className="text-2xl font-semibold text-primary">Rp {parseFloat(amount).toLocaleString('id-ID')}</span>
                          </div>
                        </div>

                        <div className="flex gap-4">
                          <Button 
                            variant="outline" 
                            onClick={() => setStep('form')}
                            className="flex-1 h-14 rounded-2xl font-bold uppercase text-[10px] tracking-widest text-foreground"
                          >
                            Kembali
                          </Button>
                          <Button 
                            onClick={handleWithdraw}
                            disabled={isProcessing}
                            className="flex-[2] h-14 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-2xl shadow-lg border-none"
                          >
                            {isProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : "KONFIRMASI PENARIKAN"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </Card>

                  {withdrawHistory.length > 0 && (
                    <Card className="bg-white border border-[#DFDAD0] rounded-2xl p-8 space-y-5 shadow-sm">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <History className="w-5 h-5 text-primary" />
                          <h4 className="text-sm font-semibold uppercase tracking-wider text-foreground">Riwayat & Status Penarikan Terakhir</h4>
                        </div>
                        <Badge variant="outline" className="text-[9px] font-semibold uppercase border-primary/20 text-primary">
                          Real-time Kliring
                        </Badge>
                      </div>
                      <div className="space-y-3">
                        {withdrawHistory.map((tx: any) => (
                          <div key={tx.id} className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#DFDAD0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="space-y-1">
                              <p className="text-xs font-semibold uppercase text-foreground">{tx.description}</p>
                              <p className="text-[10px] font-bold text-muted-foreground">
                                {tx.date ? new Date(tx.date).toLocaleString("id-ID") : "Baru saja"}
                              </p>
                            </div>
                            <div className="flex items-center justify-between sm:justify-end gap-4">
                              <div className="text-right">
                                <p className="text-sm font-semibold text-primary">Rp {(Number(tx.amount) || 0).toLocaleString("id-ID")}</p>
                                {tx.status === "pending" ? (
                                  <Badge className="bg-amber-500/15 text-amber-500 border-none text-[8px] font-semibold uppercase mt-1">Menunggu Kliring Admin</Badge>
                                ) : tx.status === "rejected" ? (
                                  <Badge className="bg-rose-500/15 text-rose-500 border-none text-[8px] font-semibold uppercase mt-1">Dibatalkan / Dana Dikembalikan</Badge>
                                ) : (
                                  <Badge className="bg-emerald-500/15 text-emerald-500 border-none text-[8px] font-semibold uppercase mt-1">Berhasil Dicairkan</Badge>
                                )}
                              </div>
                              {tx.status === "pending" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={cancellingId === tx.id}
                                  onClick={() => handleCancelPendingWithdraw(tx)}
                                  className="h-9 px-3 rounded-xl text-[9px] font-semibold uppercase border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                                >
                                  {cancellingId === tx.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><RotateCcw className="w-3 h-3 mr-1" /> Batalkan & Refund</>}
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
                </div>

                <div className="lg:col-span-4 space-y-6">
                  <Card className="bg-card rounded-2xl p-8 text-foreground border border-[#DFDAD0] shadow-sm">
                    <div className="flex items-center gap-2 mb-6">
                      <ShieldCheck className="w-6 h-6 text-primary" />
                      <h4 className="text-sm font-semibold uppercase tracking-tight">Withdraw Policy</h4>
                    </div>
                    <ul className="space-y-4">
                      <li className="flex gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                        <p className="text-[10px] font-bold text-muted-foreground leading-relaxed uppercase">
                          SETIAP PENARIKAN HARUS MELEWATI VERIFIKASI ALI-NODE V3 UNTUK KEAMANAN ASET.
                        </p>
                      </li>
                      <li className="flex gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                        <p className="text-[10px] font-bold text-muted-foreground leading-relaxed uppercase">
                          BIAYA PENARIKAN: <strong className="font-bold text-[#111111]">GRATIS (0%)</strong>. ESTIMASI MASUK KE BANK: 5-15 MENIT.
                        </p>
                      </li>
                    </ul>
                  </Card>

                  <Card className="bg-card rounded-2xl p-6 space-y-4 border border-[#DFDAD0] shadow-sm">
                    <div className="flex items-center gap-3 text-foreground">
                      <AlertCircle className="w-5 h-5 text-primary" />
                      <h4 className="text-[10px] font-semibold uppercase tracking-widest">Informasi Riil</h4>
                    </div>
                    <p className="text-[9px] text-muted-foreground font-medium leading-relaxed">
                      Untuk pengiriman dana <strong className="font-semibold text-[#111111]">secara riil</strong> ke rekening bank fisik, transaksi diproses melalui Sistem Kliring Otomatis AliBank dan verifikasi keamanan node.
                    </p>
                  </Card>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}