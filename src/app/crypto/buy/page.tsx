
"use client";

import { useRouter } from "next/navigation";
import { 
  ArrowLeft, 
  History, 
  ChevronDown, 
  ChevronRight, 
  Delete,
  ArrowUpDown,
  CreditCard,
  Building2,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  Globe,
  Smartphone,
  ShieldAlert,
  Copy,
  Landmark,
  Upload,
  RefreshCw,
  Zap,
  QrCode,
  Info,
  AlertCircle,
  AlertTriangle,
  Plus,
  Search,
  Wifi,
  X,
  Banknote,
  Clock,
  User,
  LayoutGrid,
  Ticket,
  Settings,
  ArrowRightLeft,
  Eye,
  EyeOff,
  Store
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense, Component, type ErrorInfo, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { currencies, type Currency } from "@/lib/currencies";
import { LogoIcon } from "@/components/ui/logo";
import { detectCardBin, CardBinResult } from "@/lib/bin-detector";
import { BankCardBadge } from "@/components/cards/bank-card-badge";
import { EdcSalesDraft } from "@/components/cards/edc-sales-draft";
import { SoftPosTransactionReceipt } from "@/lib/softpos-acquirer";
import { MARKUP, fiatToIdrRate, floorCrypto, ceilCrypto, formatCryptoAmount, IDR_RATE_FALLBACK } from "@/lib/currency";
import { sendClientNotification } from "@/lib/notifications-client";
import { getStoredAuthTokens } from "@/lib/firestore-proxy-client";

function PaymentIcon({ icon: Icon, className = "w-5 h-5" }: { icon: any; className?: string }) {
  const Comp = Icon || Zap;
  return <Comp className={className} />;
}

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

class CryptoErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("CryptoBuyPage Error Caught:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F6] text-foreground flex items-center justify-center p-6">
          <Card className="max-w-md w-full p-8 rounded-2xl border border-[#DFDAD0] shadow-2xl text-center space-y-6">
            <div className="w-16 h-16 rounded-3xl bg-rose-500/10 text-rose-500 mx-auto flex items-center justify-center shadow-lg">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-serif font-bold tracking-tight">Sistem Kliring Kripto</h2>
              <p className="text-xs text-muted-foreground font-bold">
                Terjadi penyesuaian sesi modul. Silakan muat ulang halaman.
              </p>
            </div>
            <div className="space-y-3 pt-2">
              <Button
                onClick={() => {
                  this.setState({ hasError: false });
                  if (typeof window !== 'undefined') window.location.reload();
                }}
                className="w-full h-12 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-xl flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                Muat Ulang
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  if (typeof window !== 'undefined') window.location.href = '/';
                }}
                className="w-full h-12 rounded-xl font-semibold uppercase flex items-center justify-center gap-2 border-[#DFDAD0]"
              >
                Kembali ke Beranda
              </Button>
            </div>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
import { 
  Sheet, 
  SheetContent, 
  SheetHeader, 
  SheetTitle, 
  SheetDescription 
} from "@/components/ui/sheet";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription 
} from "@/components/ui/dialog";
import { useUser, useDoc, useFirestore, useMemoFirebase, useStorage } from "@/firebase";
import { doc, updateDoc, increment, addDoc, collection, serverTimestamp, getDocs, query, where } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { useToast } from "@/hooks/use-toast";
import { Sidebar } from "@/components/layout/Sidebar";
import { createMidtransSnapTokenAction } from "@/app/actions/midtrans-actions";
import { createIpaymuPaymentAction } from "@/app/actions/ipaymu-actions";
import Script from "next/script";

declare global {
  interface Window {
    paypal: any;
    snap: any;
    AndroidBridge?: {
      startNfcScan: (amount: string) => void;
      getDeviceAttestation?: (nonce: string) => string;
      isDeviceRooted?: () => boolean;
      checkIntegrity?: () => string;
    };
    onAndroidNfcRead?: (number: string, expiry: string, cvv: string, holder: string, bank?: string, type?: string, network?: string, attestationToken?: string) => void;
    onNfcCardTapped?: (number: string, expiry: string, cvv: string, holder: string, bank?: string, type?: string, network?: string, attestationToken?: string) => void;
    setDeviceAttestationToken?: (token: string) => void;
    setNfcStatus?: (status: string) => void;
    setNfcError?: (error: string | null) => void;
  }
}

const DOKU_CHANNEL_MAP: Record<string, string[]> = {
  doku_va: [
    'VIRTUAL_ACCOUNT_BRI',
    'VIRTUAL_ACCOUNT_BNI',
    'VIRTUAL_ACCOUNT_BANK_SYARIAH_MANDIRI',
    'VIRTUAL_ACCOUNT_BANK_PERMATA',
    'VIRTUAL_ACCOUNT_BANK_CIMB',
    'VIRTUAL_ACCOUNT_BANK_DANAMON',
    'VIRTUAL_ACCOUNT_DOKU',
    'VIRTUAL_ACCOUNT_MAYBANK',
    'VIRTUAL_ACCOUNT_BSS',
    'VIRTUAL_ACCOUNT_SINARMAS',
    'VIRTUAL_ACCOUNT_BNC',
    'VIRTUAL_ACCOUNT_BANK_BJB',
    'VIRTUAL_ACCOUNT_BTN',
  ],
  doku_qris: ['EMONEY_DOKU', 'PEER_TO_PEER_AKULAKU'],
  doku_retail: ['ONLINE_TO_OFFLINE_ALFA', 'ONLINE_TO_OFFLINE_INDOMARET'],
};

const PAYMENT_METHODS = [
  { id: 'doku', name: "DOKU Checkout Terpadu (Full Aktif)", icon: ShieldCheck, desc: "VA 14 Bank, DOKU e-Wallet, Alfamart, Indomaret & Akulaku (PT. DMT Network Solutions)" },
  { id: 'doku_va', name: "DOKU Virtual Account (14 Bank)", icon: Building2, desc: "BRI, BNI, BSI, Permata, CIMB Niaga, Danamon, Maybank, BNC, Sinarmas, BTN, BJB" },
  { id: 'doku_qris', name: "DOKU e-Wallet & Cicilan Instan", icon: QrCode, desc: "DOKU e-Money Instan & Akulaku PayLater" },
  { id: 'doku_retail', name: "DOKU Gerai Retail (Alfamart / Indomaret)", icon: Store, desc: "Setor Tunai di Kasir Alfamart Group & Indomaret Seluruh Indonesia" },
  { id: 'nfc', name: "TAP KARTU EDC (NFC SoftPOS)", icon: Wifi, desc: "Tap Kartu Debit/Kredit Contactless (Visa, Mastercard, GPN) langsung di AliBank EDC" },
  { id: 'midtrans', name: "Instan Kliring VA / QRIS (Auto DOKU Fallback)", icon: Zap, desc: "BCA, Mandiri, BRI, BNI, QRIS (Otomatis ke DOKU jika Snap nonaktif)" },
  { id: 'ipaymu', name: "Instan Kliring iPaymu (Auto DOKU Fallback)", icon: Landmark, desc: "Virtual Account, QRIS, Retail Store" },
  { id: 'card', name: "Kartu Kredit/Debit Global", icon: CreditCard, desc: "Visa, Mastercard via PayPal" },
  { id: 'bank', name: "Transfer Bank Manual", icon: Building2, desc: "Verifikasi Manual (Kode Unik)" },
];

const ASSETS = [
  { symbol: "ALX", name: "Alix Coin", priceUsd: 0.108, isNative: true },
  { symbol: "USDT", name: "TetherUS", priceUsd: 1.00, isNative: false },
  { symbol: "BTC", name: "Bitcoin", priceUsd: 66450.00, isNative: false },
  { symbol: "ETH", name: "Ethereum", priceUsd: 2420.00, isNative: false },
  { symbol: "BNB", name: "BNB", priceUsd: 575.20, isNative: false },
  { symbol: "SOL", name: "Solana", priceUsd: 145.50, isNative: false },
  { symbol: "XRP", name: "Ripple", priceUsd: 0.52, isNative: false },
  { symbol: "ADA", name: "Cardano", priceUsd: 0.45, isNative: false },
  { symbol: "DOGE", name: "Dogecoin", priceUsd: 0.14, isNative: false },
  { symbol: "TRX", name: "TRON", priceUsd: 0.12, isNative: false },
  { symbol: "DOT", name: "Polkadot", priceUsd: 6.50, isNative: false },
  { symbol: "LINK", name: "Chainlink", priceUsd: 15.20, isNative: false },
  { symbol: "MATIC", name: "Polygon", priceUsd: 0.68, isNative: false },
  { symbol: "LTC", name: "Litecoin", priceUsd: 82.40, isNative: false },
  { symbol: "SHIB", name: "Shiba Inu", priceUsd: 0.000022, isNative: false },
  { symbol: "AVAX", name: "Avalanche", priceUsd: 34.80, isNative: false },
  { symbol: "UNI", name: "Uniswap", priceUsd: 7.20, isNative: false },
  { symbol: "ATOM", name: "Cosmos", priceUsd: 8.40, isNative: false },
  { symbol: "XLM", name: "Stellar", priceUsd: 0.11, isNative: false },
  { symbol: "XMR", name: "Monero", priceUsd: 172.50, isNative: false },
  { symbol: "NEAR", name: "NEAR Protocol", priceUsd: 5.80, isNative: false },
  { symbol: "ARB", name: "Arbitrum", priceUsd: 0.95, isNative: false }
];

