/**
 * AliBank On-Chain ALX DEX Pool Oracle (Polygon PoS Mainnet)
 * Contract: 0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd
 *
 * 100% Transparent Fail-Closed Rule:
 * - Queries real live Polygon DEX pools (DexScreener -> GeckoTerminal).
 * - If real pool liquidity (TVL) < $100 USD (e.g., ~Rp 122 / $0.007) or no active pool exists,
 *   effectivePriceUsd MUST be 0 (liquidityStatus: 'NO_LIQUIDITY') — matching MetaMask & Uniswap.
 * - Automatically switches to real live DEX spot price once TVL >= $100 USD.
 */

export const ALX_POLYGON_CONTRACT = '0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd'; // gitleaks:allow
export const ALX_MIN_LIQUIDITY_USD = 100;

export type AlxLiquidityStatus = 'ACTIVE' | 'NO_LIQUIDITY' | 'UNAVAILABLE';

export interface AlxPoolOracleSnapshot {
  contractAddress: string;
  chain: 'polygon';
  liquidityStatus: AlxLiquidityStatus;
  /** Effective valuation price in USD. Strictly 0 unless liquidityStatus === 'ACTIVE'. */
  effectivePriceUsd: number;
  /** Backwards-compatible alias for effectivePriceUsd */
  priceUsd: number;
  /** Backwards-compatible string price ('0' when NO_LIQUIDITY) */
  lastPrice: string;
  /** Raw pool spot price from DEX (audit metadata only; null if unavailable). */
  rawPoolPriceUsd: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  change24hPercent: number;
  poolAddress: string | null;
  dexId: string | null;
  dexName: string | null;
  txns24h: number;
  source: 'dexscreener' | 'geckoterminal' | 'none';
  updatedAt: string;
}

const CACHE_TTL_MS = 30_000;
const globalForAlx = globalThis as unknown as {
  __alibankAlxOracleCache?: { ts: number; data: AlxPoolOracleSnapshot };
};

