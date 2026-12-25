import { NextRequest, NextResponse } from 'next/server';
import { getAlxRealPoolTicker } from '@/lib/alx-pool-oracle';

export const dynamic = 'force-dynamic';

const depthCache = new Map<string, { ts: number; data: any }>();
const TTL_MS = 10_000;

function normalizeBook(rawBids: [string, string][], rawAsks: [string, string][], symbol: string, source: string) {
  const maxQty = Math.max(
    1e-9,
    ...rawBids.map((r) => parseFloat(r[1]) || 0),
    ...rawAsks.map((r) => parseFloat(r[1]) || 0)
  );
  const fmt = (rows: [string, string][]) =>
    rows.slice(0, 8).map(([p, q]) => {
      const qty = parseFloat(q) || 0;
      const priceNum = parseFloat(p) || 0;
      return {
        price: priceNum.toFixed(priceNum < 1 ? 4 : 2),
        amount: qty.toFixed(4),
        depth: Math.min(100, Math.max(8, (qty / maxQty) * 100)),
      };
    });
  return {
    ok: true,
    mode: 'ORDERBOOK',
    symbol,
    bids: fmt(rawBids),
    asks: fmt(rawAsks),
    source,
  };
}

async function fetchLiveOrderBook(symbol: string) {
  const base = symbol.replace(/USDT$|IDRT?$/i, '') || 'BTC';
  const okxInst = `${base}-USDT`;

  // 1. OKX Public Books API (tidak diblokir di Indonesia)
  try {
    const r = await fetch(`https://www.okx.com/api/v5/market/books?instId=${encodeURIComponent(okxInst)}&sz=8`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (r.ok) {
      const j = await r.json();
      const row = j?.data?.[0];
      if (Array.isArray(row?.bids) && row.bids.length > 0) {
        return normalizeBook(row.bids, row.asks || [], symbol, 'OKX_LIVE_DEPTH');
      }
    }
  } catch {}

  // 2. Bybit V5 Public Orderbook
  try {
    const r = await fetch(`https://api.bybit.com/v5/market/orderbook?category=spot&symbol=${encodeURIComponent(base + 'USDT')}&limit=8`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (r.ok) {
      const j = await r.json();
      const res = j?.result;
      if (Array.isArray(res?.b) && res.b.length > 0) {
        return normalizeBook(res.b, res.a || [], symbol, 'BYBIT_LIVE_DEPTH');
      }
    }
  } catch {}

  // 3. Binance Vision Public Mirror
  try {
    const r = await fetch(`https://data-api.binance.vision/api/v3/depth?symbol=${encodeURIComponent(base + 'USDT')}&limit=8`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j?.bids) && j.bids.length > 0) {
        return normalizeBook(j.bids, j.asks || [], symbol, 'BINANCE_VISION_DEPTH');
      }
    }
  } catch {}

  return { ok: true, mode: 'ORDERBOOK', symbol, bids: [], asks: [], source: 'UNAVAILABLE' };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = (searchParams.get('symbol') || 'ALXUSDT').toUpperCase();
  if (!/^[A-Za-z0-9]{2,20}$/.test(symbol)) {
    return NextResponse.json({ error: 'Invalid symbol' }, { status: 400 });
  }

  const hit = depthCache.get(symbol);
  if (hit && Date.now() - hit.ts < TTL_MS) {
    return NextResponse.json({ ...hit.data, cached: true });
  }

  if (symbol === 'ALX' || symbol === 'ALXUSDT') {
    const ticker = await getAlxRealPoolTicker();
    const payload = {
      ok: true,
      mode: 'AMM_POOL',
      symbol: 'ALXUSDT',
      spotPrice: Number(ticker.lastPrice),
      liquidityUsd: ticker.liquidityUsd,
      poolAddress: ticker.poolAddress,
      dexName: ticker.dexName,
      txns24h: ticker.txns24h,
      bids: [],
      asks: [],
      source: ticker.source,
    };
    depthCache.set(symbol, { ts: Date.now(), data: payload });
    return NextResponse.json(payload);
  }

  const payload = await fetchLiveOrderBook(symbol);
  if (payload.bids.length > 0) {
    depthCache.set(symbol, { ts: Date.now(), data: payload });
  }
  return NextResponse.json(payload);
}
