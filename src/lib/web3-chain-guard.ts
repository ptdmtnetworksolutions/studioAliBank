import { ethers } from "ethers";

/**
 * AliBank Web3 V4 Multi-Chain Guard, EIP-6963 Multi-Wallet Discovery & Security Engine
 * Mendukung 6 jaringan EVM utama (Polygon, Ethereum, Arbitrum, Base, Optimism, BSC),
 * deteksi paralel dompet EIP-6963 (MetaMask, Rabby, Trust Wallet, Coinbase, OKX, Phantom),
 * dan validasi alamat EIP-55 + Anti-Burn Trap.
 */

export type SupportedEvmChainKey =
  | "POLYGON"
  | "ETHEREUM"
  | "ARBITRUM"
  | "BASE"
  | "OPTIMISM"
  | "BSC";

export interface ChainConfig {
  key: SupportedEvmChainKey;
  chainIdHex: string;
  chainIdDecimal: number;
  chainName: string;
  shortName: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  rpcUrls: string[];
  blockExplorerUrls: string[];
}

export const SUPPORTED_CHAINS: Record<SupportedEvmChainKey, ChainConfig> = {
  POLYGON: {
    key: "POLYGON",
    chainIdHex: "0x89", // 137
    chainIdDecimal: 137,
    chainName: "Polygon Mainnet",
    shortName: "Polygon",
    nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
    rpcUrls: [
      "https://polygon-bor-rpc.publicnode.com",
      "https://1rpc.io/matic",
      "https://polygon.drpc.org",
      "https://rpc.ankr.com/polygon",
    ],
    blockExplorerUrls: ["https://polygonscan.com"],
  },
  ETHEREUM: {
    key: "ETHEREUM",
    chainIdHex: "0x1", // 1
    chainIdDecimal: 1,
    chainName: "Ethereum Mainnet",
    shortName: "Ethereum",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: [
      "https://ethereum-rpc.publicnode.com",
      "https://1rpc.io/eth",
      "https://rpc.ankr.com/eth",
      "https://cloudflare-eth.com",
    ],
    blockExplorerUrls: ["https://etherscan.io"],
  },
  ARBITRUM: {
    key: "ARBITRUM",
    chainIdHex: "0xa4b1", // 42161
    chainIdDecimal: 42161,
    chainName: "Arbitrum One",
    shortName: "Arbitrum",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: [
      "https://arbitrum-one-rpc.publicnode.com",
      "https://arb1.arbitrum.io/rpc",
      "https://1rpc.io/arb",
    ],
    blockExplorerUrls: ["https://arbiscan.io"],
  },
  BASE: {
    key: "BASE",
    chainIdHex: "0x2105", // 8453
    chainIdDecimal: 8453,
    chainName: "Base Mainnet",
    shortName: "Base",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: [
      "https://base-rpc.publicnode.com",
      "https://mainnet.base.org",
      "https://1rpc.io/base",
    ],
    blockExplorerUrls: ["https://basescan.org"],
  },
  OPTIMISM: {
    key: "OPTIMISM",
    chainIdHex: "0xa", // 10
    chainIdDecimal: 10,
    chainName: "OP Mainnet",
    shortName: "Optimism",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: [
      "https://optimism-rpc.publicnode.com",
      "https://mainnet.optimism.io",
      "https://1rpc.io/op",
    ],
    blockExplorerUrls: ["https://optimistic.etherscan.io"],
  },
  BSC: {
    key: "BSC",
    chainIdHex: "0x38", // 56
    chainIdDecimal: 56,
    chainName: "BNB Smart Chain",
    shortName: "BSC",
    nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
    rpcUrls: [
      "https://bsc-rpc.publicnode.com",
      "https://bsc-dataseed.binance.org",
      "https://1rpc.io/bnb",
    ],
    blockExplorerUrls: ["https://bscscan.com"],
  },
};

// Alamat Smart Contract & Treasury Resmi AliBank V4
export const OFFICIAL_CONTRACTS = {
  ALX_TOKEN_POLYGON: "0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd", // gitleaks:allow
  USDT_POLYGON: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
  USDC_POLYGON: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
  ALIBANK_VAULT_ETHEREUM: "0x56268032A3B3E64CFeF1916d591087CF8dF40945",
  ALIBANK_CENTRAL_TREASURY: "0xc7D06CA4a4B00b19fFa1a4EFCB3cB3e12c24d777",
};

export interface Eip6963WalletProvider {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
  provider: any;
}

/**
 * EIP-6963 Multi-Wallet Discovery (Browser-only)
 * Mendeteksi paralel MetaMask, Rabby, Trust Wallet, Coinbase, OKX, Phantom tanpa konflik window.ethereum.
 */
