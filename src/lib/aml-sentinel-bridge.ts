import { PAYMENT_SECURITY_LIMITS } from '@/lib/payment-anomaly-detector';
import { fetchAlxPoolOracle } from '@/lib/alx-pool-oracle';

export type AmlRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type AmlRuleCode =
  | 'PPATK-CTR-500M'
  | 'PPATK-TKM-STRUCTURING'
  | 'PPATK-CRYPTO-10K-USD'
  | 'PPATK-VELOCITY-BURST'
  | 'PPATK-UNVERIFIED-KYC-HV'
  | 'PPATK-SOFTPOS-SPLIT-TAP'
  | 'PPATK-MANUAL-ADJ-HV'
  | 'PPATK-CLIENT-PHANTOM';

export type AmlEventType =
  | 'TRANSFER'
  | 'CRYPTO_WITHDRAW'
  | 'CRYPTO_DEPOSIT'
  | 'SOFTPOS_INIT'
  | 'EDC_CHARGE'
  | 'EDC_SETTLED'
  | 'EDC_VOID'
  | 'CHECKOUT_SETTLEMENT'
  | 'NFC_POS_CAPTURE';

export type SentinelSyncStatus = 'SENT' | 'PENDING' | 'FAILED' | 'SKIPPED';

export interface AmlEvaluationInput {
  txId: string;
  eventType: AmlEventType;
  userId?: string;
  userEmail?: string;
  customerName?: string;
  kycStatus?: string;
  asset: string;
  amount: number;
  amountIdr?: number;
  amountUsd?: number;
  sourceAccount?: string;
  destAccount?: string;
  counterparty?: string;
  gateway?: string;
  txDirection?: 'DEBIT' | 'CREDIT';
  fundingSource?: string;
  deviceId?: string;
  ipAddress?: string;
  geoLocation?: string;
  deviceRooted?: boolean;
  isDormantAccount?: boolean;
  source?: 'server' | 'client';
  category?: string;
  metadata?: Record<string, unknown>;
}

export interface AmlEvaluationResult {
  riskScore: number;
  riskLevel: AmlRiskLevel;
  ruleCodes: AmlRuleCode[];
  reasons: string[];
  requiresCtr: boolean;
  requiresEdd: boolean;
  amountIdr: number;
  amountUsd: number;
  sentinelSyncStatus: SentinelSyncStatus;
  sentinelAlertId?: string | null;
  sentinelDecision?: string | null;
  sentinelRiskScore?: number | null;
  sentinelHttpStatus?: number | null;
  sentinelError?: string | null;
  sentinelTargetUrl?: string | null;
  sentinelDuplicate?: boolean;
  evaluatedAt: string;
}

export interface SentinelDispatchResult {
  ok: boolean;
  status: SentinelSyncStatus;
  httpStatus?: number | null;
  targetUrl?: string | null;
  attemptedUrls?: string[];
  duplicate?: boolean;
  sentinelTxId?: string | null;
  sentinelAlertId?: string | null;
  sentinelDecision?: string | null;
  sentinelRiskScore?: number | null;
  error?: string | null;
}

interface WindowEntry {
  ts: number;
  amountIdr: number;
  eventType: AmlEventType;
}

const actorWindowCache = new Map<string, WindowEntry[]>();
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;
const WINDOW_60M_MS = 60 * 60 * 1000;
const WINDOW_30M_MS = 30 * 60 * 1000;
const WINDOW_5M_MS = 5 * 60 * 1000;

const CTR_THRESHOLD_IDR = 500_000_000;
const SMURF_LOW_IDR = 400_000_000;
const SOFTPOS_SINGLE_LIMIT_IDR = 15_000_000;
const SOFTPOS_STRUCTURING_1H_IDR = 35_000_000;
const UNVERIFIED_KYC_HV_IDR = 50_000_000;
const UNVERIFIED_KYC_HV_USD = 3_000;
const DEFAULT_USD_IDR = 16_800;