async function fetchJsonWithTimeout(url: string, timeoutMs = 3500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AliBank-OnChain-Oracle/6.0',
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function buildSnapshot(params: {
  rawPoolPriceUsd: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  change24hPercent: number;
  poolAddress: string | null;
  dexId: string | null;
  source: 'dexscreener' | 'geckoterminal' | 'none';
  unavailable?: boolean;
}): AlxPoolOracleSnapshot {
  const liq = Number.isFinite(params.liquidityUsd) && params.liquidityUsd > 0 ? params.liquidityUsd : 0;
  const rawPrice =
    params.rawPoolPriceUsd !== null && Number.isFinite(params.rawPoolPriceUsd) && params.rawPoolPriceUsd > 0
      ? params.rawPoolPriceUsd
      : null;

  let liquidityStatus: AlxLiquidityStatus = 'NO_LIQUIDITY';
  let effectivePriceUsd = 0;

  if (params.unavailable) {
    liquidityStatus = 'UNAVAILABLE';
    effectivePriceUsd = 0;
  } else if (liq >= ALX_MIN_LIQUIDITY_USD && rawPrice !== null) {
    liquidityStatus = 'ACTIVE';
    effectivePriceUsd = rawPrice;
  } else {
    liquidityStatus = 'NO_LIQUIDITY';
    effectivePriceUsd = 0;
  }

  return {
    contractAddress: ALX_POLYGON_CONTRACT,
    chain: 'polygon',
    liquidityStatus,
    effectivePriceUsd,
    priceUsd: effectivePriceUsd,
    lastPrice: effectivePriceUsd > 0 ? effectivePriceUsd.toFixed(6) : '0',
    rawPoolPriceUsd: rawPrice,
    liquidityUsd: liq,
    volume24hUsd: Number.isFinite(params.volume24hUsd) && params.volume24hUsd > 0 ? params.volume24hUsd : 0,
    change24hPercent: liquidityStatus === 'ACTIVE' && Number.isFinite(params.change24hPercent) ? params.change24hPercent : 0,
    poolAddress: params.poolAddress,
    dexId: params.dexId,
    dexName: params.dexId,
    txns24h: 0,
    source: params.source,
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchAlxPoolOracle(): Promise<AlxPoolOracleSnapshot> {
  const now = Date.now();
  const cached = globalForAlx.__alibankAlxOracleCache;
  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  // 1. Primary: DexScreener Polygon PoS
  const ds = await fetchJsonWithTimeout(
    `https://api.dexscreener.com/latest/dex/tokens/${ALX_POLYGON_CONTRACT}`,
    3500
  );
  if (ds && Array.isArray(ds.pairs)) {
    const polygonPairs = ds.pairs.filter(
      (p: any) => String(p?.chainId || '').toLowerCase() === 'polygon'
    );
    if (polygonPairs.length > 0) {
      polygonPairs.sort(
        (a: any, b: any) => (Number(b?.liquidity?.usd) || 0) - (Number(a?.liquidity?.usd) || 0)
      );
      const best = polygonPairs[0];
      const snapshot = buildSnapshot({
        rawPoolPriceUsd: Number(best?.priceUsd) || null,
        liquidityUsd: Number(best?.liquidity?.usd) || 0,
        volume24hUsd: Number(best?.volume?.h24) || 0,
        change24hPercent: Number(best?.priceChange?.h24) || 0,
        poolAddress: best?.pairAddress || null,
        dexId: best?.dexId || null,
        source: 'dexscreener',
      });
      globalForAlx.__alibankAlxOracleCache = { ts: now, data: snapshot };
      return snapshot;
    }
    // DexScreener responded cleanly with 0 polygon pairs -> NO_LIQUIDITY
    const emptySnapshot = buildSnapshot({
      rawPoolPriceUsd: null,
      liquidityUsd: 0,
      volume24hUsd: 0,
      change24hPercent: 0,
      poolAddress: null,
      dexId: null,
      source: 'dexscreener',
    });
    globalForAlx.__alibankAlxOracleCache = { ts: now, data: emptySnapshot };
    return emptySnapshot;
  }

  // 2. Fallback: GeckoTerminal Polygon PoS
  const gt = await fetchJsonWithTimeout(
    `https://api.geckoterminal.com/api/v2/networks/polygon_pos/tokens/${ALX_POLYGON_CONTRACT.toLowerCase()}/pools`,
    3500
  );
  if (gt && Array.isArray(gt.data)) {
    if (gt.data.length > 0) {
      const sorted = [...gt.data].sort(
        (a: any, b: any) =>
          (Number(b?.attributes?.reserve_in_usd) || 0) -
          (Number(a?.attributes?.reserve_in_usd) || 0)
      );
      const best = sorted[0];
      const attr = best?.attributes || {};
      const snapshot = buildSnapshot({
        rawPoolPriceUsd: Number(attr.base_token_price_usd) || null,
        liquidityUsd: Number(attr.reserve_in_usd) || 0,
        volume24hUsd: Number(attr.volume_usd?.h24) || 0,
        change24hPercent: Number(attr.price_change_percentage?.h24) || 0,
        poolAddress: attr.address || null,
        dexId: best?.relationships?.dex?.data?.id || null,
        source: 'geckoterminal',
      });
      globalForAlx.__alibankAlxOracleCache = { ts: now, data: snapshot };
      return snapshot;
    }
    const emptySnapshot = buildSnapshot({
      rawPoolPriceUsd: null,
      liquidityUsd: 0,
      volume24hUsd: 0,
      change24hPercent: 0,
      poolAddress: null,
      dexId: null,
      source: 'geckoterminal',
    });
    globalForAlx.__alibankAlxOracleCache = { ts: now, data: emptySnapshot };
    return emptySnapshot;
  }

  if (cached) return cached.data;

  return buildSnapshot({
    rawPoolPriceUsd: null,
    liquidityUsd: 0,
    volume24hUsd: 0,
    change24hPercent: 0,
    poolAddress: null,
    dexId: null,
    source: 'none',
    unavailable: true,
  });
}

/** Backwards-compatible alias used by claim-rewards & market routes */
export async function getAlxRealPoolTicker(): Promise<AlxPoolOracleSnapshot> {
  return fetchAlxPoolOracle();
}

/** Backwards-compatible real on-chain OHLCV helper (returns [] when TVL < $100) */
export async function getAlxRealPoolKlines(interval = '15m', limit = 60): Promise<any[]> {
  const snap = await fetchAlxPoolOracle();
  if (snap.liquidityStatus !== 'ACTIVE' || !snap.poolAddress) {
    return [];
  }
  const tf = interval === '1d' || interval === '1w' ? 'day' : interval === '1h' || interval === '4h' ? 'hour' : 'minute';
  const agg = interval === '15m' ? 15 : interval === '5m' ? 5 : interval === '4h' ? 4 : 1;
  const gt = await fetchJsonWithTimeout(
    `https://api.geckoterminal.com/api/v2/networks/polygon_pos/pools/${snap.poolAddress}/ohlcv/${tf}?aggregate=${agg}&limit=${Math.min(limit, 100)}`,
    3500
  );
  const rows = gt?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows) || rows.length === 0) return [];
  return rows
    .slice()
    .reverse()
    .map((r: any[]) => [Number(r[0]) * 1000, String(r[1]), String(r[2]), String(r[3]), String(r[4]), String(r[5] || 0)]);
}
