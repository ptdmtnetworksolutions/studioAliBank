import { NextRequest, NextResponse } from 'next/server';
import { getAlxRealPoolKlines } from '@/lib/alx-pool-oracle';

export const dynamic = 'force-dynamic';

const FALLBACKS: Record<string, { price: number; change: number }> = {
  "ALX": { price: 0.1088, change: 1.14 },
  "POL": { price: 0.0906, change: -8.58 },
  "BTC": { price: 73500, change: -0.45 },
  "ETH": { price: 2000, change: 3.73 },
  "BNB": { price: 575.2, change: -1.2 },
  "SOL": { price: 145.5, change: 2.5 },
  "XRP": { price: 0.52, change: 0.85 },
  "ADA": { price: 0.45, change: -1.1 },
  "DOGE": { price: 0.14, change: 4.2 },
  "TRX": { price: 0.12, change: 0.3 },
  "DOT": { price: 6.5, change: -2.4 },
  "LINK": { price: 15.2, change: 1.8 },
  "MATIC": { price: 0.68, change: -0.95 },
  "LTC": { price: 82.4, change: 1.15 },
  "SHIB": { price: 0.000022, change: 5.4 },
  "AVAX": { price: 34.8, change: -1.5 },
  "UNI": { price: 7.2, change: 0.9 },
  "ATOM": { price: 8.4, change: -2.1 },
  "XLM": { price: 0.11, change: 0.25 },
  "XMR": { price: 172.5, change: 0.6 },
  "NEAR": { price: 5.8, change: 3.1 },
  "ARB": { price: 0.95, change: -1.8 },
  "USDT": { price: 1.0, change: 0.0 },
};

function getCoinNameAndQuote(binanceSymbol: string) {
  const upper = binanceSymbol.toUpperCase();
  if (upper === 'USDTIDRT' || upper === 'USDTIDR' || upper === 'USDT') {
    return { fsym: 'USDT', tsym: 'IDR' };
  }
  if (upper.endsWith('USDT')) {
    return { fsym: upper.replace('USDT', ''), tsym: 'USD' };
  }
  if (upper.endsWith('IDR')) {
    return { fsym: upper.replace('IDR', ''), tsym: 'IDR' };
  }
  return { fsym: upper, tsym: 'USD' };
}

function getIntervalMapping(interval: string) {
  let endpoint = "histominute";
  let aggregate = 1;
  
  if (interval === "1m") {
    endpoint = "histominute";
    aggregate = 1;
  } else if (interval === "5m") {
    endpoint = "histominute";
    aggregate = 5;
  } else if (interval === "15m") {
    endpoint = "histominute";
    aggregate = 15;
  } else if (interval === "1j" || interval === "1h") {
    endpoint = "histohour";
    aggregate = 1;
  } else if (interval === "4j" || interval === "4h") {
    endpoint = "histohour";
    aggregate = 4;
  } else if (interval === "1d" || interval === "1H" || interval === "1D") {
    endpoint = "histoday";
    aggregate = 1;
  }
  return { endpoint, aggregate };
}

function getTimeStepMs(interval: string): number {
  switch (interval) {
    case "1m": return 60 * 1000;
    case "5m": return 5 * 60 * 1000;
    case "15m": return 15 * 60 * 1000;
    case "1h":
    case "1j": return 60 * 60 * 1000;
    case "4h":
    case "4j": return 4 * 60 * 60 * 1000;
    case "1d":
    case "1D":
    case "1H": return 24 * 60 * 60 * 1000;
    case "1w":
    case "1W": return 7 * 24 * 60 * 60 * 1000;
    default: return 15 * 60 * 1000;
  }
}

function generateSimulatedKlines(basePrice: number, limit: number = 60, interval: string = "15m") {
  const timeStep = getTimeStepMs(interval);
  const now = Date.now();
  
  // Realistis DEX stochastic random walk dengan mean reversion ke basePrice
  const path: { open: number; high: number; low: number; close: number; volume: number; time: number }[] = [];
  let currentClose = basePrice;
  
  // Skala volatilitas candle disesuaikan dengan timeframe
  const volScale = interval === "1m" ? 0.0025 : interval === "5m" ? 0.004 : interval === "15m" ? 0.007 : 0.012;

  for (let i = 0; i < limit; i++) {
    const time = now - i * timeStep;
    
    // Perubahan harga natural (kombinasi momentum dan fluktuasi acak yang halus)
    const cycle = Math.sin((limit - i) / 5) * 0.003;
    const noise = (Math.random() - 0.495) * volScale;
    const change = cycle + noise;
    const open = currentClose / (1 + change);
    
    // Sumbu atas (high) dan sumbu bawah (low) natural khas DEX / Uniswap
    const bodyMax = Math.max(open, currentClose);
    const bodyMin = Math.min(open, currentClose);
    const wickHighOffset = bodyMax * (Math.random() * volScale * 0.7);
    const wickLowOffset = bodyMin * (Math.random() * volScale * 0.7);
    
    const high = bodyMax + wickHighOffset;
    const low = Math.max(0.0001, bodyMin - wickLowOffset);
    const volume = Math.floor(basePrice < 1 ? (8000 + Math.random() * 42000) : (50 + Math.random() * 450));

    path.unshift({
      time,
      open,
      high,
      low,
      close: currentClose,
      volume
    });

    currentClose = open;
  }

  // Format array Binance-style standard
  return path.map(p => [
    p.time,
    p.open.toFixed(basePrice < 1 ? 6 : 2),
    p.high.toFixed(basePrice < 1 ? 6 : 2),
    p.low.toFixed(basePrice < 1 ? 6 : 2),
    p.close.toFixed(basePrice < 1 ? 6 : 2),
    p.volume.toString(),
    p.time + timeStep - 1,
    (p.volume * p.close).toFixed(2),
    Math.floor(p.volume / 8),
    (p.volume * 0.55).toFixed(2),
    (p.volume * p.close * 0.55).toFixed(2),
    "0"
  ]);
}

