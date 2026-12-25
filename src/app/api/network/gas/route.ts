import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface GasResult {
  networkId: string;
  chainName: string;
  unit: string;
  estimatedBaseFee: string;
  low: { suggestedMaxPriorityFeePerGas: string; suggestedMaxFeePerGas: string; minWaitTimeEstimate: number; maxWaitTimeEstimate: number };
  medium: { suggestedMaxPriorityFeePerGas: string; suggestedMaxFeePerGas: string; minWaitTimeEstimate: number; maxWaitTimeEstimate: number };
  high: { suggestedMaxPriorityFeePerGas: string; suggestedMaxFeePerGas: string; minWaitTimeEstimate: number; maxWaitTimeEstimate: number };
  networkCongestion: number;
  gasGwei: number;
  online: boolean;
  source: string;
  updatedAt: string;
}

const CHAIN_RPCS: Record<string, { name: string; rpcs: string[]; floorGwei: number }> = {
  '1': {
    name: 'Ethereum',
    rpcs: [
      'https://ethereum-rpc.publicnode.com',
      'https://1rpc.io/eth',
      'https://eth.llamarpc.com',
    ],
    floorGwei: 5,
  },
  '137': {
    name: 'Polygon PoS',
    rpcs: [
      'https://polygon-bor-rpc.publicnode.com',
      'https://1rpc.io/matic',
      'https://polygon.llamarpc.com',
    ],
    floorGwei: 30,
  },
  '56': {
    name: 'BNB Smart Chain',
    rpcs: [
      'https://bsc-rpc.publicnode.com',
      'https://1rpc.io/bnb',
      'https://bsc-dataseed.binance.org',
    ],
    floorGwei: 1,
  },
  '42161': {
    name: 'Arbitrum One',
    rpcs: [
      'https://arbitrum-one-rpc.publicnode.com',
      'https://1rpc.io/arb',
      'https://arb1.arbitrum.io/rpc',
    ],
    floorGwei: 0.02,
  },
  '10': {
    name: 'Optimism',
    rpcs: [
      'https://optimism-rpc.publicnode.com',
      'https://1rpc.io/op',
      'https://mainnet.optimism.io',
    ],
    floorGwei: 0.01,
  },
  '8453': {
    name: 'Base',
    rpcs: [
      'https://base-rpc.publicnode.com',
      'https://1rpc.io/base',
      'https://mainnet.base.org',
    ],
    floorGwei: 0.01,
  },
};

const globalForGas = globalThis as unknown as {
  __alibankGasCache?: Map<string, { ts: number; data: GasResult }>;
};

async function jsonRpc(url: string, method: string, timeoutMs = 2800): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.result === 'string' ? data.result : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function buildPayload(networkId: string, chainName: string, baseGwei: number, source: string): GasResult {
  const safeBase = Math.max(0.001, Number.isFinite(baseGwei) ? baseGwei : 1);
  const lowPrio = Math.max(0.001, safeBase * 0.05);
  const medPrio = Math.max(0.002, safeBase * 0.12);
  const highPrio = Math.max(0.005, safeBase * 0.25);
  const fmt = (n: number) => (n >= 1 ? n.toFixed(2) : n.toFixed(4));

  return {
    networkId,
    chainName,
    unit: 'Gwei',
    estimatedBaseFee: fmt(safeBase),
    low: {
      suggestedMaxPriorityFeePerGas: fmt(lowPrio),
      suggestedMaxFeePerGas: fmt(safeBase * 1.05 + lowPrio),
      minWaitTimeEstimate: 15000,
      maxWaitTimeEstimate: 45000,
    },
    medium: {
      suggestedMaxPriorityFeePerGas: fmt(medPrio),
      suggestedMaxFeePerGas: fmt(safeBase * 1.15 + medPrio),
      minWaitTimeEstimate: 5000,
      maxWaitTimeEstimate: 20000,
    },
    high: {
      suggestedMaxPriorityFeePerGas: fmt(highPrio),
      suggestedMaxFeePerGas: fmt(safeBase * 1.3 + highPrio),
      minWaitTimeEstimate: 2000,
      maxWaitTimeEstimate: 10000,
    },
    networkCongestion: safeBase > 50 ? 0.75 : 0.25,
    gasGwei: Number(fmt(safeBase)),
    online: true,
    source,
    updatedAt: new Date().toISOString(),
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const networkId = (searchParams.get('networkId') || searchParams.get('chainId') || '137').trim();

  if (!/^\d{1,10}$/.test(networkId)) {
    return NextResponse.json({ error: 'Invalid networkId parameter' }, { status: 400 });
  }

  if (!globalForGas.__alibankGasCache) {
    globalForGas.__alibankGasCache = new Map();
  }

  const now = Date.now();
  const cached = globalForGas.__alibankGasCache.get(networkId);
  if (cached && now - cached.ts < 15_000) {
    return NextResponse.json(cached.data, { headers: { 'Cache-Control': 'no-store' } });
  }

  const chain = CHAIN_RPCS[networkId] || CHAIN_RPCS['137'];

  for (const rpc of chain.rpcs) {
    const hexPrice = await jsonRpc(rpc, 'eth_gasPrice', 2800);
    if (hexPrice) {
      const wei = parseInt(hexPrice, 16);
      if (Number.isFinite(wei) && wei > 0) {
        const gwei = wei / 1e9;
        const payload = buildPayload(networkId, chain.name, gwei, `rpc:${new URL(rpc).hostname}`);
        globalForGas.__alibankGasCache.set(networkId, { ts: now, data: payload });
        return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
      }
    }
  }

  if (cached) {
    return NextResponse.json(cached.data, { headers: { 'Cache-Control': 'no-store' } });
  }

  const fallbackPayload = buildPayload(networkId, chain.name, chain.floorGwei, 'rpc-baseline');
  return NextResponse.json(fallbackPayload, { headers: { 'Cache-Control': 'no-store' } });
}
