import { NextRequest, NextResponse } from 'next/server';
import { ethers } from 'ethers';
import { getHealthyRpcProvider } from '@/lib/web3-tx-engine';
import { SupportedEvmChainKey } from '@/lib/web3-chain-guard';

export const dynamic = 'force-dynamic';

const CHAIN_ID_MAP: Record<string, SupportedEvmChainKey> = {
  '1': 'ETHEREUM',
  '137': 'POLYGON',
  '42161': 'ARBITRUM',
  '8453': 'BASE',
  '10': 'OPTIMISM',
  '56': 'BSC',
};

const EXTRA_RPC_MAP: Record<string, string[]> = {
  '43114': ['https://avalanche-c-chain-rpc.publicnode.com', 'https://api.avax.network/ext/bc/C/rpc'],
  '59144': ['https://linea-rpc.publicnode.com', 'https://rpc.linea.build'],
  '324': ['https://mainnet.era.zksync.io'],
};

const gasCache = new Map<string, { ts: number; data: any }>();
const CACHE_TTL_MS = 12_000;

function formatGwei(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0.01';
  if (val < 1) return val.toFixed(4);
  if (val < 10) return val.toFixed(3);
  return val.toFixed(2);
}

function hexToGwei(hexVal: string | bigint | null | undefined): number {
  if (hexVal == null) return 0;
  try {
    const bn = typeof hexVal === 'bigint' ? hexVal : BigInt(hexVal);
    return Number(ethers.formatUnits(bn, 'gwei'));
  } catch {
    return 0;
  }
}