interface PriceCache {
  ts: number;
  idrPerUsd: number;
  usdPrices: Record<string, number>;
}
let cachedPrices: PriceCache = {
  ts: 0,
  idrPerUsd: DEFAULT_USD_IDR,
  usdPrices: {
    USDT: 1,
    USDC: 1,
    BTC: 65000,
    ETH: 2200,
    BNB: 580,
    SOL: 140,
    POL: 0.25,
    MATIC: 0.25,
    ALX: 0,
  },
};

async function refreshSpotPricesIfStale(): Promise<PriceCache> {
  const now = Date.now();
  if (now - cachedPrices.ts < 60_000) return cachedPrices;

  const nextPrices = { ...cachedPrices.usdPrices };
  let nextIdrPerUsd = cachedPrices.idrPerUsd;

  try {
    const alxOracle = await fetchAlxPoolOracle().catch(() => null);
    nextPrices.ALX = alxOracle && alxOracle.liquidityStatus === 'ACTIVE' && alxOracle.priceUsd > 0
      ? alxOracle.priceUsd
      : 0;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2000);
    try {
      const res = await fetch('https://www.okx.com/api/v5/market/tickers?instType=SPOT', {
        signal: ctrl.signal,
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        const rows = Array.isArray(json?.data) ? json.data : [];
        const wanted = ['BTC', 'ETH', 'BNB', 'SOL', 'POL', 'MATIC'];
        for (const sym of wanted) {
          const hit = rows.find((r: any) => r.instId === `${sym}-USDT`);
          const px = hit ? Number(hit.last) : 0;
          if (Number.isFinite(px) && px > 0) nextPrices[sym] = px;
        }
      }
    } finally {
      clearTimeout(timer);
    }

    const fxCtrl = new AbortController();
    const fxTimer = setTimeout(() => fxCtrl.abort(), 2000);
    try {
      const fxRes = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: fxCtrl.signal,
        cache: 'no-store',
      });
      if (fxRes.ok) {
        const fxJson = await fxRes.json();
        const idr = Number(fxJson?.rates?.IDR);
        if (Number.isFinite(idr) && idr > 10_000) nextIdrPerUsd = idr;
      }
    } finally {
      clearTimeout(fxTimer);
    }
  } catch {
    // Keep last known prices
  }

  cachedPrices = { ts: now, idrPerUsd: nextIdrPerUsd, usdPrices: nextPrices };
  return cachedPrices;
}

export async function normalizeAssetAmounts(
  asset: string,
  amount: number,
  providedIdr?: number,
  providedUsd?: number
): Promise<{ amountIdr: number; amountUsd: number; idrPerUsd: number }> {
  const cleanAsset = String(asset || 'IDR').toUpperCase();
  const absAmount = Math.abs(Number(amount) || 0);
  const prices = await refreshSpotPricesIfStale();
  const idrPerUsd = prices.idrPerUsd || DEFAULT_USD_IDR;

  if (cleanAsset === 'IDR') {
    const idr = Number.isFinite(providedIdr) && (providedIdr as number) > 0 ? (providedIdr as number) : absAmount;
    const usd = Number.isFinite(providedUsd) && (providedUsd as number) > 0 ? (providedUsd as number) : idr / idrPerUsd;
    return { amountIdr: Math.round(idr), amountUsd: Number(usd.toFixed(2)), idrPerUsd };
  }

  if (Number.isFinite(providedIdr) && (providedIdr as number) > 0 && Number.isFinite(providedUsd) && (providedUsd as number) > 0) {
    return {
      amountIdr: Math.round(providedIdr as number),
      amountUsd: Number((providedUsd as number).toFixed(2)),
      idrPerUsd,
    };
  }

  const unitUsd = cleanAsset === 'USD' ? 1 : (prices.usdPrices[cleanAsset] ?? 0);
  const usd = Number.isFinite(providedUsd) && (providedUsd as number) > 0
    ? (providedUsd as number)
    : absAmount * unitUsd;
  const idr = Number.isFinite(providedIdr) && (providedIdr as number) > 0
    ? (providedIdr as number)
    : usd * idrPerUsd;

  return {
    amountIdr: Math.round(idr),
    amountUsd: Number(usd.toFixed(2)),
    idrPerUsd,
  };
}

