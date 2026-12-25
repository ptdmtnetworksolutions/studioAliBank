import { NextRequest, NextResponse } from 'next/server';
import { fetchAlxPoolOracle } from '@/lib/alx-pool-oracle';

export const dynamic = 'force-dynamic';

interface NormalizedTicker {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  volume: string;
  quoteVolume: string;
  source: string;
  liquidityStatus?: 'ACTIVE' | 'NO_LIQUIDITY' | 'UNAVAILABLE';
  liquidityUsd?: number;
  rawPoolPriceUsd?: number | null;
  poolAddress?: string | null;
  dexId?: string | null;
}

interface TickerCache {
  ts: number;
  bySymbol: Map<string, NormalizedTicker>;
  source: string;
}

const CACHE_TTL_MS = 15_000;
const CORE_BASES = [
  'BTC', 'ETH', 'SOL', 'BNB', 'POL', 'XRP', 'ADA', 'DOGE',
  'TRX', 'LINK', 'AVAX', 'DOT', 'TON', 'LTC', 'UNI', 'NEAR', 'ARB', 'OP', 'SUI', 'USDC',
];

const globalForTicker = globalThis as unknown as {
  __alibankTickerCache?: TickerCache;
  __alibankUsdIdrCache?: { ts: number; rate: number };
};

async function fetchWithTimeout(url: string, timeoutMs = 3500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AliBank-Institutional-Market/6.0',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function getUsdIdrRate(): Promise<number> {
  const now = Date.now();
  const cached = globalForTicker.__alibankUsdIdrCache;
  if (cached && now - cached.ts < 300_000) return cached.rate;
  try {
    const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD', 2500);
    if (res.ok) {
      const json = await res.json();
      const rate = Number(json?.rates?.IDR);
      if (Number.isFinite(rate) && rate > 10000) {
        globalForTicker.__alibankUsdIdrCache = { ts: now, rate };
        return rate;
      }
    }
  } catch {
    // fallback below
  }
  return cached?.rate || 16800;
}

async function fetchFromOkx(): Promise<Map<string, NormalizedTicker> | null> {
  try {
    const res = await fetchWithTimeout('https://www.okx.com/api/v5/market/tickers?instType=SPOT', 3500);
    if (!res.ok) return null;
    const json = await res.json();
    const rows = Array.isArray(json?.data) ? json.data : [];
    if (rows.length === 0) return null;

    const map = new Map<string, NormalizedTicker>();
    for (const r of rows) {
      const instId = String(r.instId || '');
      if (!instId.endsWith('-USDT')) continue;
      const base = instId.slice(0, -5).toUpperCase();
      const sym = `${base}USDT`;
      const last = parseFloat(r.last);
      const open24h = parseFloat(r.open24h);
      if (!Number.isFinite(last) || last <= 0) continue;
      const pct = Number.isFinite(open24h) && open24h > 0 ? ((last - open24h) / open24h) * 100 : 0;
      map.set(sym, {
        symbol: sym,
        lastPrice: String(last),
        priceChangePercent: pct.toFixed(2),
        highPrice: String(parseFloat(r.high24h) || last),
        lowPrice: String(parseFloat(r.low24h) || last),
        volume: String(parseFloat(r.vol24h) || 0),
        quoteVolume: String(parseFloat(r.volCcy24h) || 0),
        source: 'okx',
      });
    }
    return map.size > 5 ? map : null;
  } catch {
    return null;
  }
}

async function fetchFromBybit(): Promise<Map<string, NormalizedTicker> | null> {
  try {
    const res = await fetchWithTimeout('https://api.bybit.com/v5/market/tickers?category=spot', 3500);
    if (!res.ok) return null;
    const json = await res.json();
    const rows = Array.isArray(json?.result?.list) ? json.result.list : [];
    if (rows.length === 0) return null;

    const map = new Map<string, NormalizedTicker>();
    for (const r of rows) {
      const sym = String(r.symbol || '').toUpperCase();
      if (!sym.endsWith('USDT')) continue;
      const last = parseFloat(r.lastPrice);
      if (!Number.isFinite(last) || last <= 0) continue;
      const pct = (parseFloat(r.price24hPcnt) || 0) * 100;
      map.set(sym, {
        symbol: sym,
        lastPrice: String(last),
        priceChangePercent: pct.toFixed(2),
        highPrice: String(parseFloat(r.highPrice24h) || last),
        lowPrice: String(parseFloat(r.lowPrice24h) || last),
        volume: String(parseFloat(r.volume24h) || 0),
        quoteVolume: String(parseFloat(r.turnover24h) || 0),
        source: 'bybit',
      });
    }
    return map.size > 5 ? map : null;
  } catch {
    return null;
  }
}

async function fetchFromBinanceVision(): Promise<Map<string, NormalizedTicker> | null> {
  try {
    const res = await fetchWithTimeout('https://data-api.binance.vision/api/v3/ticker/24hr', 3500);
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const map = new Map<string, NormalizedTicker>();
    for (const r of rows) {
      const sym = String(r.symbol || '').toUpperCase();
      if (!sym.endsWith('USDT')) continue;
      const last = parseFloat(r.lastPrice);
      if (!Number.isFinite(last) || last <= 0) continue;
      map.set(sym, {
        symbol: sym,
        lastPrice: String(last),
        priceChangePercent: Number(r.priceChangePercent || 0).toFixed(2),
        highPrice: String(parseFloat(r.highPrice) || last),
        lowPrice: String(parseFloat(r.lowPrice) || last),
        volume: String(parseFloat(r.volume) || 0),
        quoteVolume: String(parseFloat(r.quoteVolume) || 0),
        source: 'binance-vision',
      });
    }
    return map.size > 5 ? map : null;
  } catch {
    return null;
  }
}

