import { ethers } from "ethers";

/**
 * AliBank Web3 V4 Multi-Chain Native Wallet Engine
 * Menghasilkan dan menurunkan alamat dompet multi-chain secara kriptografis sejati:
 * 1. EVM (Polygon, Ethereum, Arbitrum, Base, Optimism, BSC) -> BIP-44 m/44'/60'/0'/0/0 (secp256k1 + keccak256)
 * 2. Bitcoin Native SegWit (Bech32 P2WPKH bc1q...) -> BIP-84 m/84'/0'/0'/0/0 (secp256k1 + HASH160)
 * 3. Solana Mainnet (SPL) -> SLIP-0010 m/44'/501'/0'/0' + RFC 8032 Ed25519 on-curve public key (Base58)
 */

const BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

// ============================================================================
// Pure-BigInt RFC 8032 Ed25519 (Twisted Edwards Curve25519) — Zero Dependencies
// ============================================================================
const ED_P = (BigInt(1) << BigInt(255)) - BigInt(19);

function edMod(a: bigint, m: bigint = ED_P): bigint {
  const r = a % m;
  return r >= BigInt(0) ? r : r + m;
}

function edModPow(base: bigint, exp: bigint, m: bigint = ED_P): bigint {
  let res = BigInt(1);
  let b = edMod(base, m);
  let e = exp;
  while (e > BigInt(0)) {
    if (e & BigInt(1)) res = (res * b) % m;
    b = (b * b) % m;
    e >>= BigInt(1);
  }
  return res;
}

function edModInv(a: bigint, m: bigint = ED_P): bigint {
  return edModPow(a, m - BigInt(2), m);
}

const ED_D = edMod(-BigInt(121665) * edModInv(BigInt(121666)));
const ED_GY = edMod(BigInt(4) * edModInv(BigInt(5)));
const ED_GX = BigInt(
  "15112221349535400772501151409588531511454012693041857206046113283949847762202"
);

type EdPoint = [bigint, bigint, bigint, bigint];

function edAdd(p1: EdPoint, p2: EdPoint): EdPoint {
  const [x1, y1, z1, t1] = p1;
  const [x2, y2, z2, t2] = p2;
  const A = edMod((y1 - x1) * (y2 - x2));
  const B = edMod((y1 + x1) * (y2 + x2));
  const C = edMod(t1 * BigInt(2) * ED_D * t2);
  const DD = edMod(z1 * BigInt(2) * z2);
  const E = edMod(B - A);
  const F = edMod(DD - C);
  const G = edMod(DD + C);
  const H = edMod(B + A);
  return [edMod(E * F), edMod(G * H), edMod(F * G), edMod(E * H)];
}

function edScalarMul(k: bigint, pt: EdPoint): EdPoint {
  let res: EdPoint = [BigInt(0), BigInt(1), BigInt(1), BigInt(0)];
  let addend: EdPoint = pt;
  let s = k;
  while (s > BigInt(0)) {
    if (s & BigInt(1)) res = edAdd(res, addend);
    addend = edAdd(addend, addend);
    s >>= BigInt(1);
  }
  return res;
}

/**
 * Menurunkan 32-byte Public Key Ed25519 yang valid di atas kurva (RFC 8032)
 * dari 32-byte private seed — kompatibel penuh dengan Phantom, Solflare & Solana CLI.
 */
export function ed25519PublicKeyFromSeed(seed32: Uint8Array): Uint8Array {
  const hashHex = ethers.sha512(seed32);
  const h = Uint8Array.from(ethers.getBytes(hashHex));
  h[0] &= 248;
  h[31] &= 127;
  h[31] |= 64;

  let scalar = BigInt(0);
  for (let i = 0; i < 32; i++) {
    scalar += BigInt(h[i]) << (BigInt(8) * BigInt(i));
  }

  const G: EdPoint = [ED_GX, ED_GY, BigInt(1), edMod(ED_GX * ED_GY)];
  const [X, Y, Z] = edScalarMul(scalar, G);
  const zInv = edModInv(Z);
  const x = edMod(X * zInv);
  const y = edMod(Y * zInv);

  const out = new Uint8Array(32);
  let tmp = y;
  for (let i = 0; i < 32; i++) {
    out[i] = Number(tmp & BigInt(0xff));
    tmp >>= BigInt(8);
  }
  if (x & BigInt(1)) out[31] |= 0x80;
  return out;
}