function pruneAndRecordActorWindow(actorKey: string, entry: WindowEntry): WindowEntry[] {
  const cutoff = entry.ts - WINDOW_24H_MS;
  const existing = (actorWindowCache.get(actorKey) || []).filter((e) => e.ts >= cutoff);
  existing.push(entry);
  const trimmed = existing.length > 200 ? existing.slice(-200) : existing;
  actorWindowCache.set(actorKey, trimmed);
  if (actorWindowCache.size > 5000) {
    const firstKey = actorWindowCache.keys().next().value;
    if (firstKey) actorWindowCache.delete(firstKey);
  }
  return trimmed;
}

export function evaluateLocalAmlRisk(
  input: AmlEvaluationInput,
  normalizedIdr: number,
  normalizedUsd: number
): AmlEvaluationResult {
  const now = Date.now();
  const actorKey = String(input.userId || input.userEmail || input.sourceAccount || 'anonymous').toLowerCase();
  const history = pruneAndRecordActorWindow(actorKey, {
    ts: now,
    amountIdr: normalizedIdr,
    eventType: input.eventType,
  });

  let score = 0;
  const ruleCodes: AmlRuleCode[] = [];
  const reasons: string[] = [];

  if (normalizedIdr >= CTR_THRESHOLD_IDR) {
    score += 65;
    ruleCodes.push('PPATK-CTR-500M');
    reasons.push(`Transaksi tunggal >= Rp 500 Jt (Rp ${normalizedIdr.toLocaleString('id-ID')}) wajib pelaporan LTKT/CTR PPATK.`);
  }

  const isSingleSmurfBand = normalizedIdr >= SMURF_LOW_IDR && normalizedIdr < CTR_THRESHOLD_IDR;
  const subCtr24h = history.filter((e) => e.amountIdr > 0 && e.amountIdr < CTR_THRESHOLD_IDR);
  const sumSubCtr24h = subCtr24h.reduce((acc, e) => acc + e.amountIdr, 0);
  const softpos1h = history.filter(
    (e) =>
      now - e.ts <= WINDOW_60M_MS &&
      (e.eventType === 'SOFTPOS_INIT' || e.eventType === 'NFC_POS_CAPTURE')
  );
  const sumSoftpos1h = softpos1h.reduce((acc, e) => acc + e.amountIdr, 0);

  if (
    isSingleSmurfBand ||
    (subCtr24h.length >= 3 && sumSubCtr24h >= CTR_THRESHOLD_IDR) ||
    (softpos1h.length >= 3 && sumSoftpos1h >= SOFTPOS_STRUCTURING_1H_IDR)
  ) {
    score += 55;
    ruleCodes.push('PPATK-TKM-STRUCTURING');
    reasons.push(
      isSingleSmurfBand
        ? `Indikasi structuring di rentang Rp 400 Jt–Rp 499 Jt (Rp ${normalizedIdr.toLocaleString('id-ID')}).`
        : `Indikasi smurfing/akumulasi cepat (${subCtr24h.length} tx / 24j total Rp ${sumSubCtr24h.toLocaleString('id-ID')}).`
    );
  }

  const isCryptoAsset = String(input.asset || 'IDR').toUpperCase() !== 'IDR';
  if (
    isCryptoAsset &&
    (input.eventType === 'CRYPTO_WITHDRAW' || input.eventType === 'TRANSFER') &&
    normalizedUsd >= PAYMENT_SECURITY_LIMITS.MAX_CRYPTO_WITHDRAW_USD
  ) {
    score += 50;
    ruleCodes.push('PPATK-CRYPTO-10K-USD');
    reasons.push(`Transaksi aset kripto bernilai tinggi >= US$${PAYMENT_SECURITY_LIMITS.MAX_CRYPTO_WITHDRAW_USD.toLocaleString('en-US')} (US$${normalizedUsd.toLocaleString('en-US')}).`);
  }

  const recent5m = history.filter((e) => now - e.ts <= WINDOW_5M_MS);
  if (recent5m.length >= 4) {
    score += 30;
    ruleCodes.push('PPATK-VELOCITY-BURST');
    reasons.push(`Lonjakan frekuensi transaksi cepat (${recent5m.length} transaksi dalam 5 menit).`);
  }

  const kycNorm = String(input.kycStatus || 'unknown').toLowerCase();
  const isKycVerified = kycNorm === 'verified' || kycNorm === 'approved';
  if (!isKycVerified && (normalizedIdr >= UNVERIFIED_KYC_HV_IDR || normalizedUsd >= UNVERIFIED_KYC_HV_USD)) {
    score += 40;
    ruleCodes.push('PPATK-UNVERIFIED-KYC-HV');
    reasons.push(`Akun belum terverifikasi KYC melakukan transaksi besar (Rp ${normalizedIdr.toLocaleString('id-ID')}).`);
  }

  if (input.eventType === 'SOFTPOS_INIT' || input.eventType === 'NFC_POS_CAPTURE') {
    const splitTaps30m = history.filter(
      (e) =>
        now - e.ts <= WINDOW_30M_MS &&
        (e.eventType === 'SOFTPOS_INIT' || e.eventType === 'NFC_POS_CAPTURE') &&
        e.amountIdr > 0 &&
        e.amountIdr < SOFTPOS_SINGLE_LIMIT_IDR
    );
    if (splitTaps30m.length >= 3) {
      score += 35;
      ruleCodes.push('PPATK-SOFTPOS-SPLIT-TAP');
      reasons.push(`Pola split-tap SoftPOS/NFC terdeteksi (${splitTaps30m.length} tap di bawah batas Rp 15 Jt dalam 30 menit).`);
    }
  }

  if (
    (input.category === 'Manual Adjustment' || input.category === 'Adjustment') &&
    normalizedIdr > 10_000_000
  ) {
    score += 45;
    ruleCodes.push('PPATK-MANUAL-ADJ-HV');
    reasons.push(`Penyesuaian saldo manual > Rp 10 Jt (Rp ${normalizedIdr.toLocaleString('id-ID')}).`);
  }

  const clampedScore = Math.min(100, Math.max(0, score));
  const riskLevel: AmlRiskLevel =
    clampedScore >= 80
      ? 'CRITICAL'
      : clampedScore >= 50
      ? 'HIGH'
      : clampedScore >= 25
      ? 'MEDIUM'
      : 'LOW';

  const cfg = getSentinelBridgeConfig();

  return {
    riskScore: clampedScore,
    riskLevel,
    ruleCodes,
    reasons,
    requiresCtr: ruleCodes.includes('PPATK-CTR-500M'),
    requiresEdd: riskLevel === 'HIGH' || riskLevel === 'CRITICAL',
    amountIdr: normalizedIdr,
    amountUsd: normalizedUsd,
    sentinelSyncStatus: cfg.configured ? 'PENDING' : 'SKIPPED',
    evaluatedAt: new Date(now).toISOString(),
  };
}

