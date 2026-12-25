import { NextRequest, NextResponse } from "next/server";
import { ethers } from "ethers";
import {
  OFFICIAL_CONTRACTS,
  SUPPORTED_CHAINS,
  SupportedEvmChainKey,
} from "@/lib/web3-chain-guard";
import { getHealthyRpcProvider, probeAllChainsHealth } from "@/lib/web3-tx-engine";

export const dynamic = "force-dynamic";

const ERC20_ALLOWANCE_ABI = [
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
];

const UNLIMITED_THRESHOLD = BigInt(1) << BigInt(120);

const POLYGON_WATCH_TOKENS = [
  { symbol: "ALX", address: OFFICIAL_CONTRACTS.ALX_TOKEN_POLYGON, decimals: 18 },
  { symbol: "USDT", address: OFFICIAL_CONTRACTS.USDT_POLYGON, decimals: 6 },
  { symbol: "USDC", address: OFFICIAL_CONTRACTS.USDC_POLYGON, decimals: 6 },
];

const POLYGON_KNOWN_SPENDERS = [
  { name: "Uniswap Universal Router", address: "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD" },
  { name: "QuickSwap Router V2", address: "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff" },
  { name: "1inch Aggregation Router v5", address: "0x1111111254EEB25477B68fb85Ed929f73A960582" },
  { name: "AliBank Central Treasury", address: OFFICIAL_CONTRACTS.ALIBANK_CENTRAL_TREASURY },
];

/**
 * GET /api/web3/security-scan?address=0x...&mode=health|scan
 * - mode=health: mengembalikan status RPC & biaya gas EIP-1559 6 jaringan EVM secara paralel.
 * - address=0x...: memindai tipe alamat (EOA vs Contract), saldo native, serta allowance ERC-20
 *   berisiko (Unlimited Approval) pada Polygon Mainnet agar nasabah bisa melakukan Revoke 1-klik.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = (searchParams.get("mode") || "scan").toLowerCase();
  const rawAddress = (searchParams.get("address") || "").trim();
  const chainParam = (searchParams.get("chain") || "POLYGON").toUpperCase() as SupportedEvmChainKey;
  const chain: SupportedEvmChainKey = SUPPORTED_CHAINS[chainParam] ? chainParam : "POLYGON";

  try {
    if (mode === "health") {
      const chains = await probeAllChainsHealth();
      return NextResponse.json({
        ok: true,
        checkedAt: new Date().toISOString(),
        chains,
      });
    }

    if (!rawAddress) {
      return NextResponse.json(
        { error: "Masukkan alamat EVM (0x...) untuk pemindaian keamanan." },
        { status: 400 }
      );
    }

    let address: string;
    try {
      address = ethers.getAddress(rawAddress.toLowerCase());
    } catch {
      return NextResponse.json({ error: "Format alamat EVM tidak valid." }, { status: 400 });
    }

    const { provider, blockNumber, latencyMs } = await getHealthyRpcProvider(chain);
    const [nativeBal, code] = await Promise.all([
      provider.getBalance(address).catch(() => BigInt(0)),
      provider.getCode(address).catch(() => "0x"),
    ]);

    const isContract = Boolean(code && code !== "0x" && code.length > 2);
    const allowances: Array<{
      tokenSymbol: string;
      tokenAddress: string;
      spenderName: string;
      spenderAddress: string;
      allowanceFormatted: string;
      isUnlimited: boolean;
      risk: "SAFE" | "CAUTION" | "HIGH";
    }> = [];

    if (chain === "POLYGON") {
      const checks: Promise<void>[] = [];
      for (const tok of POLYGON_WATCH_TOKENS) {
        const c = new ethers.Contract(tok.address, ERC20_ALLOWANCE_ABI, provider);
        for (const sp of POLYGON_KNOWN_SPENDERS) {
          checks.push(
            c
              .allowance(address, sp.address)
              .then((raw: bigint) => {
                if (raw > BigInt(0)) {
                  const isUnlimited = raw >= UNLIMITED_THRESHOLD;
                  allowances.push({
                    tokenSymbol: tok.symbol,
                    tokenAddress: tok.address,
                    spenderName: sp.name,
                    spenderAddress: sp.address,
                    allowanceFormatted: isUnlimited
                      ? "UNLIMITED"
                      : Number(ethers.formatUnits(raw, tok.decimals)).toLocaleString("en-US", {
                          maximumFractionDigits: 4,
                        }),
                    isUnlimited,
                    risk: isUnlimited ? "HIGH" : "CAUTION",
                  });
                }
              })
              .catch(() => {})
          );
        }
      }
      await Promise.all(checks);
    }

    const highRiskCount = allowances.filter((a) => a.risk === "HIGH").length;
    const riskScore = highRiskCount > 0 ? "HIGH" : allowances.length > 0 ? "CAUTION" : "SAFE";

    return NextResponse.json({
      ok: true,
      scannedAt: new Date().toISOString(),
      chain,
      chainName: SUPPORTED_CHAINS[chain].chainName,
      blockNumber,
      latencyMs,
      address,
      accountType: isContract ? "SMART_CONTRACT" : "EOA_WALLET",
      nativeSymbol: SUPPORTED_CHAINS[chain].nativeCurrency.symbol,
      nativeBalance: Number(Number(ethers.formatEther(nativeBal)).toFixed(6)),
      riskScore,
      activeAllowances: allowances,
      explorerUrl: `${SUPPORTED_CHAINS[chain].blockExplorerUrls[0]}/address/${address}`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Pemindaian keamanan Web3 gagal." },
      { status: 500 }
    );
  }
}