/**
 * SLIP-0010 Ed25519 Hardened Key Derivation (m/44'/501'/0'/0') dari 64-byte BIP-39 Seed
 */
function deriveSlip0010Ed25519Seed(bip39SeedHex: string, pathIndices: number[]): Uint8Array {
  const keyBytes = ethers.toUtf8Bytes("ed25519 seed");
  let I = ethers.getBytes(ethers.computeHmac("sha512", keyBytes, bip39SeedHex));
  let priv = I.slice(0, 32);
  let chainCode = I.slice(32, 64);

  for (const idx of pathIndices) {
    const hardened = (idx | 0x80000000) >>> 0;
    const data = new Uint8Array(1 + 32 + 4);
    data[0] = 0x00;
    data.set(priv, 1);
    data[33] = (hardened >>> 24) & 0xff;
    data[34] = (hardened >>> 16) & 0xff;
    data[35] = (hardened >>> 8) & 0xff;
    data[36] = hardened & 0xff;

    I = ethers.getBytes(ethers.computeHmac("sha512", chainCode, data));
    priv = I.slice(0, 32);
    chainCode = I.slice(32, 64);
  }
  return priv;
}

// ============================================================================
// Bech32 (BIP-173) & Base58 Encoders
// ============================================================================
function polymod(values: number[]): number {
  let chk = 1;
  for (let p = 0; p < values.length; ++p) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ values[p];
    if (top & 1) chk ^= 0x3b6a57b2;
    if (top & 2) chk ^= 0x26508e6d;
    if (top & 4) chk ^= 0x1ea119fa;
    if (top & 8) chk ^= 0x3d4233dd;
    if (top & 16) chk ^= 0x2a1462b3;
  }
  return chk;
}

function hrpExpand(hrp: string): number[] {
  const ret: number[] = [];
  for (let p = 0; p < hrp.length; ++p) ret.push(hrp.charCodeAt(p) >> 5);
  ret.push(0);
  for (let p = 0; p < hrp.length; ++p) ret.push(hrp.charCodeAt(p) & 31);
  return ret;
}

function createBech32Checksum(hrp: string, data: number[]): number[] {
  const values = hrpExpand(hrp).concat(data).concat([0, 0, 0, 0, 0, 0]);
  const mod = polymod(values) ^ 1;
  const ret: number[] = [];
  for (let p = 0; p < 6; ++p) ret.push((mod >> (5 * (5 - p))) & 31);
  return ret;
}

function convertBits(data: number[], frombits: number, tobits: number, pad: boolean): number[] | null {
  let acc = 0;
  let bits = 0;
  const ret: number[] = [];
  const maxv = (1 << tobits) - 1;
  for (let p = 0; p < data.length; ++p) {
    const value = data[p];
    if (value < 0 || (value >> frombits) !== 0) return null;
    acc = (acc << frombits) | value;
    bits += frombits;
    while (bits >= tobits) {
      bits -= tobits;
      ret.push((acc >> bits) & maxv);
    }
  }
  if (pad) {
    if (bits > 0) ret.push((acc << (tobits - bits)) & maxv);
  } else if (bits >= frombits || ((acc << (frombits - bits)) & maxv)) {
    return null;
  }
  return ret;
}

export function encodeBase58(bytes: Uint8Array): string {
  const digits = [0];
  for (let i = 0; i < bytes.length; i++) {
    for (let j = 0; j < digits.length; j++) digits[j] <<= 8;
    digits[0] += bytes[i];
    let carry = 0;
    for (let j = 0; j < digits.length; j++) {
      digits[j] += carry;
      carry = (digits[j] / 58) | 0;
      digits[j] %= 58;
    }
    while (carry) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) digits.push(0);
  return digits.reverse().map((digit) => BASE58_ALPHABET[digit]).join("");
}

