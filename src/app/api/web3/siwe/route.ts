import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { ethers } from "ethers";
import { extractRequestTokens, verifyFirebaseToken } from "@/lib/server-auth";
import { setLocalDoc, getLocalDoc } from "@/lib/local-firestore-store";

export const dynamic = "force-dynamic";

const SIWE_COOKIE = "alibank_siwe_nonce";
const SIWE_DOMAIN = "alibank.tarroz.com";

/**
 * GET /api/web3/siwe
 * Menerbitkan nonce kriptografis sekali pakai (EIP-4361) untuk verifikasi kepemilikan dompet Web3.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawAddress = (searchParams.get("address") || "").trim();
  const chainId = Number(searchParams.get("chainId") || "137") || 137;

  let checksumAddress = rawAddress;
  if (rawAddress) {
    try {
      checksumAddress = ethers.getAddress(rawAddress);
    } catch {
      return NextResponse.json({ error: "Alamat EVM tidak valid." }, { status: 400 });
    }
  }

  const nonce = crypto.randomBytes(16).toString("hex");
  const issuedAt = new Date().toISOString();
  const expirationTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  const message = checksumAddress
    ? [
        `${SIWE_DOMAIN} wants you to sign in with your Ethereum account:`,
        checksumAddress,
        "",
        "Verifikasi kriptografis kepemilikan dompet eksternal pada AliBank Institutional Web3 V4.",
        "",
        `URI: https://${SIWE_DOMAIN}`,
        "Version: 1",
        `Chain ID: ${chainId}`,
        `Nonce: ${nonce}`,
        `Issued At: ${issuedAt}`,
        `Expiration Time: ${expirationTime}`,
      ].join("\n")
    : "";

  const res = NextResponse.json({
    ok: true,
    nonce,
    domain: SIWE_DOMAIN,
    issuedAt,
    expirationTime,
    message,
  });

  res.cookies.set({
    name: SIWE_COOKIE,
    value: nonce,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 300,
  });

  return res;
}

/**
 * POST /api/web3/siwe
 * Memverifikasi tanda tangan EIP-191 / EIP-4361, mencocokkan nonce sekali pakai,
 * dan menautkan alamat dompet eksternal terverifikasi ke profil pengguna AliBank.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = String(body?.message || "");
    const signature = String(body?.signature || "");
    const expectedAddress = String(body?.address || "").trim();

    if (!message || !signature || !expectedAddress) {
      return NextResponse.json(
        { error: "Parameter message, signature, dan address wajib diisi." },
        { status: 400 }
      );
    }

    const cookieNonce = req.cookies.get(SIWE_COOKIE)?.value || "";
    if (!cookieNonce || !message.includes(`Nonce: ${cookieNonce}`)) {
      return NextResponse.json(
        { error: "Nonce SIWE tidak valid atau sudah kedaluwarsa. Silakan ulangi verifikasi." },
        { status: 401 }
      );
    }

    if (!message.includes(SIWE_DOMAIN)) {
      return NextResponse.json(
        { error: "Domain pesan SIWE tidak sesuai dengan alibank.tarroz.com." },
        { status: 400 }
      );
    }

    const expMatch = message.match(/Expiration Time:\s*(.+)/);
    if (expMatch && Date.now() > Date.parse(expMatch[1].trim())) {
      return NextResponse.json(
        { error: "Pesan tanda tangan SIWE sudah kedaluwarsa." },
        { status: 401 }
      );
    }

    const recovered = ethers.verifyMessage(message, signature);
    const normalizedExpected = ethers.getAddress(expectedAddress);

    if (recovered.toLowerCase() !== normalizedExpected.toLowerCase()) {
      return NextResponse.json(
        { error: "Tanda tangan kriptografis tidak cocok dengan alamat dompet." },
        { status: 401 }
      );
    }

    // Jika nasabah login, simpan alamat Web3 terverifikasi pada profil lokalnya
    let linkedToUid: string | null = null;
    try {
      const { idToken, refreshToken } = extractRequestTokens(req);
      if (idToken || refreshToken) {
        const verifiedUser = await verifyFirebaseToken(idToken, refreshToken);
        if (verifiedUser?.uid) {
          linkedToUid = verifiedUser.uid;
          const existing = getLocalDoc(`users/${verifiedUser.uid}`) || {};
          setLocalDoc(
            `users/${verifiedUser.uid}`,
            {
              ...existing,
              verifiedExternalWallet: normalizedExpected,
              verifiedExternalWalletAt: new Date().toISOString(),
            },
            true
          );
        }
      }
    } catch {}

    const res = NextResponse.json({
      ok: true,
      verified: true,
      address: normalizedExpected,
      verifiedAt: new Date().toISOString(),
      linkedToUid,
    });

    // Hapus nonce agar tidak bisa di-replay
    res.cookies.set({
      name: SIWE_COOKIE,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });

    return res;
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Verifikasi SIWE gagal." },
      { status: 400 }
    );
  }
}
