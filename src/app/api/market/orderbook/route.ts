import { NextRequest, NextResponse } from 'next/server';
import { getAlxRealPoolTicker } from '@/lib/alx-pool-oracle';

export const dynamic = 'force-dynamic';

const depthCache = new Map<string, { ts: number; data: any }>();
const TTL_MS = 10_000;

/**
 * GET /api/market/orderbook?symbol=BTCUSDT|ALXUSDT
 * Mengembalikan Order Book riil dari Binance Depth API untuk aset bursa global,
 * atau ringkasan likuiditas AMM Pool riil untuk ALX (Polygon) — ZERO Math.random().
 */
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

  try {
    const querySym = symbol === 'USDTIDR' ? 'USDTIDRT' : symbol;
    const res = await fetch(
      `https://api.binance.com/api/v3/depth?symbol=${encodeURIComponent(querySym)}&limit=8`,
      { headers: { Accept: 'application/json' }, cache: 'no-store' }
    );
    if (!res.ok) throw new Error('Depth API unavailable');
    const json = await res.json();
    const rawBids: [string, string][] = Array.isArray(json?.bids) ? json.bids : [];
    const rawAsks: [string, string][] = Array.isArray(json?.asks) ? json.asks : [];
    const maxQty = Math.max(
      1e-9,
      ...rawBids.map((r) => parseFloat(r[1]) || 0),
      ...rawAsks.map((r) => parseFloat(r[1]) || 0)
    );

    const payload = {
      ok: true,
      mode: 'ORDERBOOK',
      symbol: querySym,
      bids: rawBids.map(([p, q]) => {
        const qty = parseFloat(q) || 0;
        const priceNum = parseFloat(p) || 0;
        return {
          price: priceNum.toFixed(priceNum < 1 ? 4 : 2),
          amount: qty.toFixed(4),
          depth: Math.min(100, Math.max(8, (qty / maxQty) * 100)),
        };
      }),
      asks: rawAsks.map(([p, q]) => {
        const qty = parseFloat(q) || 0;
        const priceNum = parseFloat(p) || 0;
        return {
          price: priceNum.toFixed(priceNum < 1 ? 4 : 2),
          amount: qty.toFixed(4),
          depth: Math.min(100, Math.max(8, (qty / maxQty) * 100)),
        };
      }),
      source: 'BINANCE_LIVE_DEPTH',
    };
    depthCache.set(symbol, { ts: Date.now(), data: payload });
    return NextResponse.json(payload);
  } catch {
    return NextResponse.json({
      ok: true,
      mode: 'ORDERBOOK',
      symbol,
      bids: [],
      asks: [],
      source: 'UNAVAILABLE',
    });
  }
}