function mapEventToSentinelChannel(eventType: AmlEventType, gateway?: string): string {
  switch (eventType) {
    case 'TRANSFER':
      return 'BI_FAST';
    case 'CRYPTO_WITHDRAW':
      return 'CRYPTO_WITHDRAW';
    case 'CRYPTO_DEPOSIT':
      return 'CRYPTO_DEPOSIT';
    case 'SOFTPOS_INIT':
      return 'SOFTPOS';
    case 'EDC_CHARGE':
    case 'EDC_SETTLED':
      return gateway?.toUpperCase().includes('QRIS') ? 'QRIS' : 'EDC_TERMINAL';
    case 'EDC_VOID':
      return 'EDC_VOID';
    case 'CHECKOUT_SETTLEMENT':
      return 'CHECKOUT_SETTLEMENT';
    case 'NFC_POS_CAPTURE':
      return 'NFC_SOFTPOS';
    default:
      return 'ALIBANK_CORE';
  }
}

export function getSentinelBridgeConfig() {
  const customUrl = (process.env.SENTINEL_INGEST_URL || '').trim();
  const sameHostUrl = 'http://127.0.0.1:3100/api/sentinel/ingest';
  const publicFallbackUrl = (process.env.SENTINEL_FALLBACK_INGEST_URL || 'https://sentinel.tarroz.com/api/sentinel/ingest').trim();

  // Priority: explicit env URL -> same-host Node 2 Windows (:3100, <5ms) -> public HTTPS fallback
  const ingestUrls = Array.from(
    new Set([customUrl, sameHostUrl, publicFallbackUrl].filter((u) => Boolean(u)))
  );

  const ingestKey = (
    process.env.SENTINEL_INGEST_SECRET ||
    process.env.TARROZ_SSO_SECRET ||
    process.env.SENTINEL_API_KEY ||
    ''
  ).trim();
  const institutionId = (process.env.SENTINEL_INSTITUTION_ID || '').trim();
  const bankBic = (process.env.SENTINEL_BANK_BIC || '').trim();
  const timeoutMs = Number(process.env.SENTINEL_TIMEOUT_MS || 4000);

  return {
    ingestUrl: ingestUrls[0],
    ingestUrls,
    ingestKey,
    institutionId,
    bankBic,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs >= 1000 ? timeoutMs : 4000,
    configured: Boolean(ingestKey),
    tenantMode: institutionId ? `inst-${institutionId}` : bankBic ? `bic-${bankBic}` : 'default (Super Admin Dashboard)',
  };
}