async function getAlxTicker(): Promise<NormalizedTicker> {
  const snap = await fetchAlxPoolOracle();
  const isActive = snap.liquidityStatus === 'ACTIVE' && Number.isFinite(snap.effectivePriceUsd) && snap.effectivePriceUsd > 0;
  const price = isActive ? snap.effectivePriceUsd : 0;
  const quoteVol = Number.isFinite(snap.volume24hUsd) && snap.volume24hUsd > 0 ? snap.volume24hUsd : 0;
  const baseVol = isActive && quoteVol > 0 ? (quoteVol / price).toFixed(2) : '0';

  return {
    symbol: 'ALXUSDT',
    lastPrice: isActive ? price.toFixed(6) : '0',
    priceChangePercent: isActive ? snap.change24hPercent.toFixed(2) : '0',
    highPrice: isActive ? price.toFixed(6) : '0',
    lowPrice: isActive ? price.toFixed(6) : '0',
    volume: baseVol,
    quoteVolume: quoteVol.toFixed(2),
    source: `polygon-dex:${snap.source}`,
    liquidityStatus: snap.liquidityStatus,
    liquidityUsd: snap.liquidityUsd,
    rawPoolPriceUsd: snap.rawPoolPriceUsd,
    poolAddress: snap.poolAddress,
    dexId: snap.dexId,
  };
}

async function getTickerMap(): Promise<TickerCache> {
  const now = Date.now();
  const cached = globalForTicker.__alibankTickerCache;
  if (cached && now - cached.ts < CACHE_TTL_MS && cached.bySymbol.size > 0) {
    return cached;
  }

  let map = await fetchFromOkx();
  let source = 'okx';
  if (!map) {
    map = await fetchFromBybit();
    source = 'bybit';
  }
  if (!map) {
    map = await fetchFromBinanceVision();
    source = 'binance-vision';
  }

  if (map) {
    if (map.has('POLUSDT') && !map.has('MATICUSDT')) {
      const pol = map.get('POLUSDT')!;
      map.set('MATICUSDT', { ...pol, symbol: 'MATICUSDT' });
    } else if (map.has('MATICUSDT') && !map.has('POLUSDT')) {
      const matic = map.get('MATICUSDT')!;
      map.set('POLUSDT', { ...matic, symbol: 'POLUSDT' });
    }

    const usdIdr = await getUsdIdrRate();
    const usdtIdr: NormalizedTicker = {
      symbol: 'USDTIDR',
      lastPrice: usdIdr.toFixed(2),
      priceChangePercent: '0.00',
      highPrice: usdIdr.toFixed(2),
      lowPrice: usdIdr.toFixed(2),
      volume: '0',
      quoteVolume: '0',
      source: 'fx-live',
    };
    map.set('USDTIDR', usdtIdr);
    map.set('USDTIDRT', { ...usdtIdr, symbol: 'USDTIDRT' });
    map.set('USDTUSDT', {
      symbol: 'USDTUSDT',
      lastPrice: '1.0000',
      priceChangePercent: '0.00',
      highPrice: '1.0000',
      lowPrice: '1.0000',
      volume: '0',
      quoteVolume: '0',
      source: 'peg',
    });

    const alx = await getAlxTicker();
    map.set('ALXUSDT', alx);
    map.set('ALIXUSDT', { ...alx, symbol: 'ALIXUSDT' });

    const fresh: TickerCache = { ts: now, bySymbol: map, source };
    globalForTicker.__alibankTickerCache = fresh;
    return fresh;
  }

  if (cached && cached.bySymbol.size > 0) {
    return cached;
  }

  const emptyMap = new Map<string, NormalizedTicker>();
  const alx = await getAlxTicker();
  emptyMap.set('ALXUSDT', alx);
  emptyMap.set('ALIXUSDT', { ...alx, symbol: 'ALIXUSDT' });
  return { ts: now, bySymbol: emptyMap, source: 'unavailable' };
}

function normalizeQuerySymbol(raw: string): string {
  const s = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s === 'ALX' || s === 'ALIX' || s === 'ALIXUSDT') return 'ALXUSDT';
  if (s === 'USDT') return 'USDTIDR';
  if (s === 'MATIC' || s === 'MATICUSDT' || s === 'POL') return 'POLUSDT';
  if (!s.endsWith('USDT') && !s.endsWith('IDR') && !s.endsWith('IDRT')) return `${s}USDT`;
  return s;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawSymbol = searchParams.get('symbol');
    const cache = await getTickerMap();

    if (rawSymbol) {
      const sym = normalizeQuerySymbol(rawSymbol);
      const found = cache.bySymbol.get(sym);
      if (!found) {
        return NextResponse.json(
          { error: `Ticker ${sym} sedang tidak tersedia`, symbol: sym },
          { status: 503, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      return NextResponse.json(found, {
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      });
    }

    const list: NormalizedTicker[] = [];
    for (const base of CORE_BASES) {
      const item = cache.bySymbol.get(`${base}USDT`);
      if (item) list.push(item);
    }
    const alx = cache.bySymbol.get('ALXUSDT');
    if (alx) list.push(alx);
    const usdtIdr = cache.bySymbol.get('USDTIDR');
    if (usdtIdr) list.push(usdtIdr);

    return NextResponse.json(list, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memuat data ticker pasar.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
