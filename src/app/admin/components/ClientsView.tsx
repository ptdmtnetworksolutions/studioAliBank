
"use client";

import { useState, useEffect, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { 
  Search, 
  Edit2, 
  Trash2, 
  User, 
  FileText, 
  ShieldCheck, 
  Wallet, 
  Plus, 
  Minus, 
  Loader2,
  ExternalLink,
  Smartphone,
  Hash,
  Calendar,
  Clock,
  Briefcase,
  Globe,
  Landmark,
  ShieldAlert,
  TrendingUp,
  TrendingDown,
  Activity,
  AlertTriangle,
  History,
  Zap,
  Bitcoin,
  Cpu,
  CheckCircle2,
  Check,
  MapPin,
  ChevronRight,
  ShieldX,
  Lock,
  ArrowUpRight,
  FileSearch,
  Download,
  Fingerprint,
  X
} from "lucide-react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription 
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  getDocs, 
  collection, 
  query, 
  orderBy, 
  limit, 
  doc, 
  increment, 
  serverTimestamp
} from "firebase/firestore";
import { proxyGetCollection, proxyUpdateDoc, proxyAddDoc, proxyDeleteDoc } from "@/lib/firestore-proxy-client";
import { useAuth, useFirestore } from "@/firebase";
import { useToast } from "@/hooks/use-toast";
import Image from "next/image";
import { UserAvatar } from "@/components/ui/user-avatar";
import { cn } from "@/lib/utils";
import { LogoIcon } from "@/components/ui/logo";