export async function dispatchToSentinel(
  input: AmlEvaluationInput,
  evaluation: AmlEvaluationResult
): Promise<SentinelDispatchResult> {
  const cfg = getSentinelBridgeConfig();
  if (!cfg.ingestKey) {
    return {
      ok: false,
      status: 'SKIPPED',
      httpStatus: null,
      targetUrl: null,
      attemptedUrls: [],
      error: 'SENTINEL_INGEST_SECRET / TARROZ_SSO_SECRET belum dikonfigurasi di .env.local AliBank.',
    };
  }

  const effectiveAmountIdr = Math.max(0, Math.round(evaluation.amountIdr));
  if (effectiveAmountIdr <= 0) {
    return {
      ok: false,
      status: 'SKIPPED',
      httpStatus: null,
      targetUrl: null,
      attemptedUrls: [],
      error: 'Nominal valuasi IDR = 0 (token tanpa likuiditas DEX), tidak dikirim ke Sentinel.',
    };
  }

  const cleanAsset = String(input.asset || 'IDR').toUpperCase();
  const isCrypto = cleanAsset !== 'IDR' && cleanAsset !== 'USD';
  const cifBase = String(input.userId || input.userEmail || 'GUEST')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24)
    .toUpperCase();

  const payload = {
    protocol: 'CANONICAL_JSON',
    refNo: input.txId,
    customerCif: `CIF-ALI-${cifBase || 'USER'}`,
    customerName: input.customerName || input.userEmail || 'Nasabah AliBank',
    sourceAccount: input.sourceAccount || input.userId || input.userEmail || 'ALIBANK-ACCOUNT',
    destAccount: input.destAccount || input.counterparty || 'ALIBANK-SETTLEMENT',
    channel: mapEventToSentinelChannel(input.eventType, input.gateway),
    assetType: isCrypto ? 'CRYPTO' : 'FIAT',
    currency: cleanAsset === 'IDR' ? 'IDR' : 'USD',
    amountIdr: effectiveAmountIdr,
    amount: cleanAsset === 'IDR' ? effectiveAmountIdr : evaluation.amountUsd,
    country: 'Indonesia',
    deviceId: input.deviceId || 'ALIBANK-WEB',
    ipAddress: input.ipAddress || '127.0.0.1',
    geoLocation: input.geoLocation || 'Indonesia',
    txDirection: input.txDirection || (input.eventType === 'CRYPTO_DEPOSIT' ? 'CREDIT' : 'DEBIT'),
    fundingSource: input.fundingSource || `AliBank ${input.gateway || input.eventType}`,
    isDormantAccount: Boolean(input.isDormantAccount),
    deviceRooted: Boolean(input.deviceRooted),
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-sentinel-ingest-key': cfg.ingestKey,
  };
  if (cfg.institutionId) headers['x-institution-id'] = cfg.institutionId;
  if (cfg.bankBic) headers['x-bank-bic'] = cfg.bankBic;

  const attemptedUrls: string[] = [];
  let lastHttpStatus: number | null = null;
  let lastError = 'Unknown network error';
  let lastTargetUrl: string | null = null;

  for (const url of cfg.ingestUrls) {
    attemptedUrls.push(url);
    lastTargetUrl = url;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: ctrl.signal,
        cache: 'no-store',
      });
      lastHttpStatus = res.status;
      const data = await res.json().catch(() => null);

      if (res.ok && data?.ok) {
        return {
          ok: true,
          status: 'SENT',
          httpStatus: res.status,
          targetUrl: url,
          attemptedUrls,
          duplicate: Boolean(data?.result?.duplicate),
          sentinelTxId: data?.result?.id || null,
          sentinelAlertId: data?.result?.alertId || null,
          sentinelDecision: data?.result?.decision || null,
          sentinelRiskScore: typeof data?.result?.riskScore === 'number' ? data.result.riskScore : null,
          error: null,
        };
      }

      lastError = data?.error || `HTTP ${res.status}`;
      // Stop immediately on 4xx auth/validation errors (no point retrying another URL unless 404/408/429)
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        break;
      }
    } catch (err: any) {
      lastHttpStatus = null;
      lastError = err?.name === 'AbortError' ? `Timeout > ${cfg.timeoutMs}ms` : (err?.message || 'Network error');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    status: 'FAILED',
    httpStatus: lastHttpStatus,
    targetUrl: lastTargetUrl,
    attemptedUrls,
    error: lastError,
  };
}