function pubkeyToBech32SegWit(compressedPubHex: string): string {
  const sha256Hash = ethers.sha256(compressedPubHex);
  const ripemdHash = ethers.ripemd160(sha256Hash);

  const rawBytes = Array.from(ethers.getBytes(ripemdHash));
  const converted = convertBits(rawBytes, 8, 5, true) || [];
  const btcData = [0].concat(converted); // Witness Version 0 (P2WPKH)
  const chk = createBech32Checksum("bc", btcData);

  let btcAddress = "bc1";
  for (let i = 0; i < btcData.length; ++i) btcAddress += BECH32_CHARSET.charAt(btcData[i]);
  for (let i = 0; i < chk.length; ++i) btcAddress += BECH32_CHARSET.charAt(chk[i]);
  return btcAddress;
}

export interface MultiChainWalletAddresses {
  evmAddress: string;
  btcAddress: string;
  solanaAddress: string;
}

/**
 * Menurunkan alamat multi-chain deterministik berstandar industri (TrustWallet / Phantom / MetaMask):
 * - BIP-39 Mnemonic (12/24 kata):
 *   - EVM: m/44'/60'/0'/0/0
 *   - BTC Native SegWit: m/84'/0'/0'/0/0
 *   - Solana SPL: SLIP-0010 m/44'/501'/0'/0' + RFC 8032 Ed25519
 * - 32-byte Private Key Hex (0x...) atau Master Seed deterministik
 */
export function deriveMultiChainAddresses(input: string): MultiChainWalletAddresses {
  const trimmed = String(input || "").trim();
  const wordCount = trimmed.split(/\s+/).length;

  if ((wordCount === 12 || wordCount === 24) && ethers.Mnemonic.isValidMnemonic(trimmed)) {
    const mnemonicObj = ethers.Mnemonic.fromPhrase(trimmed);
    const evmNode = ethers.HDNodeWallet.fromMnemonic(mnemonicObj, "m/44'/60'/0'/0/0");
    const btcNode = ethers.HDNodeWallet.fromMnemonic(mnemonicObj, "m/84'/0'/0'/0/0");
    const bip39SeedHex = mnemonicObj.computeSeed();
    const solPrivSeed = deriveSlip0010Ed25519Seed(bip39SeedHex, [44, 501, 0, 0]);
    const solPubKey = ed25519PublicKeyFromSeed(solPrivSeed);

    return {
      evmAddress: evmNode.address,
      btcAddress: pubkeyToBech32SegWit(btcNode.signingKey.compressedPublicKey),
      solanaAddress: encodeBase58(solPubKey),
    };
  }

  let pkey = trimmed.startsWith("0x") ? trimmed : "0x" + trimmed;
  if (pkey.length !== 66 || !/^0x[0-9a-fA-F]{64}$/.test(pkey)) {
    pkey = ethers.keccak256(ethers.toUtf8Bytes("alibank_multichain_v1_" + trimmed));
  }
  const evmWallet = new ethers.Wallet(pkey);
  const evmAddress = evmWallet.address;
  const btcAddress = pubkeyToBech32SegWit(evmWallet.signingKey.compressedPublicKey);

  // Turunkan 32-byte Ed25519 seed deterministik lalu hitung titik kurva RFC 8032 sejati
  const solSeed32 = ethers.getBytes(
    ethers.sha256(ethers.toUtf8Bytes("alibank_ed25519_solana_v4_" + pkey))
  );
  const solPubKey = ed25519PublicKeyFromSeed(solSeed32);

  return {
    evmAddress,
    btcAddress,
    solanaAddress: encodeBase58(solPubKey),
  };
}

/**
 * Membuat wallet multi-chain baru beserta BIP-39 Mnemonic & Private Key native.
 * Menggunakan Mnemonic penuh agar jalur BIP-44 (EVM), BIP-84 (BTC), dan SLIP-0010 (Solana) sejati.
 */
export function generateMultiChainWallet() {
  const randomWallet = ethers.HDNodeWallet.createRandom();
  const phrase = randomWallet.mnemonic?.phrase || "";
  const addresses = deriveMultiChainAddresses(phrase || randomWallet.privateKey);

  return {
    privateKey: randomWallet.privateKey,
    mnemonic: phrase,
    derivationPath: "m/44'/60'/0'/0/0",
    btcDerivationPath: "m/84'/0'/0'/0/0",
    solanaDerivationPath: "m/44'/501'/0'/0'",
    ...addresses,
  };
}