export function ClientsView({ allUsers, globalSearch = "" }: any) {
  const db = useFirestore();
  const auth = useAuth();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [balanceAdjustment, setBalanceAdjustment] = useState("");
  const [alxAdjustment, setAlxAdjustment] = useState("");
  const [userTxs, setUserTxs] = useState<any[]>([]);
  const [loadingSub, setLoadingSub] = useState(false);
  const [isProcessingKyc, setIsProcessingKyc] = useState<string | null>(null);
  
  const [auditDetailView, setAuditDetailType] = useState<'none' | 'inflow' | 'outflow' | 'discrepancy'>('none');

  const formatIdrInput = (raw: string): string => {
    if (!raw) return "";
    let cleaned = raw.replace(/[^0-9.,]/g, "");
    if (!cleaned) return "";

    // Jika user paste format desimal titik tanpa titik ribuan (misal "7258509.86")
    if (!cleaned.includes(",") && /^\d{4,}\.\d{1,2}$/.test(cleaned)) {
      cleaned = cleaned.replace(".", ",");
    }

    const hasComma = cleaned.includes(",");
    const [intRaw, ...decParts] = cleaned.split(",");
    const intDigits = intRaw.replace(/\./g, "").replace(/^0+(?=\d)/, "");
    const formattedInt = intDigits ? Number(intDigits).toLocaleString("id-ID") : (hasComma ? "0" : "");

    if (hasComma) {
      const decDigits = decParts.join("").replace(/\./g, "").slice(0, 4);
      return `${formattedInt},${decDigits}`;
    }
    return formattedInt;
  };

  const parseIdrInput = (formatted: string): number => {
    if (!formatted) return NaN;
    const normalized = formatted
      .replace(/[^0-9.,]/g, "")
      .replace(/\./g, "")
      .replace(",", ".");
    return parseFloat(normalized);
  };

  const formatAlxInput = (raw: string): string => {
    if (!raw) return "";
    return raw.replace(/[^0-9.,]/g, "");
  };

  const parseAlxInput = (raw: string): number => {
    if (!raw) return NaN;
    const cleaned = raw.replace(/[^0-9.,]/g, "").replace(",", ".");
    return parseFloat(cleaned);
  };

  useEffect(() => {
    if (selectedUser?.id && Array.isArray(allUsers)) {
      const updated = allUsers.find((u: any) => u.id === selectedUser.id);
      if (updated) {
        setSelectedUser(updated);
      }
    }
  }, [allUsers, selectedUser?.id]);

  const effectiveSearch = (searchTerm || globalSearch || "").trim().toLowerCase();

  const filteredUsers = allUsers?.filter((u: any) => {
    if (!effectiveSearch) return true;
    return (
      u.name?.toLowerCase().includes(effectiveSearch) || 
      u.email?.toLowerCase().includes(effectiveSearch) ||
      String(u.accountNumber || "").toLowerCase().includes(effectiveSearch) ||
      String(u.id || "").toLowerCase().includes(effectiveSearch) ||
      String(u.uid || "").toLowerCase().includes(effectiveSearch) ||
      String(u.walletAddress || "").toLowerCase().includes(effectiveSearch)
    );
  });

  useEffect(() => {
    async function fetchDetails() {
      if (!selectedUser || !db || !isDialogOpen) return;
      setLoadingSub(true);
      setAuditDetailType('none');
      try {
        const q = query(
          collection(db, "users", selectedUser.id, "transactions"), 
          orderBy("timestamp", "desc"), 
          limit(200)
        );
        const proxyRes = await proxyGetCollection<any>(q);
        if (proxyRes.ok) {
          setUserTxs(proxyRes.docs);
        } else {
          const snapshot = await getDocs(q);
          setUserTxs(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
        }
      } catch (e) {
        console.error("Audit fetch failed:", e);
      } finally { setLoadingSub(false); }
    }
    fetchDetails();
  }, [selectedUser, isDialogOpen, db]);

  const handleAdjust = async (type: 'idr' | 'alx', op: 'add' | 'sub') => {
    if (!db || !selectedUser) return;
    const amt = type === 'idr' ? parseIdrInput(balanceAdjustment) : parseAlxInput(alxAdjustment);
    if (isNaN(amt) || amt <= 0) return;

    const ref = doc(db, "users", selectedUser.id);
    const val = op === 'add' ? amt : -amt;

    let nextBal = Number(selectedUser.totalBalance || 0);
    let nextAlx = Number(selectedUser.cryptoBalances?.ALX || 0);

    if (type === 'idr') {
      const rawNext = nextBal + val;
      nextBal = Math.abs(rawNext) < 0.01 ? 0 : Number(rawNext.toFixed(2));
      await proxyUpdateDoc(ref, { totalBalance: nextBal });
    } else {
      const rawNext = nextAlx + val;
      nextAlx = Math.abs(rawNext) < 0.00000001 ? 0 : Number(rawNext.toFixed(8));
      await proxyUpdateDoc(ref, { "cryptoBalances.ALX": nextAlx });
    }

    // Update state lokal modal secara instan agar angka langsung sinkron
    setSelectedUser((prev: any) => {
      if (!prev) return prev;
      if (type === 'idr') {
        return { ...prev, totalBalance: nextBal };
      } else {
        return {
          ...prev,
          cryptoBalances: { ...(prev.cryptoBalances || {}), ALX: nextAlx },
        };
      }
    });

    // 2. KRITIS: Tambah ke Riwayat Transaksi Nasabah agar ter-audit sebagai Inflow/Outflow
    const newTx = {
      date: new Date().toISOString(),
      description: `Penyesuaian Manual oleh Admin (${op === 'add' ? 'Penambahan' : 'Pengurangan'})`,
      category: "Adjustment",
      amount: type === 'idr' ? Math.abs(val) : 0,
      cryptoAmount: type === 'alx' ? Math.abs(val) : 0,
      cryptoCurrency: type === 'alx' ? "ALX" : null,
      type: op === 'add' ? 'income' : 'expense',
      status: "success",
      timestamp: serverTimestamp()
    };
    const addedTx = await proxyAddDoc(collection(db, "users", selectedUser.id, "transactions"), newTx);
    setUserTxs((prev) => [{ id: addedTx.id, ...newTx }, ...prev]);

    // 3. Catat ke Audit Global
    await proxyAddDoc(collection(db, "system", "audit", "global_transactions"), {
      id: `ADJ-${Date.now()}`,
      category: "Manual Adjustment",
      gateway: "Admin Terminal",
      amountIdr: type === 'idr' ? val : 0,
      description: `Penyesuaian manual ${amt.toLocaleString('id-ID')} ${type.toUpperCase()} oleh Admin untuk ${selectedUser.name}`,
      timestamp: serverTimestamp(),
      status: "berhasil",
      userEmail: selectedUser.email
    });

    toast({ title: "Audit Log & Riwayat Tercatat", description: "Perubahan saldo telah disinkronkan ke seluruh node." });
    setBalanceAdjustment(""); setAlxAdjustment("");
  };

  const handleDelete = async (uid: string) => {
    if (!confirm("BEKUKAN & HAPUS NASABAH? Tindakan ini permanen dan akan mematikan akses likuiditas nasabah.")) return;
    await proxyDeleteDoc(doc(db!, "users", uid));
    toast({ title: "Nasabah Dinonaktifkan" });
  };

  const handleManualVerifyKyc = async (user: any) => {
    if (!db || isProcessingKyc) return;
    setIsProcessingKyc(user.id);
    
    try {
      const userRef = doc(db, "users", user.id);
      
      await proxyUpdateDoc(userRef, {
        kycStatus: "verified",
        tier: "Premium Verified"
      });

      await proxyAddDoc(collection(db, "system", "audit", "global_transactions"), {
        id: `KYC-MAN-${Date.now()}`,
        category: "Verifikasi Identitas",
        description: `Super Admin menyetujui KYC secara manual untuk ${user.name}. Status akun: TERVERIFIKASI.`,
        status: "berhasil",
        timestamp: serverTimestamp(),
        userEmail: user.email
      });

      await proxyAddDoc(collection(db, "users", user.id, "notifications"), {
        title: "KYC Berhasil (Manual)",
        message: "Selamat! Identitas Anda telah diverifikasi secara manual oleh Admin. Akses likuiditas penuh sekarang terbuka.",
        type: "success",
        category: "akun",
        actionUrl: "/settings/kyc",
        read: false,
        createdAt: new Date().toISOString()
      });

      toast({ title: "KYC Diaktifkan", description: `Nasabah ${user.name} kini Premium Verified.` });
      setSelectedUser((prev: any) => prev ? { ...prev, kycStatus: "verified", tier: "Premium Verified" } : null);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Gagal Mengaktifkan", description: err.message });
    } finally {
      setIsProcessingKyc(null);
    }
  };

  const forensicCheck = useMemo(() => {
    if (!selectedUser) return { discrepancy: 0, isClean: true, totalIn: 0, totalOut: 0, ledgerBalance: 0 };
    
    const isNeutralCategory = (cat: string) => ['Legalization', 'Adjustment', 'Debt Recovery', 'Debt Restructuring'].includes(cat || '');

    let inflow = 0;
    let outflow = 0;

    userTxs.forEach(t => {
      if (t.status === 'rejected' || isNeutralCategory(t.category)) return;
      const desc = String(t.description || '');

      if (t.fromCurrency || t.toCurrency) {
        if (t.toCurrency === 'IDR') inflow += Number(t.toAmount || t.amount || 0);
        if (t.fromCurrency === 'IDR') outflow += Number(t.fromAmount || t.amount || 0);
        return;
      }

      if (t.cryptoCurrency && t.cryptoCurrency !== 'IDR') {
        if (desc.includes('ke Saldo Dompet') || desc.startsWith('Jual ')) {
          inflow += Math.abs(Number(t.amount || 0));
        } else if (desc.includes('via Saldo Dompet') || (desc.startsWith('Beli ') && t.type === 'expense')) {
          outflow += Math.abs(Number(t.amount || 0));
        }
        return;
      }

      if (t.asset === 'IDR' || (!t.asset && !t.cryptoCurrency)) {
        const amt = Math.abs(Number(t.amount || t.amountIdr || 0));
        if (t.type === 'income') inflow += amt;
        else if (t.type === 'expense') outflow += amt;
      }
    });
    
    const calculated = inflow - outflow;
    const actual = (selectedUser.totalBalance || 0); 
    
    const diff = actual - calculated;
    return { 
      discrepancy: diff, 
      isClean: Math.abs(diff) < 1000, 
      totalIn: inflow,
      totalOut: outflow,
      totalActivity: userTxs.length,
      ledgerBalance: calculated
    };
  }, [selectedUser, userTxs]);

  const auditDetailData = useMemo(() => {
    if (auditDetailView === 'inflow') return userTxs.filter(t => t.type === 'income');
    if (auditDetailView === 'outflow') return userTxs.filter(t => t.type === 'expense');
    return [];
  }, [userTxs, auditDetailView]);

  return (
    <div className="animate-in fade-in slide-in-from-right-10 duration-700 space-y-8">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 px-2">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-3xl font-serif font-bold tracking-tight">Pusat Nasabah</h2>
            <Badge variant="outline" className="border-primary/30 text-primary font-semibold text-[10px] uppercase px-3 h-6">
              {filteredUsers?.length || 0} / {allUsers?.length || 0} Akun
            </Badge>
          </div>
          <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest mt-1">Audit Keamanan & Kontrol Likuiditas Dompet</p>
        </div>
        <div className="relative w-full md:w-80">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input 
            placeholder="Cari Nama, Email, atau UID Nasabah..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-12 pl-12 bg-card border-none rounded-2xl text-xs font-bold shadow-sm focus:ring-2 focus:ring-primary/20"
          />
        </div>
      </header>

      <Card className="border-none bg-card rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[1000px]">
            <thead className="bg-[#FAF9F6] text-[9px] font-semibold uppercase text-muted-foreground tracking-widest border-b border-[#DFDAD0]">
              <tr>
                <th className="px-8 py-6">Entitas Nasabah</th>
                <th className="px-8 py-6">Status Audit</th>
                <th className="px-8 py-6">Saldo IDR</th>
                <th className="px-8 py-6">Saldo ALX</th>
                <th className="px-8 py-6">Aset Kripto Lain</th>
                <th className="px-8 py-6 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredUsers?.map((u: any) => (
                <tr key={u.id} className="hover:bg-[#FAF9F6] transition-colors group cursor-pointer" onClick={() => { setSelectedUser(u); setIsDialogOpen(true); }}>
                  <td className="px-8 py-5">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-2xl overflow-hidden border border-[#DFDAD0] shrink-0 bg-muted flex items-center justify-center relative">
                        <UserAvatar avatarUrl={u.avatarUrl} photoURL={u.photoURL} name={u.name} email={u.email} size={48} />
                      </div>
                      <div>
                        <p className="text-sm font-semibold uppercase leading-none">{u.name}</p>
                        <p className="text-[10px] font-bold text-muted-foreground mt-1.5 lowercase">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-8 py-5">
                    {u.totalBalance > 10000000 ? (
                      <Badge className="bg-amber-100 text-amber-600 border-none text-[8px] font-semibold uppercase px-2 h-5">HIGH BALANCE</Badge>
                    ) : (
                      <Badge className="bg-green-100 text-green-600 border-none text-[8px] font-semibold uppercase px-2 h-5">NORMAL</Badge>
                    )}
                  </td>
                  <td className="px-8 py-5">
                    <p className="text-[13px] font-semibold text-foreground">Rp {u.totalBalance?.toLocaleString()}</p>
                    <p className="text-[8px] font-bold text-muted-foreground uppercase">UID: {u.accountNumber}</p>
                  </td>
                  <td className="px-8 py-5 text-[13px] font-semibold text-primary">
                    {u.cryptoBalances?.ALX?.toFixed(4) || '0.0000'} ALX
                  </td>
                  <td className="px-8 py-5">
                    <div className="flex gap-4">
                      <div className="flex flex-col"><span className="text-[8px] font-semibold text-muted-foreground uppercase">USDT</span><span className="text-[11px] font-bold text-teal-600">{u.cryptoBalances?.USDT?.toFixed(2) || '0.00'}</span></div>
                      <div className="flex flex-col"><span className="text-[8px] font-semibold text-muted-foreground uppercase">ETH</span><span className="text-[11px] font-bold text-blue-500">{u.cryptoBalances?.ETH?.toFixed(6) || '0.000000'}</span></div>
                      <div className="flex flex-col"><span className="text-[8px] font-semibold text-muted-foreground uppercase">BTC</span><span className="text-[11px] font-bold text-orange-500">{u.cryptoBalances?.BTC?.toFixed(8) || '0.00000000'}</span></div>
                    </div>
                  </td>
                  <td className="px-8 py-5 text-right">
                    <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                      <button 
                        onClick={() => { setSelectedUser(u); setIsDialogOpen(true); }}
                        className="p-2 hover:bg-primary/10 hover:text-primary rounded-xl transition-all" 
                        title="Audit Forensik"
                      >
                        <ArrowUpRight className="w-5 h-5" />
                      </button>
                      <button className="p-2 hover:bg-rose-100 hover:text-rose-600 rounded-xl transition-all" onClick={() => handleDelete(u.id)} title="Bekukan Akun">
                        <ShieldX className="w-5 h-5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-5xl rounded-2xl p-0 bg-[#FAF9F6] border-none shadow-2xl overflow-hidden overflow-y-auto max-h-[95vh] no-scrollbar">
          <DialogHeader className="sr-only">
            <DialogTitle>Audit Forensik: {selectedUser?.name}</DialogTitle>
          </DialogHeader>
          
          <div className="bg-[#111111] hover:bg-[#222222] text-white h-40 w-full relative">
            <div className="absolute -bottom-12 left-12 w-32 h-32 rounded-2xl bg-[#FAF9F6] border-[10px] border-background overflow-hidden shadow-2xl flex items-center justify-center">
              <UserAvatar avatarUrl={selectedUser?.avatarUrl} photoURL={selectedUser?.photoURL} name={selectedUser?.name} email={selectedUser?.email} size={128} />
            </div>
          </div>

          <div className="pt-16 px-12 pb-12 space-y-10">
            <header className="flex justify-between items-start">
              <div>
                <h2 className="text-3xl font-serif font-bold tracking-tight">{selectedUser?.name}</h2>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest mt-1">{selectedUser?.email}</p>
                <div className="flex gap-2 mt-4">
                   <Badge className={cn(
                    "font-black italic text-[9px] px-4 h-7 uppercase border-none",
                    selectedUser?.kycStatus === 'verified' ? "bg-green-500 text-white" : "bg-[#F4B728] text-[#111111]"
                  )}>
                    {selectedUser?.kycStatus === 'verified' ? 'Verified Client' : 'Pending Verification'}
                  </Badge>
                  <Badge variant="outline" className="border-primary/20 text-primary font-semibold text-[9px] px-4 h-7 uppercase">
                    Level: {selectedUser?.tier || 'Regular'}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2 text-right">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">Skor Risiko AML</p>
                {forensicCheck.isClean ? (
                  <Badge className="bg-green-100 text-green-600 border-none font-semibold text-[10px] px-4 h-8 uppercase">Sangat Aman</Badge>
                ) : (
                  <Badge className="bg-rose-600 text-white border-none font-semibold text-[10px] px-4 h-8 uppercase animate-bounce">Tinggi (Anomali)</Badge>
                )}
              </div>
            </header>

            <Tabs defaultValue="audit" className="space-y-8">
              <div className="flex justify-center">
                <TabsList className="bg-[#FAF9F6] p-1.5 rounded-2xl h-14 border border-[#DFDAD0] gap-2">
                  <TabsTrigger value="audit" className="rounded-[1.5rem] px-10 font-semibold uppercase text-[10px] text-[#555555] hover:text-[#111111] hover:bg-black/5 data-[state=active]:bg-[#111111] data-[state=active]:text-white"><ShieldCheck className="w-4 h-4 mr-2" /> Audit Forensik</TabsTrigger>
                  <TabsTrigger value="finance" className="rounded-[1.5rem] px-10 font-semibold uppercase text-[10px] text-[#555555] hover:text-[#111111] hover:bg-black/5 data-[state=active]:bg-[#111111] data-[state=active]:text-white"><Wallet className="w-4 h-4 mr-2" /> Penyesuaian Saldo</TabsTrigger>
                  <TabsTrigger value="kyc" className="rounded-[1.5rem] px-10 font-semibold uppercase text-[10px] text-[#555555] hover:text-[#111111] hover:bg-black/5 data-[state=active]:bg-[#111111] data-[state=active]:text-white"><FileText className="w-4 h-4 mr-2" /> Dokumen KYC</TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="audit" className="space-y-8 animate-in fade-in duration-500">
                {!forensicCheck.isClean && (
                  <Card className="p-6 bg-rose-600 text-white rounded-3xl border-none shadow-xl flex items-center gap-6">
                    <AlertTriangle className="w-10 h-10 shrink-0" />
                    <div>
                      <h4 className="text-lg font-semibold uppercase">Ketidaksesuaian Dana Terdeteksi!</h4>
                      <p className="text-xs font-bold uppercase opacity-80">Ada selisih Rp {Math.abs(forensicCheck.discrepancy).toLocaleString()} antara catatan transaksi dan saldo riil dompet nasabah. Periksa indikasi Top-Up Ilegal atau Injeksi Saldo Tanpa Rekaman.</p>
                    </div>
                  </Card>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <ForensicStatCard 
                    label="Total Dana Masuk" 
                    value={`Rp ${forensicCheck.totalIn.toLocaleString()}`} 
                    icon={TrendingUp} 
                    color="text-green-600"
                    onClick={() => setAuditDetailType('inflow')}
                    active={auditDetailView === 'inflow'}
                  />
                  <ForensicStatCard 
                    label="Total Dana Keluar" 
                    value={`Rp ${forensicCheck.totalOut.toLocaleString()}`} 
                    icon={TrendingDown} 
                    color="text-rose-600"
                    onClick={() => setAuditDetailType('outflow')}
                    active={auditDetailView === 'outflow'}
                  />
                  <ForensicStatCard 
                    label="Saldo Tak Ter-Audit" 
                    value={`Rp ${Math.abs(forensicCheck.discrepancy).toLocaleString()}`} 
                    icon={ShieldAlert} 
                    color={forensicCheck.isClean ? "text-muted-foreground" : "text-rose-600"}
                    onClick={() => setAuditDetailType('discrepancy')}
                    active={auditDetailView === 'discrepancy'}
                  />
                </div>

                {auditDetailView !== 'none' && (
                  <Card className="animate-in slide-in-from-top-4 duration-500 border-2 border-primary/20 bg-muted/20 rounded-2xl overflow-hidden shadow-2xl relative">
                    <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none"><Fingerprint className="w-48 h-48" /></div>
                    
                    <div className="p-8 border-b border-[#DFDAD0] bg-card flex justify-between items-center relative z-10">
                      <div>
                        <h4 className="text-lg font-semibold uppercase tracking-tight flex items-center gap-2">
                          <FileSearch className="w-5 h-5 text-primary" /> 
                          {auditDetailView === 'inflow' ? 'Rincian Bukti Dana Masuk' : 
                           auditDetailView === 'outflow' ? 'Rincian Bukti Dana Keluar' : 
                           'Laporan Forensik Ketidaksesuaian'}
                        </h4>
                        <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mt-1">Dokumen ini sah sebagai bukti audit operasional AliBank V3</p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => window.print()} className="rounded-xl border-[#DFDAD0] text-[#111111] font-semibold uppercase text-[10px]"><Download className="w-3.5 h-3.5 mr-2" /> Ekspor PDF</Button>
                        <Button size="icon" variant="ghost" onClick={() => setAuditDetailType('none')} className="rounded-xl"><X className="w-5 h-5" /></Button>
                      </div>
                    </div>

                    <div className="p-8 space-y-6 relative z-10">
                      {auditDetailView === 'discrepancy' ? (
                        <div className="space-y-6">
                          <div className="p-6 rounded-2xl bg-rose-600/5 border border-rose-600/10 space-y-4">
                            <h5 className="text-xs font-semibold uppercase text-rose-600">Matriks Rekonsiliasi Saldo</h5>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                              <div className="space-y-4">
                                <ReconRow label="Saldo Dompet Riil (Current)" value={selectedUser?.totalBalance || 0} color="text-foreground" />
                                <ReconRow label="Saldo Buku Besar (Ledger)" value={forensicCheck.ledgerBalance} color="text-blue-600" />
                                <div className="h-px bg-border w-full" />
                                <ReconRow label="Selisih Tak Ter-Audit" value={forensicCheck.discrepancy} color="text-rose-600" isBold />
                              </div>
                              <div className="p-6 rounded-xl bg-white/5 border border-white/10 space-y-3">
                                <p className="text-[10px] font-bold text-muted-foreground uppercase leading-relaxed">
                                  Kesimpulan Forensik: Dana sebesar <span className="text-rose-600">Rp {Math.abs(forensicCheck.discrepancy).toLocaleString()}</span> muncul di akun nasabah tanpa melalui gerbang transaksi resmi atau fitur aplikasi yang ter-audit. Ini mengindikasikan adanya injeksi saldo manual atau kegagalan pencatatan sistem pada node tertentu.
                                </p>
                                <div className="flex items-center gap-2 pt-2">
                                  <Badge className="bg-rose-600 text-white font-semibold text-[7px] uppercase h-4 px-1.5">KESEHATAN DATA: KRITIS</Badge>
                                  <span className="text-[8px] font-mono text-muted-foreground">REF: {selectedUser.accountNumber}-DISC</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left">
                            <thead className="text-[9px] font-semibold uppercase text-muted-foreground border-b border-[#DFDAD0]">
                              <tr>
                                <th className="py-4 px-4">Referensi Node</th>
                                <th className="py-4 px-4">Waktu Penyelesaian</th>
                                <th className="py-4 px-4">Kategori / Deskripsi</th>
                                <th className="py-4 px-4 text-right">Nilai Bukti (IDR)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {auditDetailData.map((t) => (
                                <tr key={t.id} className="hover:bg-card/50 transition-colors">
                                  <td className="py-4 px-4"><span className="font-mono text-[9px] font-bold text-blue-500 uppercase">{t.id.slice(0, 12)}...</span></td>
                                  <td className="py-4 px-4 text-[9px] font-bold text-muted-foreground">{t.timestamp?.toDate?.().toLocaleString('id-ID') || t.date || '---'}</td>
                                  <td className="py-4 px-4">
                                    <div className="flex flex-col">
                                      <span className="text-10px font-semibold uppercase text-foreground">{t.description}</span>
                                      <span className="text-[7px] font-bold text-primary uppercase">{t.category}</span>
                                    </div>
                                  </td>
                                  <td className="py-4 px-4 text-right font-semibold text-[11px]">
                                    {t.type === 'income' ? '+' : '-'}
                                    {(t.amountIdr || t.amount || t.stakeAmount)
                                      ? `Rp${Number(t.amountIdr || t.amount || t.stakeAmount || 0).toLocaleString('id-ID')}`
                                      : `${Number(t.cryptoAmount || t.toAmount || t.fromAmount || 0).toLocaleString('id-ID', { maximumFractionDigits: 8 })} ${t.cryptoCurrency || t.toCurrency || t.fromCurrency || ''}`}
                                  </td>
                                </tr>
                              ))}
                              {auditDetailData.length === 0 && (
                                <tr>
                                  <td colSpan={4} className="py-20 text-center opacity-30 font-semibold uppercase text-xs">Data tidak ditemukan dalam kriteria ini.</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}
                      
                      <div className="pt-6 flex justify-between items-center opacity-40 border-t border-[#DFDAD0]">
                         <div className="flex items-center gap-2">
                           <LogoIcon className="w-4 h-4" />
                           <span className="text-[8px] font-semibold uppercase tracking-widest">AliBank V3 Forensic Stamp</span>
                         </div>
                         <p className="text-[8px] font-bold uppercase">Sertifikasi Sistem: ISO8583 COMPLIANT</p>
                      </div>
                    </div>
                  </Card>
                )}

                <Card className="border-none bg-[#FAF9F6] rounded-2xl overflow-hidden shadow-inner">
                  <div className="p-6 border-b border-[#DFDAD0] bg-[#FAF9F6] flex justify-between items-center">
                    <h4 className="text-sm font-semibold uppercase tracking-widest flex items-center gap-2"><History className="w-4 h-4 text-primary" /> Log Aktivitas Dompet Riil</h4>
                    <Badge variant="outline" className="border-primary/20 text-primary text-[8px] font-semibold uppercase px-2 h-5">Deep Reconciliation Mode</Badge>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-muted/80 text-[8px] font-semibold uppercase text-muted-foreground border-b border-[#DFDAD0]">
                        <tr>
                          <th className="px-8 py-4">Waktu</th>
                          <th className="px-8 py-4">Kategori / Sumber</th>
                          <th className="px-8 py-4">Deskripsi</th>
                          <th className="px-8 py-4 text-right">Nilai Nominal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {userTxs.map((tx) => {
                          const nominal = tx.amountIdr || tx.amount || tx.stakeAmount || 0;
                          const cryptoAmt = tx.cryptoAmount || tx.toAmount || tx.fromAmount || 0;
                          const cryptoCurr = tx.cryptoCurrency || tx.toCurrency || tx.fromCurrency || '';
                          return (
                            <tr key={tx.id} className="hover:bg-[#FAF9F6] transition-colors">
                              <td className="px-8 py-4 text-[9px] font-mono font-bold text-muted-foreground">
                                {tx.timestamp?.toDate?.().toLocaleString() || tx.date || '---'}
                              </td>
                              <td className="px-8 py-4">
                                <Badge variant="outline" className="border-primary/20 text-accent font-semibold text-[7px] uppercase px-1.5 h-4">{tx.category || 'Aktivitas'}</Badge>
                              </td>
                              <td className="px-8 py-4 text-[10px] font-bold text-foreground uppercase leading-tight">
                                {tx.description}
                              </td>
                              <td className="px-8 py-4 text-right">
                                <span className={cn(
                                  "text-[11px] font-black italic",
                                  tx.type === 'income' ? "text-green-600" : "text-rose-600"
                                )}>
                                  {tx.type === 'income' ? '+' : '-'}
                                  {nominal > 0 || !cryptoCurr
                                    ? `Rp${Number(nominal).toLocaleString('id-ID')}`
                                    : `${Number(cryptoAmt).toLocaleString('id-ID', { maximumFractionDigits: 8 })} ${cryptoCurr}`}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                        {userTxs.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-20 text-center opacity-20 font-semibold uppercase tracking-widest">Tidak ada riwayat transaksi ditemukan.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </TabsContent>

              <TabsContent value="finance" className="space-y-10 animate-in fade-in duration-500">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-4">
                    <label className="text-[10px] font-semibold uppercase text-muted-foreground ml-2">Kontrol Likuiditas IDR</label>
                    <div className="p-8 rounded-2xl bg-[#FAF9F6] border border-[#DFDAD0] flex flex-col gap-6 shadow-inner">
                      <div>
                        <p className="text-xs font-bold text-muted-foreground uppercase mb-1">Saldo Saat Ini</p>
                        <p
                          onClick={() => setBalanceAdjustment(formatIdrInput((selectedUser?.totalBalance || 0).toLocaleString('id-ID')))}
                          title="Klik untuk menyalin nominal ke kolom input"
                          className="text-3xl font-semibold tracking-tight cursor-pointer hover:text-primary transition-colors"
                        >
                          Rp {(selectedUser?.totalBalance || 0).toLocaleString('id-ID')}
                        </p>
                      </div>
                      <div className="flex gap-3">
                        <div className="relative flex-1">
                          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground select-none">Rp</span>
                          <Input
                            placeholder="Input Jumlah (cth: 7.258.509,86)..."
                            type="text"
                            inputMode="decimal"
                            value={balanceAdjustment}
                            onChange={(e) => setBalanceAdjustment(formatIdrInput(e.target.value))}
                            className="h-14 pl-11 bg-[#FAF9F6] border-none rounded-2xl text-base font-semibold focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                        <button onClick={() => handleAdjust('idr', 'add')} className="w-14 h-14 rounded-2xl bg-green-600 text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform shrink-0"><Plus className="w-6 h-6" /></button>
                        <button onClick={() => handleAdjust('idr', 'sub')} className="w-14 h-14 rounded-2xl bg-rose-600 text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform shrink-0"><Minus className="w-6 h-6" /></button>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <label className="text-[10px] font-semibold uppercase text-muted-foreground ml-2">Aset ALX Nasabah</label>
                    <div className="p-8 rounded-2xl bg-[#FAF9F6] border border-[#DFDAD0] flex flex-col gap-6 shadow-inner">
                      <div>
                        <p className="text-xs font-bold text-muted-foreground uppercase mb-1">Saldo ALX</p>
                        <p
                          onClick={() => setAlxAdjustment((selectedUser?.cryptoBalances?.ALX || 0).toFixed(4))}
                          title="Klik untuk menyalin nominal ALX ke kolom input"
                          className="text-3xl font-semibold tracking-tight text-primary cursor-pointer hover:opacity-80 transition-opacity"
                        >
                          {(selectedUser?.cryptoBalances?.ALX || 0).toFixed(4)} ALX
                        </p>
                      </div>
                      <div className="flex gap-3">
                        <Input
                          placeholder="Input ALX..."
                          type="text"
                          inputMode="decimal"
                          value={alxAdjustment}
                          onChange={(e) => setAlxAdjustment(formatAlxInput(e.target.value))}
                          className="h-14 bg-[#FAF9F6] border-none rounded-2xl text-base font-semibold focus:ring-2 focus:ring-primary/20"
                        />
                        <button onClick={() => handleAdjust('alx', 'add')} className="w-14 h-14 rounded-2xl bg-[#111111] hover:bg-[#222222] text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform shrink-0"><Plus className="w-6 h-6" /></button>
                        <button onClick={() => handleAdjust('alx', 'sub')} className="w-14 h-14 rounded-2xl bg-[#111111] hover:bg-[#222222] text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform shrink-0"><Minus className="w-3 h-3" /></button>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="kyc" className="animate-in fade-in duration-500 space-y-6">
                {selectedUser?.kycData ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <section className="space-y-4">
                      <h4 className="text-sm font-semibold uppercase tracking-widest text-primary flex items-center gap-2"><FileText className="w-4 h-4" /> Data Identitas Terenkripsi</h4>
                      <div className="grid grid-cols-1 gap-3">
                        <KycItem label="NIK" value={selectedUser.kycData.idNumber || selectedUser.kycData.nik} isMono />
                        <KycItem label="Nama KTP" value={selectedUser.kycData.nama} />
                        <KycItem label="Alamat" value={selectedUser.kycData.alamat} />
                      </div>
                    </section>
                    <section className="space-y-4">
                      <h4 className="text-sm font-semibold uppercase tracking-widest text-primary flex items-center gap-2"><Lock className="w-4 h-4" /> Bukti Biometrik</h4>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="aspect-[1.6/1] rounded-2xl bg-muted overflow-hidden border border-[#DFDAD0] relative group">
                           {selectedUser.kycData.idCardUrl && <img src={selectedUser.kycData.idCardUrl} alt="ID" className="w-full h-full object-cover" />}
                        </div>
                        <div className="aspect-[1.6/1] rounded-2xl bg-muted overflow-hidden border border-[#DFDAD0] relative group">
                           {selectedUser.kycData.selfieUrl && <img src={selectedUser.kycData.selfieUrl} alt="Selfie" className="w-full h-full object-cover" />}
                        </div>
                      </div>
                    </section>
                  </div>
                ) : (
                  <div className="py-12 text-center opacity-40 font-semibold uppercase tracking-widest">
                    Nasabah belum melengkapi dokumen identitas.
                  </div>
                )}

                {selectedUser?.kycStatus !== 'verified' ? (
                  <div className="p-6 rounded-3xl bg-primary/5 border border-primary/20 flex flex-col md:flex-row justify-between items-center gap-4 mt-6">
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-primary">Verifikasi KYC Manual</h4>
                      <p className="text-[10px] font-bold text-muted-foreground uppercase mt-1">Aktifkan status KYC premium nasabah ini secara manual tanpa dokumen fisik.</p>
                    </div>
                    <Button
                      onClick={() => handleManualVerifyKyc(selectedUser)}
                      disabled={isProcessingKyc === selectedUser?.id}
                      className="h-12 px-6 bg-[#111111] hover:bg-[#222222] text-white rounded-xl font-semibold uppercase shadow-lg shrink-0"
                    >
                      {isProcessingKyc === selectedUser?.id ? (
                        <Loader2 className="animate-spin w-4 h-4" />
                      ) : (
                        <><ShieldCheck className="w-4 h-4 mr-2" /> Aktifkan KYC Sekarang</>
                      )}
                    </Button>
                  </div>
                ) : (
                  <div className="p-6 rounded-3xl bg-green-500/5 border border-green-500/20 flex items-center gap-4 mt-6 text-green-600">
                    <CheckCircle2 className="w-8 h-8 shrink-0" />
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider">KYC Terverifikasi</h4>
                      <p className="text-[10px] font-bold opacity-80 uppercase mt-1">Nasabah ini telah berstatus Premium Verified dengan akses likuiditas penuh.</p>
                    </div>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ForensicStatCard({ label, value, icon: Icon, color, onClick, active }: any) {
  return (
    <div 
      onClick={onClick}
      className={cn(
        "p-6 rounded-2xl bg-muted/50 border flex items-center gap-5 shadow-sm cursor-pointer transition-all hover:scale-[1.03] active:scale-95",
        active ? "border-primary bg-primary/5 ring-4 ring-primary/5" : "border-border"
      )}
    >
      <div className={cn("w-12 h-12 rounded-2xl flex items-center justify-center shadow-inner", color + " bg-white/10")}>
        <Icon className="w-6 h-6" />
      </div>
      <div>
        <p className="text-[9px] font-semibold uppercase text-muted-foreground tracking-widest leading-none mb-1">{label}</p>
        <p className={cn("text-xl font-black italic tracking-tighter", color)}>{value}</p>
      </div>
    </div>
  );
}

function ReconRow({ label, value, color, isBold = false }: any) {
  return (
    <div className="flex justify-between items-end">
      <span className="text-[10px] font-bold text-muted-foreground uppercase">{label}</span>
      <span className={cn(
        "text-sm font-black italic tracking-tighter",
        color,
        isBold && "text-base underline underline-offset-4"
      )}>
        Rp {value.toLocaleString()}
      </span>
    </div>
  );
}

function KycItem({ label, value, isMono = false }: any) {
  return (
    <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0]">
      <p className="text-[8px] font-semibold uppercase text-muted-foreground mb-1">{label}</p>
      <p className={cn("text-xs font-bold uppercase italic", isMono && "font-mono")}>{value || "---"}</p>
    </div>
  );
}