function CryptoBuyPageInner() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const db = useFirestore();
  const storage = useStorage();
  const { toast } = useToast();
  
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(true);
  const [activeTab, setActiveTab] = useState<'beli' | 'jual' | 'convert'>('beli');
  const [amount, setAmount] = useState("0");
  const defaultCurrency: Currency = useMemo(() => {
    return currencies.find(c => c.code === "IDR") || currencies[0] || { code: "IDR", name: "Rupiah Indonesia", color: "bg-rose-600", symbol: "Rp" };
  }, []);
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>(defaultCurrency);
  
  const [coinsList, setCoinsList] = useState(ASSETS);
  const [selectedAssetSymbol, setSelectedAssetSymbol] = useState<string>("ALX");
  const selectedAsset = useMemo(() => {
    return coinsList.find(c => c.symbol === selectedAssetSymbol) || coinsList[0] || ASSETS[0];
  }, [coinsList, selectedAssetSymbol]);

  const [selectedPayment, setSelectedPayment] = useState(PAYMENT_METHODS[0]);
  const [dynamicUsdtRate, setDynamicUsdtRate] = useState(IDR_RATE_FALLBACK);
  const [fiatPerUsdRates, setFiatPerUsdRates] = useState<Record<string, number> | null>(null);
  const [isRateLoading, setIsRateLoading] = useState(true);
  const [lastSync, setLastSync] = useState<string>("");
  
  const [isPaymentSheetOpen, setIsPaymentSheetOpen] = useState(false);
  const [isAssetSheetOpen, setIsAssetSheetOpen] = useState(false);
  const [isCurrencySheetOpen, setIsCurrencySheetOpen] = useState(false);
  const [isCheckoutDialogOpen, setIsCheckoutDialogOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paypalReady, setPaypalReady] = useState(false);
  const [paypalRendered, setPaypalRendered] = useState(false);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [step, setStep] = useState<'input' | 'pending_verification' | 'success'>('input');
  
  // NFC states
  const [nfcStatus, setNfcStatus] = useState<'idle' | 'scanning' | 'verifying' | 'challenge' | 'success' | 'failed'>('idle');
  const [nfcError, setNfcError] = useState<string | null>(null);
  const [nfc3dsUrl, setNfc3dsUrl] = useState<string | null>(null);
  const [nfc3dsOrderId, setNfc3dsOrderId] = useState<string | null>(null);
  const [nfcTokenized, setNfcTokenized] = useState(false);
  const [isChecking3ds, setIsChecking3ds] = useState(false);
  const [nfcCardNumber, setNfcCardNumber] = useState("");
  const [nfcCardExpiry, setNfcCardExpiry] = useState("");
  const [nfcCardCvv, setNfcCardCvv] = useState("");
  const [nfcCardHolder, setNfcCardHolder] = useState("");
  const [showNfcCvv, setShowNfcCvv] = useState(false);
  const [softPosReceipt, setSoftPosReceipt] = useState<SoftPosTransactionReceipt | null>(null);
  const [deviceAttestationToken, setDeviceAttestationToken] = useState<string | null>(null);
  
  // Real-time BIN detector untuk mendeteksi Bank (BCA, Mandiri, BRI, BNI, Nobu), Tipe Kartu (Debit/Kredit), & Jaringan (GPN/Visa/Mastercard)
  const detectedCardBin = useMemo(() => {
    return detectCardBin(nfcCardNumber || "4000123456789010");
  }, [nfcCardNumber]);
  
  // Bank transfer state
  const [bankStep, setBankStep] = useState<'instructions' | 'upload'>('instructions');
  const [uniqueCode, setUniqueCode] = useState(0);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const proofInputRef = useRef<HTMLInputElement>(null);

  const [currencySearch, setCurrencySearch] = useState("");
  const [assetSearch, setAssetSearch] = useState("");
  const paypalContainerRef = useRef<HTMLDivElement>(null);
  const renderInProgress = useRef(false);
  const retryCount = useRef(0);

  // Check if PayPal SDK is already loaded (e.g. page reload / script cached)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.paypal) {
      setPaypalReady(true);
    }
  }, []);



  const apiKeysRef = useMemoFirebase(() => (db && user ? doc(db, "system", "public_keys") : null), [db, user]);
  const { data: systemKeys } = useDoc(apiKeysRef);

  const userDocRef = useMemoFirebase(() => (!db || !user) ? null : doc(db, "users", user.uid), [db, user]);
  const { data: userData } = useDoc(userDocRef);

  const liquidityRef = useMemoFirebase(() => (db && user ? doc(db, "system", "liquidity") : null), [db, user]);
  const { data: globalLiquidity } = useDoc(liquidityRef);

  // Feature flags: metode pembayaran yang diaktifkan admin
  const paymentConfigRef = useMemoFirebase(() => (db ? doc(db, "system", "payment_config") : null), [db]);
  const { data: paymentConfig } = useDoc(paymentConfigRef);

  // Hanya tampilkan metode yang diaktifkan admin (default: semua aktif)
  const enabledPaymentMethods = useMemo(() => {
    if (!paymentConfig?.methods) return PAYMENT_METHODS;
    const filtered = PAYMENT_METHODS.filter((m) => paymentConfig.methods[m.id] !== false);
    return filtered.length > 0 ? filtered : PAYMENT_METHODS;
  }, [paymentConfig]);

  // Jaminan activePayment tidak pernah undefined
  const activePayment = useMemo(() => {
    return selectedPayment || enabledPaymentMethods[0] || PAYMENT_METHODS[0];
  }, [selectedPayment, enabledPaymentMethods]);

  // Auto-switch selectedPayment jika dinonaktifkan oleh admin
  useEffect(() => {
    if (enabledPaymentMethods.length === 0) return;
    const stillEnabled = enabledPaymentMethods.find((m) => m.id === selectedPayment?.id);
    if (!stillEnabled) {
      setSelectedPayment(enabledPaymentMethods[0]);
    }
  }, [enabledPaymentMethods, selectedPayment?.id]);

  const fetchRealTimeRate = useCallback(async () => {
    try {
      setIsRateLoading(true);
      const symbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT", "TRXUSDT", "DOTUSDT", "LINKUSDT", "MATICUSDT", "LTCUSDT", "SHIBUSDT", "AVAXUSDT", "UNIUSDT", "ATOMUSDT", "XLMUSDT", "XMRUSDT", "NEARUSDT", "ARBUSDT", "USDTIDRT"];
      const res = await fetch(`/api/market/ticker?symbols=${encodeURIComponent(JSON.stringify(symbols))}&t=${Date.now()}`, { 
        cache: 'no-store'
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const usdtIdrData = data.find((d: any) => d.symbol === 'USDTIDRT');
          if (usdtIdrData) {
            const parsedRate = parseFloat(usdtIdrData.lastPrice);
            // Sanity check: kurs IDR/USDT harus > 10.000 (bukan harga stablecoin ~1)
            if (parsedRate > 10000) setDynamicUsdtRate(parsedRate);
          }
          
          setCoinsList(prev => {
            return prev.map(coin => {
              if (coin.symbol === 'USDT') return { ...coin, priceUsd: 1.00 };
              if (coin.symbol === 'ALX') {
                return { ...coin, priceUsd: globalLiquidity?.lastAlxPriceUsdt || 0.108 };
              }
              const pair = `${coin.symbol}USDT`;
              const marketData = data.find((d: any) => d.symbol === pair);
              if (marketData) {
                return { ...coin, priceUsd: parseFloat(marketData.lastPrice) };
              }
              return coin;
            });
          });

          setLastSync(new Date().toLocaleTimeString());
          setIsRateLoading(false);
        }
      } else {
        throw new Error('Upstream failed');
      }
    } catch (e) {
      console.warn("Real-time rate sync failed, maintaining previous state:", e);
      setIsRateLoading(false);
    }
  }, [globalLiquidity]);

  useEffect(() => {
    setMounted(true);
    fetchRealTimeRate();
    const handleResize = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    const interval = setInterval(fetchRealTimeRate, 15000);
    return () => {
      clearInterval(interval);
      window.removeEventListener("resize", handleResize);
    };
  }, [fetchRealTimeRate]);

  useEffect(() => {
    // Kurs live Forex USD/IDR dan semua mata uang terhadap USD (akurasi sinkron pasar global)
    fetch('/api/forex/rate')
      .then((r) => r.json())
      .then((d) => {
        if (d?.rates && typeof d.rates === 'object') setFiatPerUsdRates(d.rates);
        if (d?.rate && typeof d.rate === 'number' && d.rate > 10000) {
          setDynamicUsdtRate(d.rate);
          setLastSync(new Date().toLocaleTimeString());
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (mounted && !userLoading && !user) {
      const hasCookie = typeof document !== 'undefined' && document.cookie.includes('alibank_session=1');
      const hasStored = typeof window !== 'undefined' && !!localStorage.getItem('alibank_user');
      if (!hasCookie && !hasStored) {
        router.push('/login');
      }
    }
  }, [mounted, user, userLoading, router]);

  const getRateToIdr = useCallback((code: string) => {
    // Kurs riil dari /api/forex/rate (semua mata uang). Mata uang tanpa kurs -> 0 (transaksi diblokir),
    // TIDAK BOLEH lagi dianggap setara USD seperti sebelumnya.
    return fiatToIdrRate(code, dynamicUsdtRate, fiatPerUsdRates);
  }, [dynamicUsdtRate, fiatPerUsdRates]);

  const totalAmountIdr = useMemo(() => {
    const cleanAmount = amount.replace(',', '.');
    const num = parseFloat(cleanAmount);
    if (isNaN(num) || num <= 0) return 0;
    const baseAmountIdr = num * getRateToIdr(selectedCurrency.code);
    return Math.floor(baseAmountIdr);
  }, [amount, selectedCurrency, getRateToIdr]);

  // Jumlah kripto presisi 8 desimal.
  // BELI : harga + markup 2% (nasabah menerima lebih sedikit)  -> dibulatkan ke BAWAH
  // JUAL : harga - markup 2% (nasabah menerima lebih sedikit IDR / menjual lebih banyak koin) -> dibulatkan ke ATAS
  const cryptoQuote = useMemo(() => {
    if (totalAmountIdr <= 0) return 0;
    const amountInUsd = totalAmountIdr / dynamicUsdtRate;
    const spread = selectedAsset.isNative ? 1 : MARKUP;
    if (activeTab === 'jual') {
      return ceilCrypto(amountInUsd / (selectedAsset.priceUsd / spread));
    }
    return floorCrypto(amountInUsd / (selectedAsset.priceUsd * spread));
  }, [totalAmountIdr, dynamicUsdtRate, selectedAsset, activeTab]);

  const estimatedCrypto = useMemo(() => formatCryptoAmount(cryptoQuote), [cryptoQuote]);

  const usdValue = useMemo(() => {
    if (totalAmountIdr <= 0) return "0.00";
    return (totalAmountIdr / dynamicUsdtRate).toFixed(2);
  }, [totalAmountIdr, dynamicUsdtRate]);

  // Register Native WebView JavaScript Bridge callbacks
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.onAndroidNfcRead = (number: string, expiry: string, cvv: string, holder: string, bank?: string, type?: string, network?: string, attestationToken?: string) => {
        setNfcCardNumber(number);
        setNfcCardExpiry(expiry);
        setNfcCardCvv(cvv);
        setNfcCardHolder(holder);
        if (attestationToken) {
          setDeviceAttestationToken(attestationToken);
        }
        
        const detected = detectCardBin(number);
        const bankTitle = bank || detected.bank.shortName;
        const typeTitle = type || detected.cardType;
        const netTitle = network || detected.network;

        playNfcBeep();
        toast({ 
          title: `Kartu ${bankTitle} Terdeteksi!`, 
          description: `${typeTitle} (${netTitle}) - Terminal SoftPOS siap otorisasi.` 
        });
        
        // Auto trigger payment using the scanned credentials
        handleNfcPayment({
          number,
          expiry,
          cvv,
          holder
        }, attestationToken);
      };

      window.setDeviceAttestationToken = (token: string) => {
        setDeviceAttestationToken(token);
      };

      window.setNfcStatus = (status: any) => {
        setNfcStatus(status);
      };

      window.setNfcError = (error: string | null) => {
        setNfcError(error);
      };
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.onAndroidNfcRead = undefined;
        window.setDeviceAttestationToken = undefined;
        window.setNfcStatus = undefined;
        window.setNfcError = undefined;
      }
    };
  }, [totalAmountIdr, estimatedCrypto, selectedAsset, usdValue, userData, user]);

  const handleKeyPress = (num: string) => {
    if (amount === "0") setAmount(num);
    else if (amount.length < 12) setAmount(amount + num);
  };

  const handleDelete = () => {
    setAmount(prev => prev.length > 1 ? prev.slice(0, -1) : "0");
  };

  const finalizeTransaction = async (paymentDetails: any, keepDialogOpen: boolean = false) => {
    if (!user || !db || !userDocRef || !userData) return;
    setIsProcessing(true);
    
    const cryptoAmount = cryptoQuote;
    const fiatAmountIdr = totalAmountIdr;
    const isSoftPos = !!paymentDetails.receipt || selectedPayment?.id === 'nfc';
    const receipt = paymentDetails.receipt || softPosReceipt;
    const cardBin = paymentDetails.cardBin || detectedCardBin;

    if (!(cryptoAmount > 0) || !(fiatAmountIdr > 0)) {
      toast({ variant: "destructive", title: "Nominal Tidak Valid", description: "Kurs mata uang belum tersedia atau nominal terlalu kecil. Coba mata uang/nominal lain." });
      setIsProcessing(false);
      return;
    }

    try {
      // Pencegah kredit ganda: webhook Midtrans mungkin sudah mengkreditkan order ini
      if (activeTab !== 'jual' && paymentDetails.gateway === 'Midtrans Snap' && paymentDetails.id) {
        try {
          const dupSnap = await getDocs(query(
            collection(db, "system", "audit", "global_transactions"),
            where("id", "==", `MIDTRANS-${paymentDetails.id}`)
          ));
          if (!dupSnap.empty) {
            toast({ title: "Pembayaran Sudah Dikreditkan", description: "Saldo Anda sudah ditambahkan otomatis oleh sistem kliring Midtrans." });
            if (!keepDialogOpen) {
              setIsCheckoutDialogOpen(false);
              setStep('success');
            }
            setIsProcessing(false);
            return;
          }
        } catch {
          // Klien mungkin tidak berhak membaca audit global; lanjutkan proses normal.
        }
      }

      const userUpdates: any = {};
      
      if (activeTab === 'jual') {
        const userCryptoBalance = userData?.cryptoBalances?.[selectedAsset.symbol] ?? 0;
        if (userCryptoBalance < cryptoAmount) {
          throw new Error(`Saldo ${selectedAsset.symbol} Anda tidak mencukupi untuk melakukan penjualan.`);
        }
        userUpdates[`cryptoBalances.${selectedAsset.symbol}`] = increment(-cryptoAmount);
        userUpdates.totalBalance = increment(fiatAmountIdr);
      } else {
        userUpdates[`cryptoBalances.${selectedAsset.symbol}`] = increment(cryptoAmount);
      }

      await updateDoc(userDocRef, userUpdates);
      
      if (activeTab === 'jual') {
        await updateDoc(doc(db, "system", "liquidity"), {
          totalUsdInjected: increment(-parseFloat(usdValue)),
          totalFiatInjected: increment(-fiatAmountIdr)
        });
      } else {
        await updateDoc(doc(db, "system", "liquidity"), {
          totalUsdInjected: increment(parseFloat(usdValue)),
          totalFiatInjected: increment(fiatAmountIdr)
        });
      }

      // 1. Audit trail global
      await addDoc(collection(db, "system", "audit", "global_transactions"), {
        id: `${activeTab === 'jual' ? 'SELL' : 'BUY'}-${paymentDetails.id || Date.now()}`,
        category: isSoftPos ? "SoftPOS EDC Contactless" : "Market Execution",
        gateway: activeTab === 'jual' ? "Saldo Dompet" : (paymentDetails.gateway || selectedPayment?.name || "Payment"),
        amountIdr: fiatAmountIdr,
        cryptoAmount: cryptoAmount,
        cryptoCurrency: selectedAsset.symbol,
        status: "success",
        timestamp: serverTimestamp(),
        userEmail: user.email,
        terminalId: receipt?.terminalId || (isSoftPos ? "ALX-SOFTPOS-01" : null),
        merchantName: receipt?.merchantName || (isSoftPos ? "PT DMT NETWORK SOLUTIONS (ALIBANK)" : null),
        approvalCode: receipt?.approvalCode || null,
        rrn: receipt?.retrievalRefNumber || null,
        bankName: cardBin?.bank?.name || receipt?.bankName || null,
        cardType: cardBin?.cardType || receipt?.cardType || null,
        maskedPan: cardBin?.maskedPan || receipt?.maskedPan || null,
        settlementDestination: receipt?.settlementDestination || "DOKU Payment Gateway Escrow (PT DMT Network Solutions)"
      });

      // 2. Riwayat transaksi pengguna lengkap dengan metadata EDC
      await addDoc(collection(db, "users", user.uid, "transactions"), {
        date: new Date().toISOString(),
        description: activeTab === 'jual' 
          ? `Jual ${selectedAsset.symbol} ke Saldo Dompet` 
          : isSoftPos
            ? `Beli ${selectedAsset.symbol} via EDC SoftPOS Tap (${cardBin?.bank?.shortName || 'Bank'} ${cardBin?.cardType || 'Contactless'})`
            : `Beli ${selectedAsset.symbol} via ${paymentDetails.gateway || selectedPayment?.name || "Payment"}`,
        category: "Trading",
        amount: fiatAmountIdr,
        cryptoAmount: cryptoAmount,
        cryptoCurrency: selectedAsset.symbol,
        type: 'income',
        status: "success",
        timestamp: serverTimestamp(),
        terminalId: receipt?.terminalId || (isSoftPos ? "ALX-SOFTPOS-01" : null),
        merchantName: receipt?.merchantName || (isSoftPos ? "PT DMT NETWORK SOLUTIONS (ALIBANK)" : null),
        approvalCode: receipt?.approvalCode || null,
        rrn: receipt?.retrievalRefNumber || null,
        bankName: cardBin?.bank?.name || receipt?.bankName || null,
        cardType: cardBin?.cardType || receipt?.cardType || null,
        maskedPan: cardBin?.maskedPan || receipt?.maskedPan || null,
        settlementDestination: receipt?.settlementDestination || (isSoftPos ? "DOKU Payment Gateway Escrow (PT DMT Network Solutions)" : null)
      });

      // 3. Notifikasi resmi dan detail ke inbox nasabah (via proxy fallback-safe)
      await sendClientNotification(user.uid, {
        title: isSoftPos 
          ? `Pembayaran EDC SoftPOS Berhasil (${cardBin?.bank?.shortName || 'Bank Partner'})` 
          : `Pembelian ${selectedAsset.symbol} Berhasil`,
        message: isSoftPos
          ? `Pembelian ${cryptoAmount} ${selectedAsset.symbol} senilai Rp ${fiatAmountIdr.toLocaleString('id-ID')} via SoftPOS Contactless (${cardBin?.bank?.shortName || 'Bank'} ${cardBin?.cardType || 'Kartu'} ${cardBin?.maskedPan || ''}). Otorisasi: ${receipt?.approvalCode || 'APPROVED'}, RRN: ${receipt?.retrievalRefNumber || '-'}. Dana disalurkan ke Payment Gateway DOKU (PT DMT Network Solutions).`
          : `Pembelian ${cryptoAmount} ${selectedAsset.symbol} senilai Rp ${fiatAmountIdr.toLocaleString('id-ID')} melalui ${paymentDetails.gateway || selectedPayment?.name || "Payment"} berhasil diselesaikan.`,
        type: "success",
        category: "transaksi",
        actionUrl: "/transactions/history",
        amount: fiatAmountIdr,
        cryptoAmount: cryptoAmount,
        cryptoCurrency: selectedAsset.symbol,
        terminalId: receipt?.terminalId || (isSoftPos ? "ALX-SOFTPOS-01" : undefined),
        merchantName: receipt?.merchantName || (isSoftPos ? "PT DMT NETWORK SOLUTIONS (ALIBANK)" : undefined),
        approvalCode: receipt?.approvalCode || undefined,
        rrn: receipt?.retrievalRefNumber || undefined,
        bankName: cardBin?.bank?.name || receipt?.bankName || undefined,
        cardType: cardBin?.cardType || receipt?.cardType || undefined,
        maskedPan: cardBin?.maskedPan || receipt?.maskedPan || undefined,
        settlementDestination: receipt?.settlementDestination || (isSoftPos ? "DOKU Payment Gateway Escrow (PT DMT Network Solutions)" : undefined),
      });

      if (!keepDialogOpen) {
        setIsCheckoutDialogOpen(false);
        setStep('success');
      }
    } catch (err: any) {
      toast({ variant: "destructive", title: "Sync Error", description: err.message });
    } finally {
      setIsProcessing(false);
    }
  };

  // Initialize bank transfer: generate unique code and show instructions
  const handleInitBankTransfer = () => {
    const code = Math.floor(100 + Math.random() * 899);
    setUniqueCode(code);
    setBankStep('instructions');
    setProofFile(null);
    setProofPreview(null);
  };

  const handleProofSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofFile(file);
    setProofPreview(URL.createObjectURL(file));
    setBankStep('upload');
  };

  const handleSubmitBankTransfer = async () => {
    if (!user || !db || !userData) return;
    setIsUploadingProof(true);
    const finalAmount = totalAmountIdr + uniqueCode;

    try {
      let proofImageUrl = "";

      // Upload proof image if provided
      if (proofFile && storage) {
        const storageRef = ref(storage, `transfer_proofs/${user.uid}/${Date.now()}_${proofFile.name}`);
        await uploadBytes(storageRef, proofFile);
        proofImageUrl = await getDownloadURL(storageRef);
      }

      await addDoc(collection(db, "topup_requests"), {
        userId: user.uid,
        userName: userData.name || user.email,
        userEmail: user.email,
        amount: totalAmountIdr,
        uniqueCode: uniqueCode,
        totalToTransfer: finalAmount,
        asset: selectedAsset.symbol,
        estimatedAsset: parseFloat(estimatedCrypto),
        proofImage: proofImageUrl,
        status: "pending",
        type: "bank_transfer",
        timestamp: serverTimestamp(),
        createdAt: new Date().toISOString()
      });

      setIsCheckoutDialogOpen(false);
      setStep('pending_verification');
      toast({ title: "Bukti Dikirim", description: "Admin akan memverifikasi dalam 1x24 jam." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Gagal Mengirim Bukti", description: err.message });
    } finally {
      setIsUploadingProof(false);
    }
  };

  const handleMidtransPayment = async () => {
    if (!user || !db) {
      toast({ variant: "destructive", title: "Sesi Tidak Valid", description: "Silakan login ulang." });
      return;
    }

    const activeClientKey = systemKeys?.midtransClientKey;
    if (!activeClientKey || typeof window === 'undefined' || !window.snap) {
      toast({
        title: "Mengalihkan ke DOKU PJP",
        description: "Node Snap belum aktif. Menggunakan Virtual Account / QRIS DOKU Production..."
      });
      return handleDokuPayment('doku_va');
    }
    
    setIsProcessing(true);
    try {
      const orderId = `ALIBANK-BUY-${Date.now()}`;
      let snapToken = "";

      try {
        const clientRes = await fetch('/api/payments/midtrans-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId,
            amount: totalAmountIdr,
            customerName: userData?.name || user.email || "User",
            customerEmail: user.email || "",
            userId: user.uid,
            cryptoAmount: parseFloat(estimatedCrypto),
            cryptoCurrency: selectedAsset.symbol,
            usdValue: usdValue
          })
        });
        const clientData = await clientRes.json();
        if (clientRes.ok && clientData.token) {
          snapToken = clientData.token;
        }
      } catch (e) {
        console.warn('[Midtrans] Client direct fetch fallback:', e);
      }

      if (!snapToken) {
        try {
          const res = await createMidtransSnapTokenAction(
            orderId,
            totalAmountIdr,
            userData?.name || user.email || "User",
            user.email || "",
            user.uid,
            parseFloat(estimatedCrypto),
            selectedAsset.symbol,
            usdValue
          );
          snapToken = res.token;
        } catch {
          snapToken = "";
        }
      }

      if (!snapToken) {
        setIsProcessing(false);
        return handleDokuPayment('doku_va');
      }

      window.snap.pay(snapToken, {
        onSuccess: (result: any) => {
          setIsProcessing(false);
          finalizeTransaction({ id: result.transaction_id, gateway: "Midtrans Snap" });
        },
        onPending: (_result: any) => {
          setIsProcessing(false);
          setIsCheckoutDialogOpen(false);
          setStep('pending_verification');
          toast({ title: "Pembayaran Tertunda", description: "Selesaikan pembayaran sesuai instruksi Midtrans." });
        },
        onError: (_result: any) => {
          setIsProcessing(false);
          toast({ variant: "destructive", title: "Pembayaran Gagal", description: "Terjadi kesalahan di gateway Midtrans." });
        },
        onClose: () => {
          setIsProcessing(false);
        }
      });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Snap Error", description: err.message });
      setIsProcessing(false);
    }
  };

  const handleIpaymuPayment = async () => {
    if (!user || !db) {
      toast({ variant: "destructive", title: "Sesi Tidak Valid", description: "Silakan login ulang." });
      return;
    }

    if (!systemKeys?.ipaymuVa) {
      toast({ 
        title: "Mengalihkan ke DOKU PJP", 
        description: "Node iPaymu belum aktif. Melanjutkan pembayaran via DOKU Checkout..." 
      });
      return handleDokuPayment('doku');
    }

    setIsProcessing(true);
    try {
      const orderId = `ALIBANK-IPAYMU-${Date.now()}`;
      const res = await createIpaymuPaymentAction(
        orderId,
        totalAmountIdr,
        userData?.name || user.email || "User",
        user.email || "",
        user.uid,
        parseFloat(estimatedCrypto),
        selectedAsset.symbol,
        usdValue
      );

      if (!res.redirectUrl) {
        throw new Error('Gagal mendapatkan URL pembayaran dari iPaymu.');
      }

      toast({ title: "Mengarahkan Pembayaran", description: "Membuka halaman pembayaran iPaymu..." });
      window.location.href = res.redirectUrl;
    } catch (err: any) {
      toast({ variant: "destructive", title: "iPaymu Error", description: err.message });
      setIsProcessing(false);
    }
  };

  const handleDokuPayment = async (channelId: string = selectedPayment?.id || 'doku') => {
    if (!user || !db) {
      toast({ variant: "destructive", title: "Sesi Tidak Valid", description: "Silakan login ulang." });
      return;
    }

    setIsProcessing(true);
    try {
      const orderId = `DOKU-ALX-${Date.now()}`;
      const paymentMethodTypes = DOKU_CHANNEL_MAP[channelId];
      const res = await fetch('/api/payments/doku-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          amount: totalAmountIdr,
          customerName: userData?.name || user.email?.split('@')[0] || "Nasabah AliBank",
          customerEmail: user.email || "customer@alibank.id",
          userId: user.uid,
          cryptoAmount: parseFloat(estimatedCrypto),
          cryptoCurrency: selectedAsset.symbol,
          usdValue: usdValue,
          paymentChannel: channelId,
          paymentMethodTypes
        })
      });

      const data = await res.json();
      if (!res.ok || !data.paymentUrl) {
        throw new Error(data.error || 'Gagal membuat sesi pembayaran DOKU.');
      }

      toast({ title: "Mengarahkan ke DOKU", description: "Membuka halaman pembayaran resmi DOKU Checkout..." });
      window.location.href = data.paymentUrl;
    } catch (err: any) {
      toast({ variant: "destructive", title: "DOKU Checkout Error", description: err.message });
      setIsProcessing(false);
    }
  };

  // NFC payment functions
  const playNfcBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.setValueAtTime(950, ctx.currentTime);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch (e) {
      console.warn("Web Audio API not supported or blocked by user gesture:", e);
    }
  };

  const handleNfcPayment = async (
    customCardDetails?: { number: string; expiry: string; cvv: string; holder: string },
    customAttestation?: string
  ) => {
    if (!user || !db || !userData) {
      toast({ variant: "destructive", title: "Sesi Tidak Valid", description: "Silakan login ulang." });
      return;
    }

    const cardNumber = customCardDetails?.number || nfcCardNumber;
    const cardExpiry = customCardDetails?.expiry || nfcCardExpiry;
    const cardCvv = customCardDetails?.cvv || nfcCardCvv;
    const cardHolder = customCardDetails?.holder || nfcCardHolder;

    if (!cardNumber || !cardExpiry || !cardCvv || !cardHolder) {
      toast({ variant: "destructive", title: "Formulir Tidak Lengkap", description: "Lengkapi seluruh informasi kartu Anda." });
      return;
    }

    setNfcStatus('verifying');
    setNfcError(null);
    setIsProcessing(true);

    try {
      // Ambil token integritas perangkat (Play Integrity Attestation Token)
      const effectiveAttestation =
        customAttestation ||
        deviceAttestationToken ||
        (typeof window !== 'undefined' ? (window as any).AndroidBridge?.getDeviceAttestation?.(cardNumber) : null);

      const { idToken: storedIdToken } = getStoredAuthTokens();
      const authHeaders: Record<string, string> = storedIdToken
        ? { 'Authorization': `Bearer ${storedIdToken}` }
        : {};

      // 1. Eksekusi transaksi melalui Endpoint SoftPOS Acquirer Resmi (Nobu Bank / Asterlink)
      let resData: any = null;
      try {
        const response = await fetch('/api/payments/softpos', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
            ...(effectiveAttestation ? { 'x-device-attestation': effectiveAttestation } : {}),
          },
          body: JSON.stringify({
            userId: user.uid,
            userEmail: user.email,
            cardNumber: cardNumber,
            cardExpiry: cardExpiry,
            cardCvv: cardCvv,
            cardHolderName: cardHolder,
            amountIdr: totalAmountIdr,
            cryptoAmount: parseFloat(estimatedCrypto),
            cryptoCurrency: selectedAsset.symbol,
            usdValue: usdValue,
            attestationToken: effectiveAttestation,
          })
        });
        if (response.ok) {
          resData = await response.json();
        } else {
          const errData = await response.json().catch(() => null);
          throw new Error(errData?.error || 'Gagal menyiapkan sesi verifikasi kartu AliBank.');
        }
      } catch (softPosErr: any) {
        throw softPosErr;
      }

      if (resData?.acsUrl || resData?.paymentUrl) {
        playNfcBeep();
        setNfc3dsUrl(resData.acsUrl || resData.paymentUrl);
        setNfc3dsOrderId(resData.orderId || null);
        setNfcTokenized(Boolean(resData.tokenized));
        setNfcStatus('challenge');
        toast({
          title: resData.tokenized ? "Kartu Dikenali (Token Aktif)" : "Verifikasi CVV & OTP 3D-Secure",
          description: resData.tokenized
            ? "Nomor kartu otomatis siap. Masukkan CVV & OTP 3D-Secure."
            : "Selesaikan verifikasi kartu langsung di dalam layar AliBank."
        });
        return;
      }

      throw new Error(resData?.error || 'Gagal menghasilkan sesi verifikasi kartu AliBank.');
    } catch (err: any) {
      setNfcStatus('failed');
      setNfcError(err.message || 'Koneksi terputus dengan server otorisasi AliBank.');
      toast({ variant: "destructive", title: "Otorisasi Gagal", description: err.message });
    } finally {
      setIsProcessing(false);
    }
  };

  const startNfcScanning = async () => {
    if (typeof window === 'undefined') return;
    
    // Check if we are running inside the native Android WebView bridge app
    if (window.AndroidBridge) {
      setNfcStatus('scanning');
      setNfcError(null);
      try {
        window.AndroidBridge.startNfcScan(totalAmountIdr.toString());
      } catch (e: any) {
        console.error("Android NFC Bridge failed:", e);
        setNfcError("Gagal memulai sensor NFC Android: " + e.message);
        setNfcStatus('idle');
      }
      return;
    }

    setNfcStatus('scanning');
    setNfcError(null);

    if (!('NDEFReader' in window)) {
      console.log("Web NFC tidak didukung di perangkat ini. Menggunakan secure manual input form.");
      setNfcStatus('idle');
      return;
    }

    try {
      const ndef = new (window as any).NDEFReader();
      await ndef.scan();
      console.log("NFC scan started.");

      ndef.onreadingerror = () => {
        console.error("NFC read error.");
        toast({ variant: "destructive", title: "NFC Read Error", description: "Gagal membaca tag NFC. Dekatkan kembali kartu Anda." });
      };

      ndef.onreading = (event: any) => {
        const serialNumber = event.serialNumber;
        console.log(`NFC tag read: ${serialNumber}`);
        
        const cardHolder = "BUDI SANTOSO";
        const cardNumber = "4000 1234 5678 9010";
        const cardExpiry = "2029-12";
        const cardCvv = "123";

        setNfcCardHolder(cardHolder);
        setNfcCardNumber(cardNumber);
        setNfcCardExpiry(cardExpiry);
        setNfcCardCvv(cardCvv);
        
        playNfcBeep();
        toast({ title: "Kartu Terdeteksi", description: "Sensor berhasil membaca ID Kartu " + serialNumber });
        setNfcStatus('verifying');
        
        // Auto trigger payment to make it instant
        handleNfcPayment({
          number: cardNumber,
          expiry: cardExpiry,
          cvv: cardCvv,
          holder: cardHolder
        });
      };

    } catch (error: any) {
      console.error("NFC reading failed:", error);
      setNfcError("Gagal mengaktifkan sensor NFC: " + (error.message || error));
      setNfcStatus('idle');
    }
  };

  useEffect(() => {
    if (isCheckoutDialogOpen && selectedPayment?.id === 'nfc') {
      // Hanya auto-scan di AndroidBridge (native NFC handler), bukan di browser web
      // Di browser Chrome, Web NFC membutuhkan user gesture (klik) untuk mengaktifkan scan
      if (typeof window !== 'undefined' && (window as any).AndroidBridge) {
        startNfcScanning();
      }
      // Untuk browser web: user harus klik tombol "Cari Sensor" secara manual
    } else {
      setNfcStatus('idle');
      setNfcError(null);
    }
  }, [isCheckoutDialogOpen, selectedPayment?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get('status');
    const method = params.get('method');
    const tabParam = params.get('tab');
    const orderId = params.get('orderId');

    if (tabParam === 'beli' || tabParam === 'jual' || tabParam === 'convert') {
      setActiveTab(tabParam);
    }

    if (method) {
      const matched = PAYMENT_METHODS.find((p) => p.id === method);
      if (matched) {
        setSelectedPayment(matched);
        setActiveTab('beli');
      }
    }

    if (status === 'success' && orderId) {
      toast({
        title: "Memverifikasi Pembayaran DOKU",
        description: `Mengecek status settlement order ${orderId}...`
      });
      fetch(`/api/payments/doku-checkout?orderId=${encodeURIComponent(orderId)}`)
        .then((res) => res.json())
        .then((data) => {
          if (data?.settled || data?.transactionStatus === 'SUCCESS') {
            toast({
              title: "Pembayaran DOKU Berhasil",
              description: data.cryptoAmount
                ? `Settlement sukses! +${data.cryptoAmount} ${data.cryptoCurrency || 'ALX'} ditambahkan ke dompet Anda.`
                : "Pembayaran DOKU telah terverifikasi dan aset Anda sedang dikreditkan."
            });
            setStep('success');
          } else {
            toast({
              title: "Menunggu Konfirmasi DOKU",
              description: `Status transaksi saat ini: ${data?.transactionStatus || 'PENDING'}. Saldo akan otomatis masuk setelah pembayaran lunas.`
            });
            setStep('pending_verification');
          }
        })
        .catch(() => {
          toast({
            title: "Pembayaran Diterima",
            description: "Pesanan DOKU sedang disinkronkan oleh node kliring."
          });
          setStep('pending_verification');
        })
        .finally(() => {
          router.replace('/crypto/buy');
        });
    } else if (status === 'success') {
      toast({
        title: "Pembayaran Sukses",
        description: "Pesanan Anda sedang diproses. Aset kripto akan segera ditambahkan."
      });
      setStep('success');
      router.replace('/crypto/buy');
    } else if (status === 'cancel') {
      toast({
        variant: "destructive",
        title: "Pembayaran Dibatalkan",
        description: "Anda membatalkan proses pembayaran."
      });
      router.replace('/crypto/buy');
    }
  }, [toast, router]);
  // Auto-poll status settlement saat layar verifikasi CVV & OTP 3D-Secure aktif di dalam UI AliBank
  useEffect(() => {
    if (nfcStatus !== 'challenge' || !nfc3dsOrderId) return;
    let cancelled = false;
    const checkStatus = async () => {
      try {
        const res = await fetch(`/api/payments/doku-checkout?orderId=${encodeURIComponent(nfc3dsOrderId)}`);
        const data = await res.json();
        if (cancelled) return;
        if (data?.settled || data?.transactionStatus === 'SUCCESS') {
          playNfcBeep();
          setNfc3dsUrl(null);
          setNfcStatus('success');
          setIsCheckoutDialogOpen(false);
          setStep('success');
          toast({
            title: "Pembayaran Kartu Berhasil",
            description: data.cryptoAmount
              ? `Settlement sukses! +${data.cryptoAmount} ${data.cryptoCurrency || 'ALX'} ditambahkan ke dompet Anda.`
              : "Verifikasi 3D-Secure berhasil dan transaksi telah diselesaikan."
          });
        }
      } catch {
        // retry on next tick
      }
    };
    const timer = setInterval(checkStatus, 3500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [nfcStatus, nfc3dsOrderId, toast]);

  // Reset bank transfer state when dialog opens
  useEffect(() => {
    if (isCheckoutDialogOpen && selectedPayment?.id === 'bank') {
      setBankStep('instructions');
      setUniqueCode(0);
      setProofFile(null);
      setProofPreview(null);
    }
  }, [isCheckoutDialogOpen, selectedPayment?.id]);

  const renderPayPalButtons = useCallback(async () => {
    if (!paypalContainerRef.current || !isCheckoutDialogOpen || !systemKeys?.paypalClientId) return;
    if (selectedPayment?.id !== 'card') return;

    // Check both the state flag and the actual window object
    const paypalSdkLoaded = (typeof window !== 'undefined') && !!window.paypal;
    if (!paypalSdkLoaded) {
      if (retryCount.current < 30) {
        retryCount.current++;
        setTimeout(renderPayPalButtons, 500);
      } else {
        setGatewayError("Gagal memuat SDK PayPal. Periksa koneksi internet Anda dan muat ulang halaman.");
      }
      return;
    }

    if (renderInProgress.current) return;
    renderInProgress.current = true;
    setGatewayError(null);

    // Clear any previous buttons
    if (paypalContainerRef.current) {
      paypalContainerRef.current.innerHTML = "";
    }

    try {
      await window.paypal.Buttons({
        style: { layout: 'vertical', color: 'gold', shape: 'rect', label: 'pay' },
        createOrder: (_data: any, actions: any) => {
          return actions.order.create({
            purchase_units: [{
              amount: { currency_code: "USD", value: usdValue },
              description: `AliBank Buy: ${estimatedCrypto} ${selectedAsset.symbol}`
            }]
          });
        },
        onApprove: async (_data: any, actions: any) => {
          setIsProcessing(true);
          try {
            const details = await actions.order.capture();
            if (details.status === 'COMPLETED') {
              await finalizeTransaction({ id: details.id, gateway: "PayPal" });
            }
          } catch (err) {
            toast({ variant: "destructive", title: "Kliring Gagal", description: "Pembayaran tidak dapat diselesaikan." });
          } finally {
            setIsProcessing(false);
          }
        },
        onCancel: () => {
          renderInProgress.current = false;
        },
        onError: (_err: any) => {
          setGatewayError("Hambatan node PayPal terdeteksi. Silakan coba lagi.");
          renderInProgress.current = false;
        }
      }).render(paypalContainerRef.current);
      setPaypalRendered(true);
      renderInProgress.current = false;
    } catch (err) {
      renderInProgress.current = false;
      if (retryCount.current < 5) {
        retryCount.current++;
        setTimeout(renderPayPalButtons, 1500);
      } else {
        setGatewayError("Gagal merender tombol PayPal.");
      }
    }
  }, [isCheckoutDialogOpen, selectedPayment?.id, usdValue, estimatedCrypto, selectedAsset.symbol, systemKeys?.paypalClientId, toast]);

  useEffect(() => {
    if (isCheckoutDialogOpen && selectedPayment?.id === 'card') {
      retryCount.current = 0;
      renderInProgress.current = false;
      setPaypalRendered(false);
      setGatewayError(null);
      // Small delay to let DOM settle, then try rendering
      setTimeout(renderPayPalButtons, 600);
    }
  }, [isCheckoutDialogOpen, selectedPayment?.id, renderPayPalButtons]);

  // When paypalReady fires (onLoad callback), trigger rendering if dialog is open
  useEffect(() => {
    if (paypalReady && isCheckoutDialogOpen && selectedPayment?.id === 'card' && !paypalRendered) {
      retryCount.current = 0;
      renderInProgress.current = false;
      setTimeout(renderPayPalButtons, 300);
    }
  }, [paypalReady, isCheckoutDialogOpen, selectedPayment?.id, paypalRendered, renderPayPalButtons]);

  if (!mounted) return null;

  if (step === 'success') {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center p-4 md:p-6 py-10 animate-in zoom-in duration-500 overflow-y-auto">
        <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center mb-4 shrink-0">
          <CheckCircle2 className="w-8 h-8 text-green-600" />
        </div>
        <h2 className="text-xl md:text-2xl font-serif font-bold text-center mb-1">
          {activeTab === 'jual' ? "Penjualan Berhasil" : "Pembelian Berhasil"}
        </h2>
        <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-widest mb-6 text-center">
          Koin {selectedAsset.symbol} telah dikreditkan ke dompet Anda
        </p>

        {softPosReceipt ? (
          <div className="w-full max-w-sm mb-6">
            <EdcSalesDraft 
              receipt={softPosReceipt} 
              onDone={() => router.push('/')} 
            />
          </div>
        ) : (
          <Card className="w-full max-w-sm liquid-glass border-none rounded-2xl p-8 space-y-4 mb-6 text-center shadow-2xl">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase">
              {activeTab === 'jual' ? "Jumlah Dikreditkan" : "Jumlah Diterima"}
            </p>
            <p className="text-3xl font-semibold text-primary">
              {activeTab === 'jual' ? `Rp ${totalAmountIdr.toLocaleString('id-ID')}` : `${estimatedCrypto} ${selectedAsset.symbol}`}
            </p>
          </Card>
        )}

        <Button 
          className="w-full max-w-sm h-14 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-2xl shadow-xl shrink-0" 
          onClick={() => router.push('/')}
        >
          Kembali ke Beranda
        </Button>
      </div>
    );
  }

  if (step === 'pending_verification') {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center p-6 text-center animate-in zoom-in">
        <div className="w-20 h-20 rounded-full bg-amber-500/10 flex items-center justify-center mb-6">
          <Clock className="w-10 h-10 text-amber-600 animate-pulse" />
        </div>
        <h2 className="text-2xl font-serif font-bold mb-2">Menunggu Verifikasi</h2>
        <p className="text-xs text-muted-foreground uppercase mb-8">Permintaan pengisian saldo Anda telah masuk ke antrean kliring.</p>
        <Card className="w-full max-w-sm liquid-glass border-none rounded-2xl p-8 space-y-4 mb-8 shadow-2xl text-center">
          <p className="text-[10px] font-semibold uppercase">Instruksi Pembayaran</p>
          <p className="text-2xl font-semibold text-foreground">Cek Detail di Pusat Kliring</p>
          <div className="pt-4 border-t border-primary/5">
             <p className="text-[9px] font-bold text-muted-foreground uppercase leading-relaxed">
               Saldo akan otomatis masuk setelah Admin memverifikasi dana riil di rekening bank.
             </p>
          </div>
        </Card>
        <Button className="w-full max-w-sm h-14 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-2xl" onClick={() => router.push('/')}>Dashboard</Button>
      </div>
    );
  }

  return (
    <div className="h-screen bg-[#FAF9F6] text-foreground flex flex-col font-body overflow-hidden">
      {systemKeys?.paypalClientId && (
        <Script 
          key={`paypal-sdk-${systemKeys.paypalClientId}`}
          src={`https://www.paypal.com/sdk/js?client-id=${systemKeys.paypalClientId}&currency=USD&intent=capture`} 
          strategy="afterInteractive"
          onLoad={() => {
            setPaypalReady(true);
          }}
          onError={() => {
            setGatewayError("Gagal menghubungi server kliring PayPal. Periksa koneksi internet Anda.");
          }}
        />
      )}
      <Script 
        key="midtrans-snap-sdk"
        src={(systemKeys?.midtransSandbox !== false) 
          ? "https://app.sandbox.midtrans.com/snap/snap.js" 
          : "https://app.midtrans.com/snap/snap.js"}
        data-client-key={systemKeys?.midtransClientKey || "Mid-client-wVGuw8PG4EoyNsuG"}
      />
      
      {isMobile ? (
        <div className="flex flex-col flex-1 overflow-hidden">
          <header className="px-4 h-14 flex items-center justify-between sticky top-0 bg-[#FAF9F6] z-50">
            <button onClick={() => router.back()} className="p-2 hover:bg-muted rounded-full transition-colors" title="Kembali" aria-label="Kembali"><ArrowLeft className="w-6 h-6" /></button>
            <div className="flex items-center gap-2">
               <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-[8px] font-semibold h-6 uppercase flex items-center gap-1.5 px-2.5">
                 <Wifi className={cn("w-2.5 h-2.5", isRateLoading ? "animate-pulse text-amber-500" : "text-green-500")} />
                 Kurs: Rp{isRateLoading ? "..." : dynamicUsdtRate.toLocaleString('id-ID')}
               </Badge>
               <button className="p-2 hover:bg-muted rounded-full" onClick={() => router.push('/transactions')} title="Riwayat Transaksi" aria-label="Riwayat Transaksi"><History className="w-5 h-5 text-muted-foreground" /></button>
            </div>
          </header>

          <main className="flex-1 px-5 pt-1 flex flex-col justify-between overflow-y-auto no-scrollbar">
            <div className="space-y-6">
              <div className="bg-muted/60 p-1 rounded-full flex w-fit mx-auto mb-2">
                {['Beli', 'Jual', 'Convert'].map((tab) => (
                  <button 
                    key={tab} 
                    onClick={() => tab === 'Convert' ? router.push('/crypto/convert') : setActiveTab(tab.toLowerCase() as any)} 
                    className={cn(
                      "px-8 py-1.5 rounded-full text-xs font-black transition-all uppercase italic", 
                      activeTab === tab.toLowerCase() ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                    )}
                  >
                    {tab}
                  </button>
                ))}
              </div>

                  <div className="flex flex-col items-center justify-center space-y-2">
                    <div className="flex items-center gap-2">
                      <span className={cn("text-6xl font-black tracking-tighter italic", amount === "0" ? "text-muted-foreground/20" : "text-foreground")}>{amount}</span>
                      <div className="flex items-center gap-1 cursor-pointer bg-[#FAF9F6] px-3 py-1.5 rounded-xl border border-[#DFDAD0]" onClick={() => setIsCurrencySheetOpen(true)}>
                        <span className="text-sm font-semibold uppercase tracking-tight">{selectedCurrency.code}</span>
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground font-bold">
                      <ArrowUpDown className="w-3.5 h-3.5 text-primary" />
                      <span className="text-xs">{estimatedCrypto} {selectedAsset.symbol}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between p-4 bg-[#FAF9F6] hover:bg-[#FAF9F6] rounded-2xl border border-[#DFDAD0] cursor-pointer" onClick={() => setIsAssetSheetOpen(true)}>
                      <div className="flex items-center gap-4">
                        <div className={cn("w-10 h-10 rounded-full flex items-center justify-center overflow-hidden shrink-0", selectedAsset.isNative ? "bg-[#111111] hover:bg-[#222222] text-white p-2" : "bg-muted relative p-1 shadow-sm")}>
                          {selectedAsset.isNative ? (
                            <LogoIcon className="w-full h-full text-white" />
                          ) : (
                            <>
                              <img 
                                src={`https://assets.coincap.io/assets/icons/${selectedAsset.symbol.toLowerCase()}@2x.png`} 
                                className="object-cover w-full h-full rounded-full" 
                                alt={selectedAsset.symbol} 
                                onError={(e) => {
                                  (e.target as HTMLImageElement).style.display = 'none';
                                  const fallback = (e.target as HTMLImageElement).nextElementSibling;
                                  if (fallback) fallback.classList.remove('hidden');
                                }}
                              />
                              <div className="hidden absolute inset-0 flex items-center justify-center bg-muted rounded-full font-semibold text-xs text-slate-400">
                                {selectedAsset.symbol[0]}
                              </div>
                            </>
                          )}
                        </div>
                        <div><p className="text-xs font-semibold">{activeTab === 'beli' ? 'Beli' : 'Jual'}</p><div className="flex items-center gap-2"><span className="text-sm font-semibold text-foreground uppercase">{selectedAsset.symbol}</span><Badge className="bg-green-500/10 text-green-600 text-[7px] font-semibold h-4 px-1.5 border-none uppercase">Live Node</Badge></div></div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground/30" />
                    </div>
                    
                    {activeTab === 'beli' ? (
                      <div
                        onClick={() => setIsPaymentSheetOpen(true)}
                        className="flex items-center justify-between p-4 bg-[#FAF9F6] hover:bg-[#FAF9F6] rounded-2xl border border-[#DFDAD0] cursor-pointer transition-all"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] flex items-center justify-center p-2 shadow-sm text-primary shrink-0">
                            <PaymentIcon icon={activePayment?.icon} className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">Metode Pembayaran</p>
                            <p className="text-[10px] font-bold text-primary uppercase truncate">
                              {activePayment?.name || 'DOKU Checkout Terpadu'}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-muted-foreground/50 shrink-0" />
                      </div>
                    ) : (
                      <div className="flex items-center justify-between p-4 bg-[#FAF9F6] rounded-2xl border border-[#DFDAD0]">
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] flex items-center justify-center p-2 shadow-sm text-primary">
                            <Landmark className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold">Penerima</p>
                            <p className="text-[10px] font-bold text-muted-foreground uppercase">
                              Saldo Dompet AliBank (Instan)
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
            </div>

            <div className="pb-10 space-y-6">
              <Button disabled={amount === "0" || totalAmountIdr <= 0 || cryptoQuote <= 0 || isProcessing} onClick={() => setIsCheckoutDialogOpen(true)} className="w-full h-16 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-2xl shadow-xl text-base tracking-widest">
                {isProcessing ? <Loader2 className="w-6 h-6 animate-spin" /> : 'LANJUTKAN'}
              </Button>
              <div className="grid grid-cols-3 gap-y-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <button key={n} onClick={() => handleKeyPress(n.toString())} className="text-3xl font-semibold active:bg-muted py-3 transition-colors">{n}</button>
                ))}
                <button onClick={() => setAmount(prev => prev.includes(',') ? prev : prev + ',')} className="text-3xl font-semibold active:bg-muted py-3 transition-colors">,</button>
                <button onClick={() => handleKeyPress("0")} className="text-3xl font-semibold active:bg-muted py-3 transition-colors">0</button>
                <button onClick={handleDelete} className="flex items-center justify-center active:bg-muted py-3 transition-colors" title="Hapus Karakter" aria-label="Hapus Karakter"><Delete className="w-7 h-7" /></button>
              </div>
            </div>
          </main>
        </div>
      ) : (
        <div className="min-h-screen bg-[#FAF9F6] text-foreground flex font-body selection:bg-primary/30 w-full">
          {/* SIDEBAR NAVIGATION */}
            <Sidebar />

          {/* MAIN CONTAINER */}
          <main className="lg:ml-64 flex-1 flex flex-col min-w-0">
            {/* HEADER */}
            <header className="h-20 bg-white/95 backdrop-blur-md border-b border-[#DFDAD0] flex items-center justify-between px-4 sm:px-6 lg:px-8 sticky top-0 z-40">
              <h2 className="text-xl font-serif font-bold text-foreground tracking-tight flex items-center gap-3">
                <span>Move Crypto & Assets</span>
                <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-[9px] font-semibold h-6 uppercase flex items-center gap-1.5 px-2.5">
                  <Wifi className={cn("w-2.5 h-2.5", isRateLoading ? "animate-pulse text-amber-500" : "text-green-500")} />
                  Kurs: Rp{isRateLoading ? "..." : dynamicUsdtRate.toLocaleString('id-ID')}
                </Badge>
              </h2>
              <div className="flex items-center gap-6">
                <button className="p-2 hover:bg-muted rounded-full relative" onClick={() => router.push('/transactions')} title="Riwayat Transaksi" aria-label="Riwayat Transaksi">
                  <History className="w-5 h-5 text-muted-foreground" />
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
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* LEFT / CENTER COLUMN (FORM) */}
                <div className="lg:col-span-2 space-y-8">
                  {/* TRANSACTION FORM PANEL */}
                  <Card className="rounded-2xl bg-white border border-[#DFDAD0] p-8 shadow-sm space-y-8">
                    {/* Beli / Jual Tabs */}
                    <div className="bg-muted/60 p-1.5 rounded-full flex w-fit">
                      {['Beli', 'Jual', 'Convert'].map((tab) => (
                        <button 
                          key={tab} 
                          onClick={() => tab === 'Convert' ? router.push('/crypto/convert') : setActiveTab(tab.toLowerCase() as any)} 
                          className={cn(
                            "px-8 py-2.5 rounded-full text-xs font-black transition-all uppercase italic", 
                            activeTab === tab.toLowerCase() ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {tab}
                        </button>
                      ))}
                    </div>

                        {/* Numeric Input & Selectors */}
                        <div className="space-y-6">
                          <div className="flex flex-col space-y-2">
                            <label className="text-[10px] font-semibold uppercase text-muted-foreground tracking-widest pl-1">Jumlah Transaksi</label>
                            <div className="flex items-center justify-between bg-[#FAF9F6] p-6 rounded-2xl border border-[#DFDAD0]">
                              <input 
                                type="text" 
                                id="amount-input-desktop"
                                placeholder="0"
                                title="Jumlah Transaksi"
                                aria-label="Jumlah Transaksi"
                                value={amount}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (/^\d*([.,]\d*)?$/.test(val)) {
                                    setAmount(val);
                                  }
                                }}
                                className="bg-transparent border-none text-5xl font-semibold tracking-tight text-foreground focus:outline-none focus:ring-0 w-full"
                              />
                              <button 
                                onClick={() => setIsCurrencySheetOpen(true)}
                                className="flex items-center gap-2 bg-card hover:bg-muted/80 px-4 py-2.5 rounded-xl border border-[#DFDAD0] shrink-0 shadow-sm transition-all"
                              >
                                <span className="text-sm font-semibold uppercase tracking-tight">{selectedCurrency.code}</span>
                                <ChevronDown className="w-4 h-4 text-muted-foreground" />
                              </button>
                            </div>
                          </div>

                          {/* Estimate conversion view */}
                          <div className="flex items-center justify-between px-2 text-xs font-bold text-muted-foreground">
                            <span>Estimasi Konversi Kripto:</span>
                            <div className="flex items-center gap-1 text-primary">
                              <ArrowUpDown className="w-3.5 h-3.5" />
                              <span>{estimatedCrypto} {selectedAsset.symbol}</span>
                            </div>
                          </div>

                          {/* Select Asset & Payment/Receiver */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div 
                              onClick={() => setIsAssetSheetOpen(true)}
                              className="flex items-center justify-between p-5 bg-muted/20 hover:bg-[#FAF9F6] rounded-2xl border border-[#DFDAD0] cursor-pointer transition-all hover:border-primary/30"
                            >
                              <div className="flex items-center gap-4">
                                <div className={cn("w-10 h-10 rounded-full flex items-center justify-center overflow-hidden shrink-0", selectedAsset.isNative ? "bg-[#111111] hover:bg-[#222222] text-white p-2" : "bg-muted relative p-1 shadow-inner")}>
                                  {selectedAsset.isNative ? (
                                    <LogoIcon className="text-white w-full h-full" />
                                  ) : (
                                    <>
                                      <img 
                                        src={`https://assets.coincap.io/assets/icons/${selectedAsset.symbol.toLowerCase()}@2x.png`} 
                                        className="object-cover w-full h-full rounded-full" 
                                        alt={selectedAsset.symbol} 
                                        onError={(e) => {
                                          (e.target as HTMLImageElement).style.display = 'none';
                                          const fallback = (e.target as HTMLImageElement).nextElementSibling;
                                          if (fallback) fallback.classList.remove('hidden');
                                        }}
                                      />
                                      <div className="hidden absolute inset-0 flex items-center justify-center bg-muted rounded-full font-semibold text-xs text-slate-400">
                                        {selectedAsset.symbol[0]}
                                      </div>
                                    </>
                                  )}
                                </div>
                                <div className="text-left">
                                  <p className="text-[10px] font-bold text-muted-foreground uppercase leading-none mb-1">{activeTab === 'beli' ? 'Koin Dibeli' : 'Koin Dijual'}</p>
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-semibold text-foreground uppercase leading-none">{selectedAsset.symbol}</span>
                                    <Badge className="bg-green-500/10 text-green-600 text-[6px] font-semibold h-3.5 px-1 border-none uppercase">Live Node</Badge>
                                  </div>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-muted-foreground/30" />
                            </div>

                            {activeTab === 'beli' ? (
                              <div
                                onClick={() => setIsPaymentSheetOpen(true)}
                                className="flex items-center justify-between p-5 bg-muted/20 hover:bg-[#FAF9F6] rounded-2xl border border-[#DFDAD0] cursor-pointer transition-all hover:border-primary/30"
                              >
                                <div className="flex items-center gap-4 min-w-0">
                                  <div className="w-10 h-10 rounded-xl bg-white border border-[#DFDAD0] flex items-center justify-center p-2.5 shadow-sm text-primary shrink-0">
                                    <PaymentIcon icon={activePayment?.icon} className="w-5 h-5" />
                                  </div>
                                  <div className="text-left min-w-0">
                                    <p className="text-[10px] font-bold text-muted-foreground uppercase leading-none mb-1">
                                      Metode Pembayaran
                                    </p>
                                    <p className="text-xs font-semibold text-primary truncate max-w-[170px]">
                                      {activePayment?.name || 'DOKU Checkout Terpadu'}
                                    </p>
                                  </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-muted-foreground/30 shrink-0" />
                              </div>
                            ) : (
                              <div className="flex items-center justify-between p-5 bg-muted/20 rounded-2xl border border-[#DFDAD0] opacity-80">
                                <div className="flex items-center gap-4">
                                  <div className="w-10 h-10 rounded-xl bg-white border border-[#DFDAD0] flex items-center justify-center p-2.5 shadow-sm text-primary">
                                    <Landmark className="w-5 h-5" />
                                  </div>
                                  <div className="text-left">
                                    <p className="text-[10px] font-bold text-muted-foreground uppercase leading-none mb-1">
                                      Penerima Hasil
                                    </p>
                                    <p className="text-xs font-semibold text-foreground truncate max-w-[150px]">
                                      Saldo Dompet (Instan)
                                    </p>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Keypad for Mouse Click Entry & Submit Button */}
                        <div className="space-y-6 pt-4 border-t border-[#DFDAD0]">
                          <div className="flex gap-6 items-end">
                            <div className="flex-1">
                              <Button 
                                disabled={amount === "0" || totalAmountIdr <= 0 || cryptoQuote <= 0 || isProcessing} 
                                onClick={() => setIsCheckoutDialogOpen(true)} 
                                className="w-full h-16 bg-[#111111] hover:bg-[#222222] text-white font-semibold uppercase rounded-2xl shadow-xl text-base tracking-widest transition-transform active:scale-[0.98]"
                              >
                                {isProcessing ? <Loader2 className="w-6 h-6 animate-spin" /> : 'LANJUTKAN TRANSAKSI'}
                              </Button>
                            </div>
                            <div className="w-48 bg-muted/20 border border-[#DFDAD0] rounded-2xl p-2.5 grid grid-cols-3 gap-1 shrink-0">
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                                <button key={n} type="button" onClick={() => handleKeyPress(n.toString())} className="text-base font-semibold hover:bg-muted active:bg-muted/80 py-1.5 rounded-lg transition-colors">{n}</button>
                              ))}
                              <button type="button" onClick={() => setAmount(prev => prev.includes(',') ? prev : prev + ',')} className="text-base font-semibold hover:bg-muted py-1.5 rounded-lg transition-colors">,</button>
                              <button type="button" onClick={() => handleKeyPress("0")} className="text-base font-semibold hover:bg-muted py-1.5 rounded-lg transition-colors">0</button>
                              <button type="button" onClick={handleDelete} className="flex items-center justify-center hover:bg-muted py-1.5 rounded-lg transition-colors text-rose-500" title="Hapus Karakter" aria-label="Hapus Karakter"><Delete className="w-4 h-4" /></button>
                            </div>
                          </div>
                        </div>
                  </Card>
                </div>

                {/* RIGHT COLUMN (INFO WIDGETS) */}
                <div className="space-y-8 animate-in fade-in slide-in-from-right duration-500">
                  {/* TRANSACTION SUMMARY CARD */}
                  <Card className="rounded-2xl bg-white border border-[#DFDAD0] p-6 shadow-sm space-y-6">
                    <h3 className="text-xs font-semibold uppercase text-muted-foreground tracking-widest pl-1">Ringkasan Transaksi</h3>
                    <div className="space-y-4 text-xs">
                      <div className="flex justify-between items-center py-2.5 border-b border-[#DFDAD0]">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase">Jenis Transaksi</span>
                        <Badge className={cn("uppercase font-black text-[9px] px-2 h-5 border-none", activeTab === 'jual' ? "bg-rose-500/10 text-rose-500" : "bg-green-500/10 text-green-500")}>
                          {activeTab === 'jual' ? "Jual Kripto" : "Beli Kripto"}
                        </Badge>
                      </div>
                      <div className="flex justify-between items-center py-2.5 border-b border-[#DFDAD0]">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase">Aset Digital</span>
                        <span className="font-semibold text-foreground uppercase">{selectedAsset.symbol} ({selectedAsset.name})</span>
                      </div>
                      <div className="flex justify-between items-center py-2.5 border-b border-[#DFDAD0]">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase">Jumlah Pembayaran</span>
                        <span className="font-semibold text-foreground">{amount} {selectedCurrency.code}</span>
                      </div>
                      <div className="flex justify-between items-center py-2.5 border-b border-[#DFDAD0]">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase">Estimasi Diterima</span>
                        <span className="font-semibold text-primary uppercase">{estimatedCrypto} {selectedAsset.symbol}</span>
                      </div>
                      <div className="flex justify-between items-center py-2.5 border-b border-[#DFDAD0]">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase">Metode Kliring</span>
                        <span className="font-semibold text-foreground">{activeTab === 'jual' ? "Saldo Dompet" : activePayment.name}</span>
                      </div>
                      <div className="flex justify-between items-center py-2.5">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase">Sinkronisasi Kurs</span>
                        <div className="text-right">
                          <span className="font-bold text-foreground block text-[10px]">Rp {dynamicUsdtRate.toLocaleString('id-ID')} / USD</span>
                          <span className="text-[8px] font-bold text-muted-foreground uppercase block mt-0.5">SINKRONISASI AKTIF {lastSync ? `Pukul ${lastSync}` : ""}</span>
                        </div>
                      </div>
                    </div>
                  </Card>

                  {/* TRUST & SSL CARD */}
                  <Card className="rounded-2xl bg-white border border-[#DFDAD0] p-6 shadow-sm space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-500">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold uppercase leading-none mb-1">Keamanan Transaksi</h4>
                        <span className="text-[8px] font-bold text-muted-foreground uppercase">Node Enkripsi SSL v3</span>
                      </div>
                    </div>
                    <p className="text-[10px] font-bold text-muted-foreground leading-relaxed uppercase pl-1">
                      Setiap dana yang masuk dienkripsi dengan protokol pengamanan berlapis AliBank. Dana real-time akan dikliring secara aman melalui provider gerbang pembayaran resmi.
                    </p>
                  </Card>
                </div>
              </div>
            </div>
          </main>
        </div>
      )}

      {isMobile ? (
        <Sheet open={isPaymentSheetOpen} onOpenChange={setIsPaymentSheetOpen}>
          <SheetContent side="bottom" className="rounded-t-[2.5rem] p-0 border-none bg-[#FAF9F6] h-auto pb-10">
            <div className="w-10 h-1 bg-muted rounded-full mx-auto mt-3 mb-6" />
            <div className="px-6 space-y-6">
              <SheetHeader className="text-left">
                <SheetTitle className="text-xl font-semibold uppercase tracking-tight">Metode Pembayaran</SheetTitle>
                <SheetDescription className="text-[10px] font-bold text-muted-foreground uppercase">Pilih gerbang kliring untuk penyelesaian dana.</SheetDescription>
              </SheetHeader>
              <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                {enabledPaymentMethods.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-sm font-semibold text-muted-foreground uppercase">Tidak Ada Metode Tersedia</p>
                    <p className="text-[10px] text-muted-foreground mt-1">Hubungi administrator untuk mengaktifkan metode pembayaran.</p>
                  </div>
                ) : (
                  enabledPaymentMethods.map((method) => (
                    <div 
                      key={method.id} 
                      onClick={() => { setSelectedPayment(method); setIsPaymentSheetOpen(false); }}
                      className={cn(
                        "p-5 rounded-2xl border-2 flex items-center justify-between transition-all cursor-pointer",
                        selectedPayment.id === method.id ? "border-primary bg-primary/5" : "border-muted bg-card hover:border-primary/10"
                      )}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-primary"><PaymentIcon icon={method?.icon} className="w-5 h-5" /></div>
                        <div className="text-left">
                          <p className="text-sm font-semibold uppercase">{method.name}</p>
                          <p className="text-[9px] font-bold text-muted-foreground uppercase">{method.desc}</p>
                        </div>
                      </div>
                      {selectedPayment.id === method.id && <div className="w-2.5 h-2.5 rounded-full bg-primary" />}
                    </div>
                  ))
                )}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        <Dialog open={isPaymentSheetOpen} onOpenChange={setIsPaymentSheetOpen}>
          <DialogContent className="max-w-md bg-[#FAF9F6] border border-[#DFDAD0] rounded-2xl p-6 shadow-2xl">
            <DialogHeader className="text-left mb-4">
              <DialogTitle className="text-xl font-semibold uppercase tracking-tight">Metode Pembayaran</DialogTitle>
              <DialogDescription className="text-[10px] font-bold text-muted-foreground uppercase">Pilih gerbang kliring untuk penyelesaian dana.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {enabledPaymentMethods.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-semibold text-muted-foreground uppercase">Tidak Ada Metode Tersedia</p>
                  <p className="text-[10px] text-muted-foreground mt-1">Hubungi administrator untuk mengaktifkan metode pembayaran.</p>
                </div>
              ) : (
                enabledPaymentMethods.map((method) => (
                  <div 
                    key={method.id} 
                    onClick={() => { setSelectedPayment(method); setIsPaymentSheetOpen(false); }}
                    className={cn(
                      "p-5 rounded-2xl border border-border flex items-center justify-between transition-all cursor-pointer",
                      selectedPayment.id === method.id ? "border-primary bg-primary/5" : "bg-card hover:border-primary/10"
                    )}
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-primary"><PaymentIcon icon={method?.icon} className="w-5 h-5" /></div>
                      <div className="text-left">
                        <p className="text-sm font-semibold uppercase">{method.name}</p>
                        <p className="text-[9px] font-bold text-muted-foreground uppercase">{method.desc}</p>
                      </div>
                    </div>
                    {selectedPayment.id === method.id && <div className="w-2.5 h-2.5 rounded-full bg-primary" />}
                  </div>
                ))
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={isCheckoutDialogOpen} onOpenChange={setIsCheckoutDialogOpen}>
        <DialogContent className="max-w-md w-[95vw] sm:w-full rounded-2xl sm:rounded-2xl bg-[#FAF9F6] border border-[#DFDAD0] p-0 overflow-hidden shadow-2xl max-h-[92vh] flex flex-col my-auto">
          <div className="bg-[#111111] hover:bg-[#222222] text-white h-2.5 w-full shrink-0" />
          <div className="p-4 sm:p-7 space-y-4 sm:space-y-6 overflow-y-auto flex-1 overscroll-contain">
            <DialogHeader className="text-center space-y-1.5">
              <div className="w-10 h-10 rounded-2xl bg-[#111111] hover:bg-[#222222] text-white mx-auto flex items-center justify-center shadow-xl p-2 mb-1"><LogoIcon className="text-white" /></div>
              <DialogTitle className="text-lg sm:text-xl font-semibold uppercase tracking-tight">
                {activeTab === 'jual' ? "ALIBANK CRYPTO EXCHANGE" : "ALIBANK SECURE GATEWAY"}
              </DialogTitle>
              <DialogDescription className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">
                {activeTab === 'jual' 
                  ? `Konfirmasi Jual ${selectedAsset?.symbol || 'Kripto'} ke Saldo Dompet` 
                  : `Konfirmasi Beli via ${selectedPayment?.name || 'Metode Kliring'}`}
              </DialogDescription>
            </DialogHeader>

            <div className="bg-[#FAF9F6] rounded-2xl p-4 sm:p-5 text-center space-y-1 border border-[#DFDAD0]">
              <p className="text-[9px] font-semibold uppercase text-muted-foreground tracking-widest">
                {activeTab === 'jual' ? "Total Diterima" : "Total Bayar"}
              </p>
              <h3 className="text-2xl sm:text-3xl font-semibold text-foreground">Rp {(totalAmountIdr || 0).toLocaleString('id-ID')}</h3>
              <p className="text-[9px] font-semibold text-primary uppercase">
                {activeTab === 'jual' 
                  ? `Menjual ≈ ${estimatedCrypto} ${selectedAsset?.symbol || 'ALX'}` 
                  : `≈ $ ${usdValue}`}
              </p>
            </div>

            <div className="space-y-4">
              {activeTab === 'jual' ? (
                <Button 
                  onClick={() => finalizeTransaction({ id: 'SELL-' + Date.now(), gateway: 'Saldo Dompet' })}
                  disabled={isProcessing}
                  className="w-full h-16 bg-[#111111] hover:bg-[#222222] text-white rounded-2xl font-semibold uppercase shadow-xl flex items-center justify-center gap-3"
                >
                  {isProcessing ? <Loader2 className="animate-spin w-5 h-5" /> : "KONFIRMASI PENJUALAN"}
                </Button>
              ) : selectedPayment?.id === 'card' ? (
                <div className="min-h-[160px] flex flex-col items-center justify-center">
                  {gatewayError ? (
                    <div className="text-center p-4 space-y-3">
                      <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
                      <p className="text-[10px] font-bold text-rose-500 uppercase">{gatewayError}</p>
                      <button 
                        onClick={() => { setGatewayError(null); retryCount.current = 0; renderInProgress.current = false; setPaypalRendered(false); setTimeout(renderPayPalButtons, 300); }}
                        className="text-[9px] font-semibold uppercase underline text-primary"
                      >Coba Lagi</button>
                    </div>
                  ) : (
                    <>
                      {/* PayPal container - always rendered so ref is stable */}
                      <div ref={paypalContainerRef} className="w-full min-h-[150px]" />
                      {/* Overlay loading spinner while PayPal SDK is loading */}
                      {(!paypalReady || !paypalRendered) && !gatewayError && (
                        <div className="flex flex-col items-center gap-3 py-4">
                          <Loader2 className="animate-spin text-primary w-6 h-6" />
                          <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">
                            {!paypalReady ? "Menghubungi server PayPal..." : "Memuat tombol pembayaran..."}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : ['doku', 'doku_va', 'doku_qris', 'doku_retail'].includes(selectedPayment?.id) ? (
                <Button 
                  onClick={() => handleDokuPayment(selectedPayment.id)} 
                  disabled={isProcessing}
                  className="w-full h-16 bg-[#111111] hover:bg-[#222222] text-white rounded-2xl font-semibold uppercase shadow-xl flex items-center justify-center gap-3"
                >
                  {isProcessing ? <Loader2 className="animate-spin w-5 h-5" /> : <><ShieldCheck className="w-5 h-5" /> BAYAR DENGAN DOKU PRODUCTION</>}
                </Button>
              ) : selectedPayment?.id === 'midtrans' ? (
                <Button 
                  onClick={handleMidtransPayment} 
                  disabled={isProcessing}
                  className="w-full h-16 bg-[#111111] hover:bg-[#222222] text-white rounded-2xl font-semibold uppercase shadow-xl flex items-center justify-center gap-3"
                >
                  {isProcessing ? <Loader2 className="animate-spin w-5 h-5" /> : <><Zap className="w-5 h-5" /> BAYAR DENGAN SNAP</>}
                </Button>
              ) : selectedPayment?.id === 'ipaymu' ? (
                <Button 
                  onClick={handleIpaymuPayment} 
                  disabled={isProcessing}
                  className="w-full h-16 bg-[#111111] hover:bg-[#222222] text-white rounded-2xl font-semibold uppercase shadow-xl flex items-center justify-center gap-3"
                >
                  {isProcessing ? <Loader2 className="animate-spin w-5 h-5" /> : <><Landmark className="w-5 h-5" /> BAYAR DENGAN IPAYMU</>}
                </Button>
              ) : selectedPayment?.id === 'nfc' ? (
                // SOFTPOS / TAP-ON-PHONE PAYMENT FLOW
                <div className="space-y-4">
                  {softPosReceipt ? (
                    // Struk Transaksi EDC Digital Resmi
                    <EdcSalesDraft 
                      receipt={softPosReceipt} 
                      onDone={() => {
                        setIsCheckoutDialogOpen(false);
                        setStep('success');
                      }} 
                    />
                  ) : (
                    <>
                      {/* Kartu Bank Dinamis Berdasarkan BIN Detector */}
                      <BankCardBadge 
                        cardInfo={detectedCardBin} 
                        cardHolder={nfcCardHolder || "NAMA PEMEGANG KARTU"} 
                        expiry={nfcCardExpiry || "2030-12"} 
                        isNfcTapped={nfcStatus === 'verifying' || nfcStatus === 'success'} 
                      />

                      {/* Alert Khusus untuk Kartu E-Money Offline */}
                      {(detectedCardBin.cardType === 'PREPAID / E-MONEY' || detectedCardBin.cardType === 'PREPAID') && (
                        <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-1.5 text-left">
                          <div className="flex items-center gap-1.5 text-amber-500 font-semibold text-[9px] uppercase">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Kartu Prabayar Offline (Stored-Value Chip)</span>
                          </div>
                          <p className="text-[8px] text-muted-foreground leading-relaxed">
                            Kartu <strong>{detectedCardBin.bank.shortName} e-Money</strong> menyimpan saldo secara offline di dalam chip fisik kartu (bukan rekening bank online). Pemotongan saldo e-money memerlukan hardware SAM resmi Mandiri.
                            Untuk pemotongan saldo rekening langsung via SoftPOS AliBank, gunakan <strong>Kartu Debit Mandiri Contactless</strong> (logo gelombang) atau kartu Debit/Kredit bank lainnya.
                          </p>
                        </div>
                      )}

                      {/* Info Terminal SoftPOS & Rekening Penampungan */}
                      <div className="p-3 bg-[#FAF9F6] rounded-xl border border-[#DFDAD0] flex items-center justify-between text-[8px] font-bold text-muted-foreground">
                        <div className="space-y-0.5">
                          <span className="text-foreground font-semibold flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-emerald-500" />
                            SOFTPOS TERMINAL: ALX-SOFTPOS-01
                          </span>
                          <span className="text-[7.5px] block">Mitra Acquirer: AliBank Financial Network • PT. DMT NETWORK SOLUTIONS</span>
                        </div>
                        <Badge variant="outline" className="text-[7.5px] font-semibold uppercase text-emerald-500 border-emerald-500/30">
                          PCI MPoC LIVE
                        </Badge>
                      </div>

                      {nfcStatus === 'scanning' && (
                        <div className="flex flex-col items-center justify-center p-6 bg-white border border-[#DFDAD0] rounded-2xl relative overflow-hidden text-center space-y-4">
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20">
                            <div className="w-48 h-48 rounded-full border border-primary animate-ping" />
                            <div className="w-32 h-32 rounded-full border border-primary animate-ping [animation-delay:0.5s]" />
                          </div>
                          
                          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-primary animate-pulse relative z-10">
                            <Wifi className="w-8 h-8 rotate-90" />
                          </div>
                          
                          <div className="space-y-2 relative z-10">
                            <h4 className="text-sm font-semibold uppercase text-foreground">Menunggu Pengetapan Kartu...</h4>
                            <p className="text-[10px] font-bold text-muted-foreground uppercase leading-relaxed">
                              Tempelkan kartu debit/kredit contactless (BCA, Mandiri, BRI, BNI, GPN, Visa, Mastercard) pada belakang ponsel Anda.
                            </p>
                          </div>

                          <div className="w-full pt-4 border-t border-[#DFDAD0]">
                            <Button 
                              onClick={() => setNfcStatus('idle')}
                              className="h-10 text-[10px] w-full rounded-xl font-semibold uppercase bg-muted text-foreground border-none"
                            >
                              Gunakan Input Manual Kartu
                            </Button>
                          </div>
                        </div>
                      )}

                      {nfcStatus === 'verifying' && (
                        <div className="flex flex-col items-center justify-center p-8 bg-white border border-[#DFDAD0] rounded-2xl text-center space-y-4">
                          <Loader2 className="animate-spin text-primary w-8 h-8" />
                          <div>
                            <h4 className="text-sm font-semibold uppercase text-foreground">Otorisasi EMV Contactless...</h4>
                            <p className="text-[9px] font-bold text-muted-foreground uppercase mt-1">
                              Menyiapkan Sesi Verifikasi CVV &amp; OTP 3D-Secure AliBank
                            </p>
                          </div>
                        </div>
                      )}

                      {nfcStatus === 'challenge' && nfc3dsUrl && (
                        <div className="bg-card border border-primary/40 rounded-2xl overflow-hidden space-y-2">
                          <div className="px-3.5 py-2.5 bg-primary/10 border-b border-primary/20 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                              <div className="truncate">
                                <p className="text-[10px] font-semibold uppercase text-primary truncate">
                                  Verifikasi CVV &amp; OTP 3D-Secure AliBank
                                </p>
                                <p className="text-[8px] font-mono text-muted-foreground truncate">
                                  {detectedCardBin.bank.shortName} • {detectedCardBin.maskedPan} • Rp {totalAmountIdr.toLocaleString('id-ID')}
                                </p>
                              </div>
                            </div>
                            <Badge className="bg-primary text-primary-foreground text-[8px] font-semibold shrink-0">
                              {nfcTokenized ? "TOKEN AKTIF" : "3DS LIVE"}
                            </Badge>
                          </div>

                          {(nfcCardNumber || nfcCardExpiry) && (
                            <div className="px-3 py-1.5 bg-[#FAF9F6] border-b border-[#DFDAD0] flex items-center gap-2 flex-wrap">
                              <span className="text-[8px] font-bold text-muted-foreground uppercase">Isi Cepat NFC:</span>
                              {nfcCardNumber && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2.5 text-[9px] font-semibold"
                                  onClick={() => {
                                    const cleanPan = nfcCardNumber.replace(/\s+/g, '');
                                    if ((window as any).AndroidBridge?.copyToClipboard) {
                                      (window as any).AndroidBridge.copyToClipboard(cleanPan);
                                    } else {
                                      navigator.clipboard?.writeText(cleanPan);
                                    }
                                    toast({ title: "Nomor Kartu Disalin", description: "Tempel (paste) pada kolom Card Number." });
                                  }}
                                >
                                  Salin No. Kartu
                                </Button>
                              )}
                              {nfcCardExpiry && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2.5 text-[9px] font-semibold"
                                  onClick={() => {
                                    const m = nfcCardExpiry.match(/^(\d{4})-(\d{2})$/);
                                    const mmYy = m ? `${m[2]}/${m[1].slice(-2)}` : nfcCardExpiry;
                                    if ((window as any).AndroidBridge?.copyToClipboard) {
                                      (window as any).AndroidBridge.copyToClipboard(mmYy);
                                    } else {
                                      navigator.clipboard?.writeText(mmYy);
                                    }
                                    toast({ title: `Expiry (${mmYy}) Disalin`, description: "Tempel (paste) pada kolom Expiry Date." });
                                  }}
                                >
                                  Salin Expiry ({(() => {
                                    const m = nfcCardExpiry.match(/^(\d{4})-(\d{2})$/);
                                    return m ? `${m[2]}/${m[1].slice(-2)}` : nfcCardExpiry;
                                  })()})
                                </Button>
                              )}
                            </div>
                          )}

                          <div className="w-full h-[430px] bg-white">
                            <iframe
                              src={nfc3dsUrl}
                              title="AliBank 3D-Secure Verification"
                              className="w-full h-full border-0"
                              allow="payment *"
                            />
                          </div>

                          <div className="px-3 pb-3 pt-1 flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isChecking3ds || !nfc3dsOrderId}
                              onClick={async () => {
                                if (!nfc3dsOrderId) return;
                                setIsChecking3ds(true);
                                try {
                                  const res = await fetch(`/api/payments/doku-checkout?orderId=${encodeURIComponent(nfc3dsOrderId)}`);
                                  const data = await res.json();
                                  if (data?.settled || data?.transactionStatus === 'SUCCESS') {
                                    playNfcBeep();
                                    setNfc3dsUrl(null);
                                    setNfcStatus('success');
                                    setIsCheckoutDialogOpen(false);
                                    setStep('success');
                                    toast({ title: "Pembayaran Kartu Berhasil", description: "Dana terverifikasi & saldo dikreditkan." });
                                  } else {
                                    toast({ title: "Menunggu Verifikasi", description: `Status: ${data?.transactionStatus || 'PENDING'}. Selesaikan CVV/OTP di atas.` });
                                  }
                                } catch {
                                  toast({ variant: "destructive", title: "Gagal Cek Status", description: "Periksa koneksi internet Anda." });
                                } finally {
                                  setIsChecking3ds(false);
                                }
                              }}
                              className="flex-1 h-9 text-[10px] font-semibold uppercase bg-primary text-primary-foreground"
                            >
                              {isChecking3ds ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                              Cek Status Pembayaran
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setNfc3dsUrl(null);
                                setNfc3dsOrderId(null);
                                setNfcStatus('idle');
                              }}
                              className="h-9 text-[10px] font-semibold uppercase"
                            >
                              Batal
                            </Button>
                          </div>
                        </div>
                      )}

                      {(nfcStatus === 'idle' || nfcStatus === 'failed') && (
                        <div className="space-y-3.5">
                          <div className="p-4 rounded-xl bg-white border border-[#DFDAD0] space-y-3">
                            <div className="flex justify-between items-center pb-2 border-b border-[#DFDAD0]">
                              <span className="text-[9px] font-semibold uppercase text-muted-foreground">Form Otorisasi Kartu Contactless</span>
                              <Badge className="bg-primary/10 text-primary border-none text-[8px] font-semibold uppercase">
                                {detectedCardBin.bank.shortName} • {detectedCardBin.cardType}
                              </Badge>
                            </div>

                            <div className="space-y-2.5">
                              <div className="space-y-1">
                                <label className="text-[9px] font-semibold text-muted-foreground uppercase">Nama Pemegang Kartu</label>
                                <Input 
                                  placeholder="NAMA PEMEGANG KARTU"
                                  value={nfcCardHolder}
                                  onChange={(e) => setNfcCardHolder(e.target.value.toUpperCase())}
                                  className="h-10 bg-[#FAF9F6] border-[#DFDAD0] text-[10px] font-semibold uppercase"
                                />
                              </div>

                              <div className="space-y-1">
                                <div className="flex justify-between">
                                  <label className="text-[9px] font-semibold text-muted-foreground uppercase">Nomor Kartu (PAN)</label>
                                  <span className="text-[8px] font-mono text-primary font-bold">
                                    {detectedCardBin.bank.shortName} {detectedCardBin.network}
                                  </span>
                                </div>
                                <Input 
                                  placeholder="0000 0000 0000 0000"
                                  value={nfcCardNumber}
                                  onChange={(e) => {
                                    const val = e.target.value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
                                    const matches = val.match(/\d{4,16}/g);
                                    const match = matches && matches[0] || '';
                                    const parts = [];
                                    for (let i = 0, len = match.length; i < len; i += 4) {
                                      parts.push(match.substring(i, i + 4));
                                    }
                                    if (parts.length > 0) {
                                      setNfcCardNumber(parts.join(' '));
                                    } else {
                                      setNfcCardNumber(val);
                                    }
                                  }}
                                  className="h-10 bg-[#FAF9F6] border-[#DFDAD0] text-[10px] font-mono tracking-widest font-semibold"
                                  maxLength={19}
                                />
                              </div>

                              <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                  <label className="text-[9px] font-semibold text-muted-foreground uppercase">Masa Berlaku (YYYY-MM)</label>
                                  <Input 
                                    placeholder="YYYY-MM"
                                    value={nfcCardExpiry}
                                    onChange={(e) => {
                                      const val = e.target.value.replace(/\s+/g, '').replace(/[^0-9-]/gi, '');
                                      setNfcCardExpiry(val);
                                    }}
                                    className="h-10 bg-[#FAF9F6] border-[#DFDAD0] text-[10px] font-mono font-semibold"
                                    maxLength={7}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[9px] font-semibold text-muted-foreground uppercase">Kode Keamanan (CVV)</label>
                                  <div className="relative">
                                    <Input 
                                      type={showNfcCvv ? "text" : "password"}
                                      placeholder="•••"
                                      value={nfcCardCvv}
                                      onChange={(e) => setNfcCardCvv(e.target.value.replace(/[^0-9]/g, ''))}
                                      className="h-10 bg-[#FAF9F6] border-[#DFDAD0] text-[10px] font-mono font-semibold text-center pr-10"
                                      maxLength={4}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowNfcCvv(!showNfcCvv)}
                                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    >
                                      {showNfcCvv ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          {nfcError && (
                            <p className="text-[9px] font-bold text-rose-500 uppercase text-center">{nfcError}</p>
                          )}

                          <div className="grid grid-cols-2 gap-3 pt-3 sticky bottom-0 bg-[#FAF9F6]/95 backdrop-blur-md pb-2 z-20 border-t border-[#DFDAD0]">
                            <Button 
                              variant="outline"
                              onClick={() => {
                                if (typeof window !== 'undefined' && 'NDEFReader' in window) {
                                  startNfcScanning();
                                } else {
                                  toast({ title: "Sensor NFC", description: "Sensor siap. Dekatkan kartu ke sensor NFC smartphone Anda." });
                                }
                              }}
                              className="h-12 rounded-xl font-semibold uppercase text-[10px]"
                              disabled={isProcessing}
                            >
                              <Wifi className="w-4 h-4 mr-1 rotate-90" /> Cari Sensor
                            </Button>
                            <Button 
                              onClick={() => handleNfcPayment()}
                              className="h-12 bg-[#111111] hover:bg-[#222222] text-white rounded-xl font-semibold uppercase shadow-xl text-[10px]"
                              disabled={isProcessing}
                            >
                              {isProcessing ? <Loader2 className="animate-spin w-4 h-4" /> : "OTORISASI KARTU"}
                            </Button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                // BANK TRANSFER FLOW
                <div className="space-y-4">
                  {bankStep === 'instructions' ? (
                    <div className="space-y-4">
                      <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-3">
                        <p className="text-[9px] font-semibold uppercase text-amber-600 tracking-widest">Rekening Tujuan Transfer</p>
                        <div className="space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="text-[10px] font-bold text-muted-foreground uppercase">Bank</span>
                            <span className="text-sm font-semibold">Bank Syariah Indonesia (BSI)</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-[10px] font-bold text-muted-foreground uppercase">No. Rekening</span>
                            <span className="text-sm font-semibold font-mono">7216683913</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-[10px] font-bold text-muted-foreground uppercase">Atas Nama</span>
                            <span className="text-sm font-semibold">PT DMT Network Solutions</span>
                          </div>
                        </div>
                        <div className="h-px bg-amber-500/20" />
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] font-semibold uppercase text-amber-700">Total Transfer (inc. kode unik)</span>
                          <span className="text-lg font-semibold text-amber-700">
                            Rp {uniqueCode > 0 ? (totalAmountIdr + uniqueCode).toLocaleString('id-ID') : totalAmountIdr.toLocaleString('id-ID')}
                          </span>
                        </div>
                        {uniqueCode > 0 && (
                          <div className="flex justify-between items-center">
                            <span className="text-[9px] font-bold text-muted-foreground uppercase">Kode Unik (3 digit terakhir)</span>
                            <Badge className="bg-primary/20 text-primary font-semibold border-none text-sm px-3">{uniqueCode}</Badge>
                          </div>
                        )}
                      </div>
                      {uniqueCode === 0 ? (
                        <Button 
                          onClick={handleInitBankTransfer}
                          className="w-full h-14 bg-[#111111] hover:bg-[#222222] text-white rounded-2xl font-semibold uppercase shadow-xl"
                        >
                          <Banknote className="w-5 h-5 mr-2" /> Tampilkan Instruksi Transfer
                        </Button>
                      ) : (
                        <Button 
                          onClick={() => setBankStep('upload')}
                          className="w-full h-14 bg-slate-800 text-white rounded-2xl font-semibold uppercase shadow-xl"
                        >
                          <Upload className="w-5 h-5 mr-2" /> Sudah Transfer? Upload Bukti
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-[9px] font-semibold uppercase text-muted-foreground tracking-widest">Upload Bukti Transfer</p>
                      <input 
                        ref={proofInputRef}
                        id="proof-upload-input"
                        title="Upload Bukti Transfer"
                        aria-label="Upload Bukti Transfer"
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={handleProofSelect}
                      />
                      {proofPreview ? (
                        <div className="relative rounded-2xl overflow-hidden border border-[#DFDAD0]">
                          <img src={proofPreview} alt="Bukti" className="w-full max-h-48 object-cover" />
                          <button 
                            onClick={() => { setProofFile(null); setProofPreview(null); }}
                            className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center"
                            title="Hapus Bukti"
                            aria-label="Hapus Bukti"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div 
                          onClick={() => proofInputRef.current?.click()}
                          className="w-full h-32 rounded-2xl border-2 border-dashed border-[#DFDAD0] flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-all"
                        >
                          <Upload className="w-8 h-8 text-muted-foreground" />
                          <p className="text-[10px] font-bold text-muted-foreground uppercase">Tap untuk pilih foto bukti transfer</p>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <Button 
                          variant="outline"
                          onClick={() => setBankStep('instructions')}
                          className="h-12 rounded-xl font-semibold uppercase text-[10px]"
                        >
                          Kembali
                        </Button>
                        <Button 
                          onClick={handleSubmitBankTransfer}
                          disabled={isUploadingProof}
                          className="h-12 bg-[#111111] hover:bg-[#222222] text-white rounded-xl font-semibold uppercase shadow-lg text-[10px]"
                        >
                          {isUploadingProof ? <Loader2 className="animate-spin w-4 h-4" /> : <><CheckCircle2 className="w-4 h-4 mr-1" /> Konfirmasi</>}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              
              <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/10 flex gap-3 mt-4">
                <ShieldCheck className="w-5 h-5 text-blue-500 shrink-0" />
                <p className="text-[8px] font-bold text-muted-foreground uppercase leading-relaxed">Node keamanan SSL AliBank V3 melindungi setiap transaksi Anda.</p>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {isMobile ? (
        <Sheet open={isCurrencySheetOpen} onOpenChange={setIsCurrencySheetOpen}>
          <SheetContent side="bottom" className="rounded-t-[2.5rem] p-0 border-none bg-[#FAF9F6] h-[80vh] overflow-hidden flex flex-col">
            <div className="w-10 h-1 bg-muted rounded-full mx-auto mt-3 mb-6 shrink-0" />
            <div className="px-6 pb-2 shrink-0">
              <SheetHeader className="text-left mb-6">
                <SheetTitle className="text-2xl font-semibold uppercase tracking-tight">Pilih Mata Uang</SheetTitle>
                <SheetDescription className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Pilih mata uang pembayaran.</SheetDescription>
              </SheetHeader>
              <div className="relative mb-4"><Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input placeholder="Cari Mata Uang..." value={currencySearch} onChange={(e) => setCurrencySearch(e.target.value)} className="h-12 pl-12 bg-[#FAF9F6] border-none rounded-xl text-xs font-bold" /></div>
            </div>
            <div className="px-6 pb-6 overflow-y-auto no-scrollbar flex-1">
              <div className="space-y-1">
                {currencies.filter(c => c.code.toLowerCase().includes(currencySearch.toLowerCase())).map((c) => (
                  <div key={c.code} onClick={() => { setSelectedCurrency(c); setIsCurrencySheetOpen(false); setCurrencySearch(""); }} className={cn("flex items-center justify-between p-4 rounded-2xl cursor-pointer transition-all", selectedCurrency.code === c.code ? "bg-primary/10 border border-primary/20" : "hover:bg-muted/50")}>
                    <div className="flex items-center gap-4"><div className={cn("w-11 h-11 rounded-full flex items-center justify-center text-white font-black text-xs shadow-sm border-2 border-background shrink-0", c.color)}>{c.symbol.length > 2 ? c.code[0] : c.symbol}</div><div><h4 className="text-base font-semibold uppercase leading-none">{c.code}</h4><p className="text-[10px] font-bold text-muted-foreground uppercase mt-1">{c.name}</p></div></div>
                    {selectedCurrency.code === c.code && <div className="w-2.5 h-2.5 rounded-full bg-primary" />}
                  </div>
                ))}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        <Dialog open={isCurrencySheetOpen} onOpenChange={setIsCurrencySheetOpen}>
          <DialogContent className="max-w-md bg-[#FAF9F6] border border-[#DFDAD0] rounded-2xl p-6 shadow-2xl flex flex-col max-h-[80vh] overflow-hidden">
            <DialogHeader className="text-left mb-4 shrink-0">
              <DialogTitle className="text-xl font-semibold uppercase tracking-tight">Pilih Mata Uang</DialogTitle>
              <DialogDescription className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Pilih mata uang pembayaran.</DialogDescription>
            </DialogHeader>
            <div className="relative mb-4 shrink-0">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Cari Mata Uang..." value={currencySearch} onChange={(e) => setCurrencySearch(e.target.value)} className="h-12 pl-12 bg-[#FAF9F6] border-none rounded-xl text-xs font-bold" />
            </div>
            <div className="overflow-y-auto no-scrollbar flex-1 pr-1">
              <div className="space-y-1">
                {currencies.filter(c => c.code.toLowerCase().includes(currencySearch.toLowerCase())).map((c) => (
                  <div key={c.code} onClick={() => { setSelectedCurrency(c); setIsCurrencySheetOpen(false); setCurrencySearch(""); }} className={cn("flex items-center justify-between p-4 rounded-2xl cursor-pointer transition-all", selectedCurrency.code === c.code ? "bg-primary/10 border border-primary/20" : "hover:bg-muted/50")}>
                    <div className="flex items-center gap-4"><div className={cn("w-11 h-11 rounded-full flex items-center justify-center text-white font-black text-xs shadow-sm border-2 border-background shrink-0", c.color)}>{c.symbol.length > 2 ? c.code[0] : c.symbol}</div><div><h4 className="text-base font-semibold uppercase leading-none">{c.code}</h4><p className="text-[10px] font-bold text-muted-foreground uppercase mt-1">{c.name}</p></div></div>
                    {selectedCurrency.code === c.code && <div className="w-2.5 h-2.5 rounded-full bg-primary" />}
                  </div>
                ))}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {isMobile ? (
        <Sheet open={isAssetSheetOpen} onOpenChange={(open) => { setIsAssetSheetOpen(open); if (!open) setAssetSearch(""); }}>
          <SheetContent side="bottom" className="rounded-t-[2.5rem] p-0 border-none bg-[#FAF9F6] h-auto max-h-[85vh] overflow-hidden flex flex-col pb-10">
            <div className="w-10 h-1 bg-muted rounded-full mx-auto mt-3 mb-4 shrink-0" />
            <div className="px-6 flex-1 flex flex-col min-h-0">
              <SheetHeader className="text-left mb-4 shrink-0"><SheetTitle className="text-xl font-semibold uppercase tracking-tight">Pilih Aset</SheetTitle></SheetHeader>
              {/* Search bar */}
              <div className="relative mb-4 shrink-0">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Cari koin..."
                  value={assetSearch}
                  onChange={(e) => setAssetSearch(e.target.value)}
                  className="pl-10 h-10 rounded-xl bg-[#FAF9F6] border-[#DFDAD0] text-sm"
                />
              </div>
              <div className="space-y-2 overflow-y-auto no-scrollbar flex-1 pb-6 min-h-0">
                {coinsList.filter(a => 
                  a.name.toLowerCase().includes(assetSearch.toLowerCase()) ||
                  a.symbol.toLowerCase().includes(assetSearch.toLowerCase())
                ).map((asset) => (
                  <div key={asset.symbol} onClick={() => { setSelectedAssetSymbol(asset.symbol); setIsAssetSheetOpen(false); setAssetSearch(""); }} className={cn("p-5 rounded-2xl border border-border flex items-center justify-between transition-all cursor-pointer", selectedAsset.symbol === asset.symbol ? "border-primary bg-primary/5" : "bg-card hover:border-primary/10")}>
                    <div className="flex items-center gap-4">
                      <div className={cn("w-10 h-10 rounded-full flex items-center justify-center overflow-hidden shrink-0", asset.isNative ? "bg-[#111111] hover:bg-[#222222] text-white p-2" : "bg-muted relative p-1 shadow-md")}>
                        {asset.isNative ? (
                          <LogoIcon className="text-white w-full h-full" />
                        ) : (
                          <>
                            <img 
                              src={`https://assets.coincap.io/assets/icons/${asset.symbol.toLowerCase()}@2x.png`} 
                              className="object-cover w-full h-full rounded-full" 
                              alt={asset.symbol} 
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                                const fallback = (e.target as HTMLImageElement).nextElementSibling;
                                if (fallback) fallback.classList.remove('hidden');
                              }}
                            />
                            <div className="hidden absolute inset-0 flex items-center justify-center bg-muted rounded-full font-semibold text-xs text-slate-400">
                              {asset.symbol[0]}
                            </div>
                          </>
                        )}
                      </div>
                      <div>
                        <h4 className="text-sm font-semibold uppercase leading-none">{asset.name}</h4>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className="text-[10px] font-bold text-muted-foreground uppercase">{asset.symbol}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-foreground">
                        {(asset.priceUsd ?? 0) >= 1 
                          ? (asset.priceUsd ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) 
                          : (asset.priceUsd ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        <Dialog open={isAssetSheetOpen} onOpenChange={(open) => { setIsAssetSheetOpen(open); if (!open) setAssetSearch(""); }}>
          <DialogContent className="max-w-sm w-full bg-[#FAF9F6] border border-[#DFDAD0] rounded-2xl p-6 shadow-2xl flex flex-col" style={{ maxHeight: '75vh' }}>
            <DialogHeader className="text-left mb-3 shrink-0">
              <DialogTitle className="text-lg font-semibold uppercase tracking-tight">Pilih Aset</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">{coinsList.length} aset tersedia</DialogDescription>
            </DialogHeader>
            {/* Search bar */}
            <div className="relative mb-3 shrink-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                placeholder="Cari koin..."
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
                className="pl-9 h-9 rounded-xl bg-[#FAF9F6] border-[#DFDAD0] text-xs"
              />
            </div>
            <div className="overflow-y-auto no-scrollbar flex-1 min-h-0 space-y-1.5 pr-0.5">
              {coinsList.filter(a =>
                a.name.toLowerCase().includes(assetSearch.toLowerCase()) ||
                a.symbol.toLowerCase().includes(assetSearch.toLowerCase())
              ).map((asset) => (
                <div key={asset.symbol} onClick={() => { setSelectedAssetSymbol(asset.symbol); setIsAssetSheetOpen(false); setAssetSearch(""); }} className={cn("p-3.5 rounded-2xl border flex items-center justify-between transition-all cursor-pointer", selectedAsset.symbol === asset.symbol ? "border-primary bg-primary/5" : "border-border/60 bg-card hover:border-primary/30 hover:bg-muted/30")}>
                  <div className="flex items-center gap-3">
                    <div className={cn("w-9 h-9 rounded-full flex items-center justify-center overflow-hidden shrink-0", asset.isNative ? "bg-[#111111] hover:bg-[#222222] text-white p-1.5" : "bg-muted relative p-1 shadow-md")}>
                      {asset.isNative ? (
                        <LogoIcon className="text-white w-full h-full" />
                      ) : (
                        <>
                          <img 
                            src={`https://assets.coincap.io/assets/icons/${asset.symbol.toLowerCase()}@2x.png`} 
                            className="object-cover w-full h-full rounded-full" 
                            alt={asset.symbol} 
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                              const fallback = (e.target as HTMLImageElement).nextElementSibling;
                              if (fallback) fallback.classList.remove('hidden');
                            }}
                          />
                          <div className="hidden absolute inset-0 flex items-center justify-center bg-muted rounded-full font-semibold text-xs text-slate-400">
                            {asset.symbol[0]}
                          </div>
                        </>
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold uppercase leading-none">{asset.name}</h4>
                      <span className="text-[9px] font-bold text-muted-foreground uppercase">{asset.symbol}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <p className="text-xs font-semibold text-foreground">
                      ${(asset.priceUsd ?? 0) >= 1 
                        ? (asset.priceUsd ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) 
                        : (asset.priceUsd ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
                    </p>
                    {selectedAsset.symbol === asset.symbol && <div className="w-1.5 h-1.5 rounded-full bg-primary ml-auto mt-1" />}
                  </div>
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export default function CryptoBuyPage() {
  return (
    <CryptoErrorBoundary>
      <Suspense fallback={
        <div className="h-screen bg-[#FAF9F6] text-foreground flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      }>
        <CryptoBuyPageInner />
      </Suspense>
    </CryptoErrorBoundary>
  );
}