async function fetchCryptoCompareKlines(fsym: string, tsym: string, endpoint: string, aggregate: number, limit: number) {
  try {
    const ccUrl = `https://min-api.cryptocompare.com/data/v2/${endpoint}?fsym=${fsym}&tsym=${tsym}&limit=${limit}&aggregate=${aggregate}`;
    const response = await fetch(ccUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      },
      next: { revalidate: 30 }
    });
    if (!response.ok) return null;
    const json = await response.json();
    if (json && json.Response === "Success" && json.Data && Array.isArray(json.Data.Data)) {
      return json.Data.Data.map((item: any) => [
        item.time * 1000,
        item.open.toString(),
        item.high.toString(),
        item.low.toString(),
        item.close.toString(),
        item.volumefrom.toString(),
        (item.time * 1000) + (aggregate * 60000) - 1,
        item.volumeto.toString(),
        100,
        (item.volumefrom * 0.5).toString(),
        (item.volumeto * 0.5).toString(),
        "0"
      ]);
    }
    return null;
  } catch (err) {
    console.error('CryptoCompare klines fetch error:', err);
    return null;
  }
}

async function fetchOkxCandles(symbol: string, interval: string, limit: number) {
  const base = symbol.toUpperCase().replace(/USDT$|IDRT?$/i, '');
  if (!base || base === 'ALX') return null;
  const barMap: Record<string, string> = { '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1H', '1j': '1H', '4h': '4H', '4j': '4H', '1d': '1D', '1D': '1D', '1H': '1D' };
  const bar = barMap[interval] || '15m';
  try {
    const r = await fetch(`https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(base + '-USDT')}&bar=${encodeURIComponent(bar)}&limit=${Math.min(limit, 100)}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!r.ok) return null;
    const j = await r.json();
    const rows = j?.data;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return rows.reverse().map((c: string[]) => [
      Number(c[0]), c[1], c[2], c[3], c[4], c[5] || '0', Number(c[0]), c[6] || '0', 0, '0', '0', '0'
    ]);
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol');
  const interval = searchParams.get('interval');
  const limitStr = searchParams.get('limit');

  if (!symbol || !interval) {
    return NextResponse.json({ error: 'Missing parameters' }, { status: 400 });
  }

  if (!/^[A-Za-z0-9]{2,20}$/.test(symbol) || !/^[0-9]{1,2}[mhdwMHDWjJ]$/.test(interval)) {
    return NextResponse.json({ error: 'Invalid symbol or interval parameter' }, { status: 400 });
  }

  const parsedLimit = parseInt(limitStr || '60', 10);
  const limit = Math.min(Math.max(1, isNaN(parsedLimit) ? 60 : parsedLimit), 1000);
  const sanitizedSymbol = symbol === 'USDTIDR' ? 'USDTIDRT' : symbol;
  const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(sanitizedSymbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;

  const okxLive = await fetchOkxCandles(symbol, interval, limit);
  if (okxLive && okxLive.length > 0) {
    return NextResponse.json(okxLive);
  }
  const { fsym, tsym } = getCoinNameAndQuote(symbol);
  if (fsym === 'ALX') {
    const realKlines = await getAlxRealPoolKlines(interval, limit);
    return NextResponse.json(realKlines, { headers: { 'Cache-Control': 'no-store' } });
  }
  let fallbackVal = FALLBACKS[fsym];
  if (!fallbackVal) {
    fallbackVal = { price: 1.0, change: 0.0 };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000); 

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'AliBank-V3-Core/1.1'
      },
      next: { revalidate: 30 },
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.includes('application/json')) {
      throw new Error('Binance klines blocked or busy');
    }

    const data = await response.json();
    if (Array.isArray(data) && data.length > 0) {
      return NextResponse.json(data, {
        headers: {
          'Cache-Control': 'public, max-age=30',
        }
      });
    }
    throw new Error('Invalid payload from Binance');
  } catch (error: any) {
    clearTimeout(timeoutId);
    console.warn('[Klines Binance Failure, using CryptoCompare fallback]:', error.message);

    const { endpoint, aggregate } = getIntervalMapping(interval);
    const ccData = await fetchCryptoCompareKlines(fsym, tsym, endpoint, aggregate, limit);
    if (ccData && ccData.length > 0) {
      return NextResponse.json(ccData, {
        headers: { 'Cache-Control': 'public, max-age=30' }
      });
    }

    console.warn('[Klines CryptoCompare Failure, using Simulated Mock Klines]');
    const simulated = generateSimulatedKlines(fallbackVal.price, limit, interval);
    return NextResponse.json(simulated, {
      headers: { 'Cache-Control': 'no-store' }
    });
  }
}