export function discoverEip6963Wallets(timeoutMs: number = 350): Promise<Eip6963WalletProvider[]> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve([]);
      return;
    }

    const found = new Map<string, Eip6963WalletProvider>();

    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail?.info?.uuid || !detail?.provider) return;
      found.set(detail.info.rdns || detail.info.uuid, {
        uuid: detail.info.uuid,
        name: detail.info.name,
        icon: detail.info.icon,
        rdns: detail.info.rdns,
        provider: detail.provider,
      });
    };

    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);

      // Fallback ke window.ethereum jika tidak ada dompet EIP-6963 yang mengumumkan diri
      if (found.size === 0 && (window as any).ethereum) {
        const eth = (window as any).ethereum;
        const label = eth.isMetaMask
          ? "MetaMask"
          : eth.isTrust
          ? "Trust Wallet"
          : eth.isCoinbaseWallet
          ? "Coinbase Wallet"
          : eth.isRabby
          ? "Rabby Wallet"
          : "Browser Web3 Wallet";
        found.set("legacy.window.ethereum", {
          uuid: "legacy-injected",
          name: label,
          icon: "",
          rdns: "legacy.window.ethereum",
          provider: eth,
        });
      }

      resolve(Array.from(found.values()));
    }, timeoutMs);
  });
}

/**
 * Memastikan Web3 Wallet terhubung ke rantai (chain) yang ditentukan sebelum tanda tangan.
 */
export async function ensureCorrectWeb3Chain(
  ethereum: any,
  targetChain: SupportedEvmChainKey
): Promise<{ success: boolean; activeChainId: string }> {
  if (!ethereum || typeof ethereum.request !== "function") {
    throw new Error("Provider Web3 (MetaMask / Rabby / Trust Wallet) tidak terdeteksi.");
  }

  const targetConfig = SUPPORTED_CHAINS[targetChain];
  if (!targetConfig) {
    throw new Error(`Jaringan target ${targetChain} tidak didukung.`);
  }

  const currentChainId: string = await ethereum.request({ method: "eth_chainId" });
  if (currentChainId.toLowerCase() === targetConfig.chainIdHex.toLowerCase()) {
    return { success: true, activeChainId: currentChainId };
  }

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: targetConfig.chainIdHex }],
    });
    return { success: true, activeChainId: targetConfig.chainIdHex };
  } catch (switchError: any) {
    if (switchError?.code === 4902 || switchError?.data?.originalError?.code === 4902) {
      await ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: targetConfig.chainIdHex,
            chainName: targetConfig.chainName,
            nativeCurrency: targetConfig.nativeCurrency,
            rpcUrls: targetConfig.rpcUrls,
            blockExplorerUrls: targetConfig.blockExplorerUrls,
          },
        ],
      });
      return { success: true, activeChainId: targetConfig.chainIdHex };
    }

    throw new Error(
      `Gagal beralih ke ${targetConfig.chainName}. Harap ubah jaringan secara manual di dompet Web3 Anda.`
    );
  }
}

/**
 * Validasi Alamat Tujuan Pencairan Aset (Anti-Burn Trap + EIP-55 Checksum Validation)
 */
export function validateRecipientAddress(
  address: string,
  asset: string
): { isValid: boolean; normalized?: string; error?: string } {
  const clean = (address || "").trim();
  if (!clean) {
    return { isValid: false, error: "Alamat dompet tujuan tidak boleh kosong." };
  }

  const blockedContracts = [
    OFFICIAL_CONTRACTS.ALX_TOKEN_POLYGON,
    OFFICIAL_CONTRACTS.USDT_POLYGON,
    OFFICIAL_CONTRACTS.USDC_POLYGON,
    OFFICIAL_CONTRACTS.ALIBANK_VAULT_ETHEREUM,
    "0x0000000000000000000000000000000000000000",
    "0x000000000000000000000000000000000000dEaD",
  ].map((a) => a.toLowerCase());

  if (blockedContracts.includes(clean.toLowerCase())) {
    return {
      isValid: false,
      error:
        "Alamat tujuan adalah Smart Contract resmi atau alamat burn. Masukkan alamat dompet pribadi Anda.",
    };
  }

  if (asset === "BTC") {
    const isSegwit = /^bc1[a-z0-9]{25,62}$/i.test(clean);
    const isLegacy = /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(clean);
    if (!isSegwit && !isLegacy) {
      return {
        isValid: false,
        error: "Format alamat Bitcoin (Native SegWit bc1 atau Legacy) tidak valid.",
      };
    }
    return { isValid: true, normalized: clean };
  }

  if (asset === "SOL") {
    const isBase58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(clean);
    if (!isBase58) {
      return { isValid: false, error: "Format alamat Solana (Base58 Ed25519) tidak valid." };
    }
    return { isValid: true, normalized: clean };
  }

  // EVM (ETH, ALX, USDT, POL, BNB, ARB, BASE, OP)
  if (!/^0x[a-fA-F0-9]{40}$/.test(clean)) {
    return { isValid: false, error: "Format alamat dompet EVM (0x...) tidak valid." };
  }

  try {
    const checksummed = ethers.getAddress(clean.toLowerCase());
    return { isValid: true, normalized: checksummed };
  } catch {
    return { isValid: false, error: "Checksum alamat EVM tidak valid." };
  }
}
