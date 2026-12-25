
import { NextRequest, NextResponse } from 'next/server';
import { getAlxRealPoolTicker } from '@/lib/alx-pool-oracle';
import { IDR_RATE_FALLBACK } from '@/lib/currency';

export const dynamic = 'force-dynamic';

const FALLBACKS: Record<string, { price: number; change: number }> = {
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
  "POL": { price: 0.0891, change: -0.53 },
  "MATIC": { price: 0.0891, change: -0.53 },
  "LTC": { price: 82.4, change: 1.15 },
  "SHIB": { price: 0.000022, change: 5.4 },
  "AVAX": { price: 34.8, change: -1.5 },
  "UNI": { price: 7.2, change: 0.9 },
  "ATOM": { price: 8.4, change: -2.1 },
  "XLM": { price: 0.11, change: 0.25 },
  "XMR": { price: 172.5, change: 0.6 },
  "NEAR": { price: 5.8, change: 3.1 },
  "ARB": { price: 0.95, change: -1.8 },
  // USDT in USD context
  "USDT": { price: 1.0, change: 0.0 },
  // USDT/IDR rate — 1 USDT = ~17690 IDR (updated June 2026)
  "USDTIDRT": { price: IDR_RATE_FALLBACK, change: 0.01 },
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

function generateMockTicker(symbol: string) {
  const upper = symbol.toUpperCase();

  // Special case: USDTIDRT is the IDR/USDT rate, NOT the USDT stablecoin price
  // 1 USDT = ~17690 IDR
  if (upper === 'USDTIDRT' || upper === 'USDTIDR') {
    const baseRate = IDR_RATE_FALLBACK;
    const timeSec = Math.floor(Date.now() / 5000);
    const noise = Math.sin(timeSec * 0.01) * 10; // ±10 IDR fluctuation
    const lastPrice = baseRate + noise;
    return {
      symbol: symbol,
      priceChange: noise.toFixed(2),
      priceChangePercent: "0.01",
      lastPrice: lastPrice.toFixed(2),
      highPrice: (lastPrice + 25).toFixed(2),
      lowPrice: (lastPrice - 25).toFixed(2),
      volume: "12500000",
      quoteVolume: "12500000",
      openPrice: baseRate.toString(),
    };
  }

  const { fsym } = getCoinNameAndQuote(symbol);
  let fallbackVal = FALLBACKS[fsym];
  if (!fallbackVal) {
    fallbackVal = { price: 1.0, change: 0.0 };
  }
  
  // Deterministic time-based seed
  const timeSec = Math.floor(Date.now() / 5000);
  let charSum = 0;
  for (let i = 0; i < symbol.length; i++) {
    charSum += symbol.charCodeAt(i);
  }
  const seed = timeSec + charSum;
  
  const noise = Math.sin(seed) * 0.003; 
  const lastPrice = fallbackVal.price * (1 + noise);
  const priceChangePercent = fallbackVal.change + (Math.cos(seed) * 0.4);
  const highPrice = lastPrice * (1 + Math.abs(Math.sin(seed + 1)) * 0.01 + 0.005);
  const lowPrice = lastPrice * (1 - Math.abs(Math.cos(seed + 2)) * 0.01 - 0.005);
  const quoteVolume = 12500000 + (seed % 100) * 125000;
  
  return {
    symbol: symbol,
    priceChange: (lastPrice * priceChangePercent / 100).toString(),
    priceChangePercent: priceChangePercent.toFixed(2),
    lastPrice: lastPrice.toString(),
    highPrice: highPrice.toString(),
    lowPrice: lowPrice.toString(),
    volume: (quoteVolume / lastPrice).toString(),
    quoteVolume: quoteVolume.toString(),
    openPrice: (lastPrice / (1 + priceChangePercent / 100)).toString(),
  };
}

function mapCCToBinance(ccData: any, symbol: string) {
  const upper = symbol.toUpperCase();

  // Special case: USDTIDRT — get USDT price in IDR from CryptoCompare
  if (upper === 'USDTIDRT' || upper === 'USDTIDR') {
    const idrData = ccData?.RAW?.['USDT']?.['IDR'];
    if (idrData && idrData.PRICE && idrData.PRICE > 1000) {
      // Sanity check: IDR rate must be > 1000 (currently ~17690)
      const lastPrice = idrData.PRICE;
      return {
        symbol: symbol,
        priceChange: (idrData.CHANGE24HOUR ?? 0).toString(),
        priceChangePercent: (idrData.CHANGEPCT24HOUR ?? 0.01).toString(),
        lastPrice: lastPrice.toString(),
        highPrice: (idrData.HIGH24HOUR ?? lastPrice * 1.001).toString(),
        lowPrice: (idrData.LOW24HOUR ?? lastPrice * 0.999).toString(),
        volume: (idrData.VOLUME24HOUR ?? 0).toString(),
        quoteVolume: (idrData.VOLUME24HOURTO ?? 0).toString(),
        openPrice: (idrData.OPEN24HOUR ?? lastPrice).toString(),
      };
    }
    // Fallback: return safe mock with correct IDR rate
    return generateMockTicker(symbol);
  }

  const { fsym, tsym } = getCoinNameAndQuote(symbol);
  const data = ccData?.RAW?.[fsym]?.[tsym];
  
  if (!data) {
    return generateMockTicker(symbol);
  }
  
  const lastPrice = data.PRICE ?? 0;
  const priceChangePercent = data.CHANGEPCT24HOUR ?? 0;
  const highPrice = data.HIGH24HOUR ?? (lastPrice * 1.02);
  const lowPrice = data.LOW24HOUR ?? (lastPrice * 0.98);
  const quoteVolume = data.VOLUME24HOURTO ?? 1000000;
  
  return {
    symbol: symbol,
    priceChange: (data.CHANGE24HOUR ?? 0).toString(),
    priceChangePercent: priceChangePercent.toString(),
    lastPrice: lastPrice.toString(),
    highPrice: highPrice.toString(),
    lowPrice: lowPrice.toString(),
    volume: (data.VOLUME24HOUR ?? 0).toString(),
    quoteVolume: quoteVolume.toString(),
    openPrice: (data.OPEN24HOUR ?? 0).toString(),
  };
}

async function fetchCryptoCompareTicker(symbolList: string[]) {
  try {
    const fsymsSet = new Set<string>();
    const tsymsSet = new Set<string>();
    
    for (const s of symbolList) {
      const { fsym, tsym } = getCoinNameAndQuote(s);
      fsymsSet.add(fsym);
      tsymsSet.add(tsym);
    }
    
    const fsyms = Array.from(fsymsSet).join(',');
    const tsyms = Array.from(tsymsSet).join(',');
    
    const ccUrl = `https://min-api.cryptocompare.com/data/pricemultifull?fsyms=${fsyms}&tsyms=${tsyms}`;
    
    const response = await fetch(ccUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      },
      next: { revalidate: 5 }
    });
    
    if (!response.ok) return null;
    const json = await response.json();
    if (json && json.RAW) {
      return json;
    }
    return null;
  } catch (err) {
    console.error('CryptoCompare ticker fetch error:', err);
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const symbols = searchParams.get('symbols');
  const symbol = searchParams.get('symbol');

  const VALID_SYMBOL_REGEX = /^[A-Za-z0-9]{2,20}$/;

  let symbolList: string[] = [];
  if (symbols) {
    try {
      const parsed = JSON.parse(symbols);
      if (
        !Array.isArray(parsed) ||
        parsed.length === 0 ||
        parsed.length > 50 ||
        !parsed.every((s) => typeof s === 'string' && VALID_SYMBOL_REGEX.test(s))
      ) {
        return NextResponse.json({ error: 'Invalid symbols parameter' }, { status: 400 });
      }
      symbolList = parsed;
    } catch {
      return NextResponse.json({ error: 'Malformed symbols parameter' }, { status: 400 });
    }
  } else if (symbol) {
    if (!VALID_SYMBOL_REGEX.test(symbol)) {
      return NextResponse.json({ error: 'Invalid symbol parameter' }, { status: 400 });
    }
    symbolList = [symbol];
  }

  if (symbol && (symbol.toUpperCase() === 'ALX' || symbol.toUpperCase() === 'ALXUSDT')) {
    const alxTicker = await getAlxRealPoolTicker();
    return NextResponse.json(alxTicker, { headers: { 'Cache-Control': 'no-store' } });
  }

  let url = 'https://api.binance.com/api/v3/ticker/24hr';
  
  if (symbols) {
    url += `?symbols=${encodeURIComponent(JSON.stringify(symbolList))}`;
  } else if (symbol) {
    const sanitizedSymbol = symbol === 'USDT' ? 'USDTIDRT' : (symbol.includes('USDT') ? symbol : `${symbol}USDT`);
    url += `?symbol=${encodeURIComponent(sanitizedSymbol)}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000); // Reduce timeout for quicker fallbacks

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'AliBank-V3-Core/1.2-Live',
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      },
      cache: 'no-store',
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    const contentType = response.headers.get('content-type') || '';
    
    if (!response.ok || !contentType.includes('application/json')) {
      throw new Error('Binance node blocked or busy');
    }

    const data = await response.json();
    if (data && !data.error && (Array.isArray(data) || data.lastPrice || data.symbol)) {
      return NextResponse.json(data, {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      });
    }
    
    throw new Error('Invalid payload from Binance');
  } catch (error: any) {
    clearTimeout(timeoutId);
    console.warn('[Ticker Binance Failure, using CryptoCompare fallback]:', error.message);
    
    // Fallback to CryptoCompare
    if (symbolList.length > 0) {
      const ccData = await fetchCryptoCompareTicker(symbolList);
      if (ccData) {
        if (symbols) {
          return NextResponse.json(symbolList.map(s => mapCCToBinance(ccData, s)), {
            headers: { 'Cache-Control': 'no-store' }
          });
        } else if (symbol) {
          return NextResponse.json(mapCCToBinance(ccData, symbol), {
            headers: { 'Cache-Control': 'no-store' }
          });
        }
      }
    }
    
    // Fallback to Simulated Mock data
    console.warn('[Ticker CryptoCompare Failure, using Simulated Mock Ticker]');
    if (symbols) {
      return NextResponse.json(symbolList.map(s => generateMockTicker(s)), {
        headers: { 'Cache-Control': 'no-store' }
      });
    } else if (symbol) {
      return NextResponse.json(generateMockTicker(symbol), {
        headers: { 'Cache-Control': 'no-store' }
      });
    }
    
    return NextResponse.json({ error: 'Failed to fetch ticker data' }, { status: 200 });
  }
}

