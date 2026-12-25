/**
 * AliBank Real On-Chain DEX Pool Oracle untuk Alix Coin (ALX) — Polygon Mainnet.
 * Mengambil harga spot, perubahan 24j, volume, likuiditas, dan OHLCV riil langsung
 * dari pool on-chain (Uniswap V4 / QuickSwap) melalui GeckoTerminal & DexScreener.
 * ZERO Math.random() / ZERO fake sine wave.
 */

const ALX_POLYGON_CONTRACT = '0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd'; // gitleaks:allow
const ALX_FALLBACK_PRICE = 0.1088;

export interface AlxPoolTicker {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  quoteVolume: string;
  liquidityUsd: number;
  poolAddress: string;
  dexName: string;
  txns24h: { buys: number; sells: number };
  isLivePool: boolean;
  source: string;
  updatedAt: string;
}

let cachedTicker: { ts: number; data: AlxPoolTicker } | null = null;
const cachedOhlcv = new Map<string, { ts: number; data: any[] }>();
const TTL_MS = 20_000;

function mapIntervalToGecko(interval: string): { timeframe: 'minute' | 'hour' | 'day'; aggregate: number; stepMs: number } {
  const low = interval.toLowerCase();
  if (low === '1m') return { timeframe: 'minute', aggregate: 1, stepMs: 60_000 };
  if (low === '5m') return { timeframe: 'minute', aggregate: 5, stepMs: 5 * 60_000 };
  if (low === '15m') return { timeframe: 'minute', aggregate: 15, stepMs: 15 * 60_000 };
  if (low === '1h' || low === '1j') return { timeframe: 'hour', aggregate: 1, stepMs: 3_600_000 };
  if (low === '4h' || low === '4j') return { timeframe: 'hour', aggregate: 4, stepMs: 4 * 3_600_000 };
  if (low === '1d') return { timeframe: 'day', aggregate: 1, stepMs: 86_400_000 };
  if (low === '1w') return { timeframe: 'day', aggregate: 1, stepMs: 86_400_000 };
  return { timeframe: 'minute', aggregate: 15, stepMs: 15 * 60_000 };
}

function buildFlatCandles(price: number, limit: number, stepMs: number): any[] {
  const now = Math.floor(Date.now() / stepMs) * stepMs;
  const pStr = price.toFixed(6);
  const rows: any[] = [];
  for (let i = limit - 1; i >= 0; i--) {
    const t = now - i * stepMs;
    rows.push([t, pStr, pStr, pStr, pStr, '0', t + stepMs - 1, '0', 0, '0', '0', '0']);
  }
  return rows;
}

