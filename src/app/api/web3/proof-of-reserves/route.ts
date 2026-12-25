import { NextResponse } from "next/server";
import { ethers } from "ethers";
import { OFFICIAL_CONTRACTS } from "@/lib/web3-chain-guard";
import { getHealthyRpcProvider } from "@/lib/web3-tx-engine";

export const dynamic = "force-dynamic";

const ERC20_VIEW_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function decimals() view returns (uint8)",
];

let cachedPor: { ts: number; payload: any } | null = null;
const CACHE_TTL_MS = 30_000;

/**
 * GET /api/web3/proof-of-reserves
 * Membaca cadangan on-chain riil AliBank secara langsung dari Ethereum & Polygon Mainnet
 * (AliBankVault ETH + Central Treasury ETH/POL/ALX/USDT + ALX Total Supply).
 */
export async function GET() {
  if (cachedPor && Date.now() - cachedPor.ts < CACHE_TTL_MS) {
    return NextResponse.json({ ...cachedPor.payload, cached: true });
  }

  try {
    const [ethRes, polRes] = await Promise.allSettled([
      getHealthyRpcProvider("ETHEREUM"),
      getHealthyRpcProvider("POLYGON"),
    ]);

    const vaultAddr = OFFICIAL_CONTRACTS.ALIBANK_VAULT_ETHEREUM;
    const treasuryAddr = OFFICIAL_CONTRACTS.ALIBANK_CENTRAL_TREASURY;
    const alxAddr = OFFICIAL_CONTRACTS.ALX_TOKEN_POLYGON;
    const usdtAddr = OFFICIAL_CONTRACTS.USDT_POLYGON;

    let ethBlock = 0;
    let ethLatency = 0;
    let vaultEth = 0;
    let treasuryEth = 0;

    if (ethRes.status === "fulfilled") {
      const { provider, blockNumber, latencyMs } = ethRes.value;
      ethBlock = blockNumber;
      ethLatency = latencyMs;
      const [vBal, tBal] = await Promise.all([
        provider.getBalance(vaultAddr).catch(() => BigInt(0)),
        provider.getBalance(treasuryAddr).catch(() => BigInt(0)),
      ]);
      vaultEth = Number(Number(ethers.formatEther(vBal)).toFixed(6));
      treasuryEth = Number(Number(ethers.formatEther(tBal)).toFixed(6));
    }

    let polBlock = 0;
    let polLatency = 0;
    let treasuryPol = 0;
    let treasuryAlx = 0;
    let treasuryUsdt = 0;
    let alxTotalSupply = 0;

    if (polRes.status === "fulfilled") {
      const { provider, blockNumber, latencyMs } = polRes.value;
      polBlock = blockNumber;
      polLatency = latencyMs;
      const alxContract = new ethers.Contract(alxAddr, ERC20_VIEW_ABI, provider);
      const usdtContract = new ethers.Contract(usdtAddr, ERC20_VIEW_ABI, provider);

      const [pBal, aBal, uBal, aSupply] = await Promise.all([
        provider.getBalance(treasuryAddr).catch(() => BigInt(0)),
        alxContract.balanceOf(treasuryAddr).catch(() => BigInt(0)),
        usdtContract.balanceOf(treasuryAddr).catch(() => BigInt(0)),
        alxContract.totalSupply().catch(() => BigInt(0)),
      ]);

      treasuryPol = Number(Number(ethers.formatEther(pBal)).toFixed(4));
      treasuryAlx = Number(Number(ethers.formatEther(aBal)).toFixed(2));
      treasuryUsdt = Number(Number(ethers.formatUnits(uBal, 6)).toFixed(2));
      alxTotalSupply = Number(Number(ethers.formatEther(aSupply)).toFixed(2));
    }

    const payload = {
      ok: true,
      verifiedAt: new Date().toISOString(),
      cached: false,
      reserves: [
        {
          id: "eth-vault",
          label: "AliBankVault Smart Contract",
          chain: "Ethereum Mainnet",
          asset: "ETH",
          balance: vaultEth,
          address: vaultAddr,
          blockNumber: ethBlock,
          latencyMs: ethLatency,
          explorerUrl: `https://etherscan.io/address/${vaultAddr}`,
        },
        {
          id: "eth-treasury",
          label: "Central Treasury (ETH)",
          chain: "Ethereum Mainnet",
          asset: "ETH",
          balance: treasuryEth,
          address: treasuryAddr,
          blockNumber: ethBlock,
          latencyMs: ethLatency,
          explorerUrl: `https://etherscan.io/address/${treasuryAddr}`,
        },
        {
          id: "pol-alx",
          label: "AlixCoin (ALX) Treasury",
          chain: "Polygon Mainnet",
          asset: "ALX",
          balance: treasuryAlx,
          totalSupply: alxTotalSupply,
          address: treasuryAddr,
          contractAddress: alxAddr,
          blockNumber: polBlock,
          latencyMs: polLatency,
          explorerUrl: `https://polygonscan.com/token/${alxAddr}?a=${treasuryAddr}`,
        },
        {
          id: "pol-usdt",
          label: "USDT Liquidity Reserve",
          chain: "Polygon Mainnet",
          asset: "USDT",
          balance: treasuryUsdt,
          address: treasuryAddr,
          contractAddress: usdtAddr,
          blockNumber: polBlock,
          latencyMs: polLatency,
          explorerUrl: `https://polygonscan.com/token/${usdtAddr}?a=${treasuryAddr}`,
        },
        {
          id: "pol-gas",
          label: "Polygon Gas Reserve (POL)",
          chain: "Polygon Mainnet",
          asset: "POL",
          balance: treasuryPol,
          address: treasuryAddr,
          blockNumber: polBlock,
          latencyMs: polLatency,
          explorerUrl: `https://polygonscan.com/address/${treasuryAddr}`,
        },
      ],
      summary: {
        totalEthOnChain: Number((vaultEth + treasuryEth).toFixed(6)),
        treasuryAlx,
        alxTotalSupply,
        treasuryUsdt,
        treasuryPol,
        ethBlock,
        polBlock,
      },
    };

    cachedPor = { ts: Date.now(), payload };
    return NextResponse.json(payload);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Gagal membaca cadangan on-chain." },
      { status: 500 }
    );
  }
}