async function getProviderForNetwork(networkId: string): Promise<{
  provider: ethers.JsonRpcProvider;
  blockNumber: number;
  latencyMs: number;
  chainLabel: string;
}> {
  const mapped = CHAIN_ID_MAP[networkId];
  if (mapped) {
    const res = await getHealthyRpcProvider(mapped);
    return { ...res, chainLabel: mapped };
  }

  const extraUrls = EXTRA_RPC_MAP[networkId] || ['https://ethereum-rpc.publicnode.com'];
  const cid = Number(networkId) || 1;
  for (const url of extraUrls) {
    const t0 = Date.now();
    try {
      const provider = new ethers.JsonRpcProvider(url, cid, { staticNetwork: true });
      const blockNumber = await Promise.race([
        provider.getBlockNumber(),
        new Promise<number>((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
      ]);
      if (blockNumber > 0) {
        return { provider, blockNumber, latencyMs: Date.now() - t0, chainLabel: `CHAIN_${cid}` };
      }
    } catch {}
  }

  const fallback = await getHealthyRpcProvider('ETHEREUM');
  return { ...fallback, chainLabel: 'ETHEREUM' };
}

/**
 * GET /api/network/gas?networkId=1
 * AliBank Multi-RPC Direct EIP-1559 Gas Engine (Zero Infura SPOF).
 * Mengembalikan format standar suggestedGasFees (estimatedBaseFee, low/medium/high)
 * secara real-time dari eth_feeHistory & getFeeData lintas 9 jaringan EVM.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const networkId = searchParams.get('networkId') || '1';
  if (!/^\d{1,10}$/.test(networkId)) {
    return NextResponse.json({ error: 'Invalid networkId parameter' }, { status: 400 });
  }

  const cached = gasCache.get(networkId);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return NextResponse.json(
      { ...cached.data, cached: true },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const { provider, blockNumber, latencyMs, chainLabel } = await getProviderForNetwork(networkId);

    let baseFeeGwei = 0;
    let lowTip = 0;
    let medTip = 0;
    let highTip = 0;
    let congestion = 0.35;

    // 1. Coba baca eth_feeHistory (EIP-1559 real-time 5 blok terakhir, persentil 10/50/90)
    try {
      const fh: any = await Promise.race([
        provider.send('eth_feeHistory', ['0x5', 'latest', [10, 50, 90]]),
        new Promise((_, rej) => setTimeout(() => rej(new Error('feeHistory timeout')), 3500)),
      ]);

      if (fh?.baseFeePerGas?.length) {
        const latestBase = hexToGwei(fh.baseFeePerGas[fh.baseFeePerGas.length - 1]);
        if (latestBase > 0) baseFeeGwei = latestBase;
      }

      if (Array.isArray(fh?.reward) && fh.reward.length > 0) {
        const lows: number[] = [];
        const meds: number[] = [];
        const highs: number[] = [];
        for (const r of fh.reward) {
          if (Array.isArray(r) && r.length >= 3) {
            lows.push(hexToGwei(r[0]));
            meds.push(hexToGwei(r[1]));
            highs.push(hexToGwei(r[2]));
          }
        }
        const avg = (arr: number[]) =>
          arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
        lowTip = avg(lows);
        medTip = avg(meds);
        highTip = avg(highs);
      }

      if (Array.isArray(fh?.gasUsedRatio) && fh.gasUsedRatio.length > 0) {
        const avgRatio =
          fh.gasUsedRatio.reduce((a: number, b: number) => a + Number(b || 0), 0) /
          fh.gasUsedRatio.length;
        congestion = Number(Math.min(0.99, Math.max(0.05, avgRatio)).toFixed(2));
      }
    } catch {}

    // 2. Lengkapi dengan provider.getFeeData() jika baseFee atau tip belum terisi (mis. BSC / L2)
    if (baseFeeGwei <= 0 || medTip <= 0) {
      const feeData = await provider.getFeeData().catch(() => null);
      const gp = hexToGwei(feeData?.gasPrice);
      const mf = hexToGwei(feeData?.maxFeePerGas);
      const pf = hexToGwei(feeData?.maxPriorityFeePerGas);

      if (baseFeeGwei <= 0) {
        baseFeeGwei = gp > 0 ? gp : mf > 0 ? mf : networkId === '137' ? 30 : 0.05;
      }
      if (medTip <= 0) {
        const baseTip = pf > 0 ? pf : Math.max(baseFeeGwei * 0.12, networkId === '137' ? 25 : 0.05);
        lowTip = Math.max(baseTip * 0.75, 0.01);
        medTip = Math.max(baseTip, lowTip * 1.25);
        highTip = Math.max(baseTip * 1.45, medTip * 1.25);
      }
    }

    // Pastikan urutan tip selalu realistis & tidak pernah 0.00 Gwei
    const minFloor = networkId === '137' ? 25 : networkId === '56' ? 0.1 : 0.01;
    lowTip = Math.max(lowTip, minFloor);
    medTip = Math.max(medTip, lowTip * 1.25);
    highTip = Math.max(highTip, medTip * 1.35);

    const lowMax = baseFeeGwei * 1.05 + lowTip;
    const medMax = baseFeeGwei * 1.15 + medTip;
    const highMax = baseFeeGwei * 1.3 + highTip;

    const payload = {
      estimatedBaseFee: formatGwei(baseFeeGwei),
      low: {
        suggestedMaxPriorityFeePerGas: formatGwei(lowTip),
        suggestedMaxFeePerGas: formatGwei(lowMax),
        minWaitTimeEstimate: 30000,
        maxWaitTimeEstimate: 180000,
      },
      medium: {
        suggestedMaxPriorityFeePerGas: formatGwei(medTip),
        suggestedMaxFeePerGas: formatGwei(medMax),
        minWaitTimeEstimate: 15000,
        maxWaitTimeEstimate: 45000,
      },
      high: {
        suggestedMaxPriorityFeePerGas: formatGwei(highTip),
        suggestedMaxFeePerGas: formatGwei(highMax),
        minWaitTimeEstimate: 5000,
        maxWaitTimeEstimate: 15000,
      },
      networkCongestion: congestion,
      latestPriorityFeeRange: [formatGwei(lowTip), formatGwei(highTip)],
      historicalPriorityFeeRange: [formatGwei(lowTip * 0.9), formatGwei(highTip * 1.1)],
      historicalBaseFeeRange: [formatGwei(baseFeeGwei * 0.9), formatGwei(baseFeeGwei * 1.15)],
      priorityFeeTrend: congestion > 0.7 ? 'up' : congestion < 0.35 ? 'down' : 'level',
      baseFeeTrend: congestion > 0.7 ? 'up' : congestion < 0.35 ? 'down' : 'level',
      source: `AliBank Multi-RPC EIP-1559 (${chainLabel})`,
      blockNumber,
      latencyMs,
      cached: false,
    };

    gasCache.set(networkId, { ts: Date.now(), data: payload });

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      },
    });
  } catch (error: any) {
    console.error('[Gas Multi-RPC Engine Error]:', error?.message);
    if (cached) {
      return NextResponse.json(
        { ...cached.data, cached: true, stale: true },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Hambatan koneksi node gas global.' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