export async function evaluateAndDispatchAmlEvent(
  input: AmlEvaluationInput,
  options?: { awaitSentinel?: boolean }
): Promise<AmlEvaluationResult> {
  const { amountIdr, amountUsd } = await normalizeAssetAmounts(
    input.asset,
    input.amount,
    input.amountIdr,
    input.amountUsd
  );

  const evaluation = evaluateLocalAmlRisk(input, amountIdr, amountUsd);

  if (options?.awaitSentinel) {
    const dispatchRes = await dispatchToSentinel(input, evaluation);
    return {
      ...evaluation,
      sentinelSyncStatus: dispatchRes.status,
      sentinelAlertId: dispatchRes.sentinelAlertId ?? null,
      sentinelDecision: dispatchRes.sentinelDecision ?? null,
      sentinelRiskScore: dispatchRes.sentinelRiskScore ?? null,
      sentinelHttpStatus: dispatchRes.httpStatus ?? null,
      sentinelError: dispatchRes.error ?? null,
      sentinelTargetUrl: dispatchRes.targetUrl ?? null,
      sentinelDuplicate: Boolean(dispatchRes.duplicate),
    };
  }

  if (evaluation.sentinelSyncStatus === 'PENDING') {
    void dispatchToSentinel(input, evaluation).then((res) => {
      if (!res.ok && res.status === 'FAILED') {
        console.warn(
          `[AML Sentinel Bridge] Gagal sync ${input.txId} (${res.targetUrl || 'no-url'}, HTTP ${res.httpStatus ?? 'ERR'}):`,
          res.error
        );
      }
    }).catch(() => {});
  }

  return evaluation;
}

export function buildAmlAuditFields(aml: AmlEvaluationResult) {
  return {
    amountIdr: aml.amountIdr,
    amountUsd: aml.amountUsd,
    amlRiskScore: aml.riskScore,
    amlRiskLevel: aml.riskLevel,
    amlRuleCodes: aml.ruleCodes,
    amlReasons: aml.reasons,
    amlRequiresCtr: aml.requiresCtr,
    amlRequiresEdd: aml.requiresEdd,
    sentinelSyncStatus: aml.sentinelSyncStatus,
    sentinelAlertId: aml.sentinelAlertId || null,
    sentinelDecision: aml.sentinelDecision || null,
    sentinelHttpStatus: aml.sentinelHttpStatus ?? null,
    sentinelError: aml.sentinelError ?? null,
    sentinelTargetUrl: aml.sentinelTargetUrl ?? null,
    amlEvaluatedAt: aml.evaluatedAt,
  };
}