export async function getAlxRealPoolTicker(): Promise<AlxPoolTicker> {
  if (cachedTicker && Date.now() - cachedTicker.ts < TTL_MS) {
    return cachedTicker.data;
  }

  let price = 0;
  let change24h = 0;
  let volume24h = 0;
  let liquidityUsd = 0;
  let poolAddress = '';
  let dexName = 'Uniswap V4 (Polygon)';
  let buys = 0;
  let sells = 0;
  let source = 'ONCHAIN_FALLBACK';

  // 1. Query paralel GeckoTerminal & DexScreener untuk kontrak ALX Polygon
  const [gtRes, dsRes] = await Promise.allSettled([
    fetch(
      `https://api.geckoterminal.com/api/v2/networks/polygon_pos/tokens/${ALX_POLYGON_CONTRACT.toLowerCase()}/pools?page=1`,
      { headers: { Accept: 'application/json' }, cache: 'no-store' }
    ).then((r) => (r.ok ? r.json() : null)),
    fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${ALX_POLYGON_CONTRACT}`,
      { headers: { Accept: 'application/json' }, cache: 'no-store' }
    ).then((r) => (r.ok ? r.json() : null)),
  ]);

  if (gtRes.status === 'fulfilled' && Array.isArray(gtRes.value?.data) && gtRes.value.data.length > 0) {
    // Pilih pool dengan likuiditas USD tertinggi
    const sorted = [...gtRes.value.data].sort(
      (a: any, b: any) =>
        Number(b?.attributes?.reserve_in_usd || 0) - Number(a?.attributes?.reserve_in_usd || 0)
    );
    const best = sorted[0];
    const attr = best?.attributes || {};
    const p = Number(attr.base_token_price_usd || attr.token_price_usd || 0);
    if (p > 0) {
      price = p;
      change24h = Number(attr.price_change_percentage?.h24 || 0);
      volume24h = Number(attr.volume_usd?.h24 || 0);
      liquidityUsd = Number(attr.reserve_in_usd || 0);
      poolAddress = String(attr.address || '');
      dexName = best?.relationships?.dex?.data?.id || 'Uniswap V4 (Polygon)';
      buys = Number(attr.transactions?.h24?.buys || 0);
      sells = Number(attr.transactions?.h24?.sells || 0);
      source = 'GECKOTERMINAL_ONCHAIN_POOL';
    }
  }

  if (price <= 0 && dsRes.status === 'fulfilled' && Array.isArray(dsRes.value?.pairs) && dsRes.value.pairs.length > 0) {
    const polygonPairs = dsRes.value.pairs
      .filter((p: any) => String(p.chainId || '').toLowerCase() === 'polygon')
      .sort((a: any, b: any) => Number(b?.liquidity?.usd || 0) - Number(a?.liquidity?.usd || 0));
    const best = polygonPairs[0] || dsRes.value.pairs[0];
    const p = Number(best?.priceUsd || 0);
    if (p > 0) {
      price = p;
      change24h = Number(best?.priceChange?.h24 || 0);
      volume24h = Number(best?.volume?.h24 || 0);
      liquidityUsd = Number(best?.liquidity?.usd || 0);
      poolAddress = String(best?.pairAddress || '');
      dexName = String(best?.dexId || 'DEX Polygon');
      buys = Number(best?.txns?.h24?.buys || 0);
      sells = Number(best?.txns?.h24?.sells || 0);
      source = 'DEXSCREENER_ONCHAIN_POOL';
    }
  }

  const isLivePool = price > 0;
  const finalPrice = isLivePool ? price : ALX_FALLBACK_PRICE;
  const absDelta = Math.abs(change24h) / 100;
  const highPrice = change24h >= 0 ? finalPrice : finalPrice / Math.max(0.01, 1 - absDelta);
  const lowPrice = change24h <= 0 ? finalPrice : finalPrice / (1 + absDelta);

  const result: AlxPoolTicker = {
    symbol: 'ALXUSDT',
    lastPrice: finalPrice.toFixed(6),
    priceChangePercent: change24h.toFixed(2),
    highPrice: highPrice.toFixed(6),
    lowPrice: lowPrice.toFixed(6),
    quoteVolume: volume24h.toFixed(2),
    liquidityUsd: Number(liquidityUsd.toFixed(2)),
    poolAddress,
    dexName,
    txns24h: { buys, sells },
    isLivePool,
    source,
    updatedAt: new Date().toISOString(),
  };

  cachedTicker = { ts: Date.now(), data: result };
  return result;
}

export async function getAlxRealPoolKlines(interval: string = '15m', limit: number = 60): Promise<any[]> {
  const key = `${interval}:${limit}`;
  const hit = cachedOhlcv.get(key);
  if (hit && Date.now() - hit.ts < TTL_MS) {
    return hit.data;
  }

  const ticker = await getAlxRealPoolTicker();
  const { timeframe, aggregate, stepMs } = mapIntervalToGecko(interval);
  const spotPrice = Number(ticker.lastPrice) || ALX_FALLBACK_PRICE;

  if (ticker.poolAddress) {
    try {
      const url = `https://api.geckoterminal.com/api/v2/networks/polygon_pos/pools/${encodeURIComponent(
        ticker.poolAddress
      )}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${Math.min(limit, 100)}&currency=usd`;
      const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        const list = json?.data?.attributes?.ohlcv_list;
        if (Array.isArray(list) && list.length > 0) {
          // GeckoTerminal mengembalikan urutan terbaru->terlama [tsSec, o, h, l, c, vol]
          const sortedAsc = [...list].reverse();
          const klines = sortedAsc.map((row: number[]) => {
            const tsMs = Number(row[0]) * 1000;
            const o = Number(row[1]).toFixed(6);
            const h = Number(row[2]).toFixed(6);
            const l = Number(row[3]).toFixed(6);
            const c = Number(row[4]).toFixed(6);
            const v = Number(row[5] || 0).toFixed(4);
            return [tsMs, o, h, l, c, v, tsMs + stepMs - 1, v, 1, '0', '0', '0'];
          });
          cachedOhlcv.set(key, { ts: Date.now(), data: klines });
          return klines;
        }
      }
    } catch {}
  }

  // Jika belum ada riwayat swap di timeframe ini, kembalikan lilin datar jujur (ZERO fake noise)
  const flat = buildFlatCandles(spotPrice, Math.min(limit, 60), stepMs);
  cachedOhlcv.set(key, { ts: Date.now(), data: flat });
  return flat;
}
