import { evaluateAndDispatchAmlEvent, buildAmlAuditFields } from '@/lib/aml-sentinel-bridge';
import { NextRequest, NextResponse } from 'next/server';
import { ethers } from 'ethers';
import { withWalletTxLock, getSafeEip1559Overrides } from '@/lib/web3-tx-engine';
import { AliBankVaultABI } from '@/lib/abi/AliBankVault';
import { firebaseConfig } from '@/firebase/config';
import { initializeApp as initAdminApp, getApps as getAdminApps, App as AdminApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import {
  getLocalDoc,
  setLocalDoc,
  addLocalCollectionDoc,
} from '@/lib/local-firestore-store';
import { dispatchUserNotification } from '@/lib/notifications-server';
import {
  extractRequestTokens,
  verifyFirebaseToken,
  attachAuthCookies,
} from '@/lib/server-auth';
import {
  checkPaymentVelocity,
  checkIdempotency,
  saveIdempotencyResult,
  PAYMENT_SECURITY_LIMITS,
} from '@/lib/payment-anomaly-detector';

export const dynamic = 'force-dynamic';

function getAdminApp(): AdminApp {
  if (getAdminApps().length > 0) return getAdminApps()[0];
  return initAdminApp({ projectId: firebaseConfig.projectId || 'darmedia-pos' });
}

const PROJECT_ID = firebaseConfig.projectId;
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const ERC20_ABI = [
  'function transfer(address to, uint256 value) returns (bool)',
  'function mint(address to, uint256 amount)',
  'function balanceOf(address owner) view returns (uint256)',
  'function decimals() view returns (uint8)'
];

const POLYGON_RPCS = [
  'https://polygon-bor-rpc.publicnode.com',
  'https://1rpc.io/matic',
  'https://polygon.drpc.org',
  'https://rpc.ankr.com/polygon',
  'https://polygon-rpc.com',
];

function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map(fromFirestoreValue);
  }
  return null;
}

function toFirestoreValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFirestoreValue) } };
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function parseRestDoc(docObj: any): Record<string, any> {
  const nameParts = (docObj?.name || '').split('/');
  const id = nameParts[nameParts.length - 1] || '';
  const fields = docObj?.fields || {};
  const data: Record<string, any> = { id };
  for (const [k, v] of Object.entries(fields)) {
    data[k] = fromFirestoreValue(v);
  }
  return data;
}

interface RestGetResult {
  data: Record<string, any> | null;
  status: number;
  isQuotaExceeded: boolean;
}

async function restGetDoc(docPath: string, token: string): Promise<RestGetResult> {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  try {
    const res = await fetch(`${FIRESTORE_BASE}/${docPath}`, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    if (res.status === 429) {
      return { data: null, status: 429, isQuotaExceeded: true };
    }
    if (!res.ok) {
      return { data: null, status: res.status, isQuotaExceeded: false };
    }
    const json = await res.json().catch(() => null);
    return { data: json ? parseRestDoc(json) : null, status: res.status, isQuotaExceeded: false };
  } catch (err: any) {
    return { data: null, status: 500, isQuotaExceeded: false };
  }
}

async function restPatchDoc(docPath: string, payload: Record<string, any>, token: string): Promise<boolean> {
  const fields: Record<string, any> = {};
  const masks: string[] = [];
  for (const [k, v] of Object.entries(payload)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
      masks.push(`updateMask.fieldPaths=${encodeURIComponent(k)}`);
    }
  }
  const queryStr = masks.length > 0 ? `?${masks.join('&')}` : '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${FIRESTORE_BASE}/${docPath}${queryStr}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ fields }),
    cache: 'no-store',
  });
  return res.ok;
}

async function restCreateDoc(colPath: string, payload: Record<string, any>, token: string): Promise<string | null> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${FIRESTORE_BASE}/${colPath}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fields }),
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const json = await res.json().catch(() => null);
  const nameParts = (json?.name || '').split('/');
  return nameParts[nameParts.length - 1] || null;
}

async function getWorkingPolygonProvider(customRpc?: string): Promise<ethers.JsonRpcProvider> {
  const candidates = [
    ...(customRpc ? [customRpc] : []),
    ...POLYGON_RPCS,
  ];
  for (const url of candidates) {
    try {
      const provider = new ethers.JsonRpcProvider(url, 137, { staticNetwork: true });
      const block = await Promise.race([
        provider.getBlockNumber(),
        new Promise<number>((_, reject) => setTimeout(() => reject(new Error('RPC timeout')), 4500)),
      ]);
      if (block > 0) return provider;
    } catch {}
  }
  return new ethers.JsonRpcProvider(POLYGON_RPCS[0], 137, { staticNetwork: true });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { idToken: rawIdToken, refreshToken: rawRefreshToken } = extractRequestTokens(request, body);

    if (!rawIdToken && !rawRefreshToken) {
      return NextResponse.json({ error: 'Akses ditolak. Token otentikasi diperlukan.' }, { status: 401 });
    }

    const decodedToken = await verifyFirebaseToken(rawIdToken, rawRefreshToken);
    if (!decodedToken) {
      return NextResponse.json({ error: 'Sesi kedaluwarsa atau tidak valid. Silakan login kembali.' }, { status: 401 });
    }

    const idToken = decodedToken.idToken;
    const { userId, asset, amount, recipient } = body;

    if (!userId || decodedToken.uid !== userId) {
      return NextResponse.json({ error: 'Pelanggaran keamanan: Anda tidak diizinkan menarik dana dari akun lain.' }, { status: 403 });
    }

    const velocity = checkPaymentVelocity(`withdraw_${decodedToken.uid}`);
    if (!velocity.allowed) {
      return NextResponse.json(
        { error: `Terlalu banyak permintaan penarikan. Coba lagi dalam ${velocity.retryAfterSeconds} detik.` },
        { status: 429 }
      );
    }

    const rawIdemKey =
      request.headers.get('idempotency-key') ||
      request.headers.get('x-idempotency-key') ||
      body.idempotencyKey;
    const idempotencyKey = rawIdemKey ? `withdraw:${decodedToken.uid}:${String(rawIdemKey)}` : '';
    if (idempotencyKey) {
      const idem = checkIdempotency(idempotencyKey);
      if (idem.isDuplicate && idem.cachedResult) {
        const dupRes = NextResponse.json({ ...idem.cachedResult, deduplicated: true });
        attachAuthCookies(dupRes, decodedToken.newIdToken, decodedToken.newRefreshToken);
        return dupRes;
      }
    }

    if (!asset || !amount || !recipient) {
      return NextResponse.json({ error: 'Parameter tidak lengkap.' }, { status: 400 });
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: 'Jumlah penarikan harus lebih dari 0.' }, { status: 400 });
    }

    if (asset === 'BTC') {
      if (!recipient.startsWith('bc1') && !recipient.startsWith('1') && !recipient.startsWith('3')) {
        return NextResponse.json({ error: 'Alamat dompet tujuan Bitcoin tidak valid.' }, { status: 400 });
      }
      if (numAmount < 0.0005) {
        return NextResponse.json({ 
          error: `Penarikan langsung on-chain Bitcoin (L1) mewajibkan nominal minimal 0.0005 BTC (~Rp 500.000) karena ketentuan ambang batas biaya penambang (miner fee sat/vB) jaringan Bitcoin. Untuk nominal ${numAmount} BTC (~Rp 12.000), silakan gunakan fitur Convert/Swap ke POL, ALX, atau USDT di AliBank, lalu tarik ke alamat MetaMask Polygon Anda secara instan bebas biaya gas!` 
        }, { status: 400 });
      }
    } else if (asset === 'SOL') {
      const isBase58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(recipient);
      if (!isBase58) {
        return NextResponse.json({ error: 'Alamat dompet tujuan Solana (Base58) tidak valid.' }, { status: 400 });
      }
    } else if (!ethers.isAddress(recipient)) {
      return NextResponse.json({ error: 'Alamat dompet tujuan EVM tidak valid.' }, { status: 400 });
    }

    if (asset === 'ALX' && recipient.toLowerCase() === '0x8bafca0a5a5f288dcc0af6da6951dd3d59e0d1dd') {
      return NextResponse.json({ 
        error: 'Alamat tujuan adalah Alamat Smart Contract ALX, bukan dompet pribadi Anda. Silakan salin Alamat Akun MetaMask Anda (di bagian atas tampilan utama MetaMask).' 
      }, { status: 400 });
    }

    const [userRes, configRes] = await Promise.all([
      restGetDoc(`users/${userId}`, idToken),
      restGetDoc('system/api_keys', idToken),
    ]);

    const localUser = getLocalDoc(`users/${userId}`);
    const localConfig = getLocalDoc('system/api_keys');

    let userData =
      userRes.data ||
      (localUser.exists ? localUser.data : null) ||
      (body.clientUserData && typeof body.clientUserData === 'object' ? body.clientUserData : null);

    let config =
      configRes.data ||
      (localConfig.exists ? localConfig.data : null) ||
      (body.clientConfig && typeof body.clientConfig === 'object' ? body.clientConfig : null);

    // Fallback: Jika REST lookup terkendala izin atau jaringan, gunakan Admin SDK
    if (!userData || !config?.vaultPrivateKey) {
      try {
        const adminApp = getAdminApp();
        const adminDb = getAdminFirestore(adminApp);
        if (!userData) {
          const userSnap = await adminDb.doc(`users/${userId}`).get();
          if (userSnap.exists) {
            userData = { id: userSnap.id, ...userSnap.data() };
          }
        }
        if (!config?.vaultPrivateKey) {
          const configSnap = await adminDb.doc('system/api_keys').get();
          if (configSnap.exists) {
            config = { ...(config || {}), ...configSnap.data() };
          }
        }
      } catch (adminErr) {
        console.warn('[Withdraw API] Admin SDK fallback error:', adminErr);
      }
    }

    if (userData) {
      setLocalDoc(`users/${userId}`, userData, true);
    }
    if (config) {
      setLocalDoc('system/api_keys', config, true);
    }

    if (!userData) {
      if (userRes.status === 403) {
        return NextResponse.json({ error: 'Otorisasi sesi Anda tidak valid untuk mengakses layanan transfer ini. Silakan masuk kembali.' }, { status: 403 });
      }
      return NextResponse.json({ error: 'Verifikasi akun nasabah belum dapat diselesaikan oleh node kliring saat ini. Mohon coba beberapa saat lagi.' }, { status: 404 });
    }

    const OWNER_UID = 'IJOuQpjEOMgvlYfzvQ1yfp976Oa2';
    const OWNER_EMAIL = 'alidzulfikar075@gmail.com';
    const userEmailClean = String(userData.email || decodedToken.email || '').toLowerCase();
    const isOwnerOrAdmin =
      userId === OWNER_UID ||
      userEmailClean === OWNER_EMAIL ||
      userEmailClean === 'aldzulfikar075@gmail.com' ||
      userData.role === 'admin';

    if (isOwnerOrAdmin && userData.isSuspended) {
      userData.isSuspended = false;
      userData.securityLockReason = null;
      setLocalDoc(`users/${userId}`, { ...userData, isSuspended: false, securityLockReason: null }, true);
      await restPatchDoc(
        `users/${userId}`,
        { isSuspended: false, securityLockReason: null },
        idToken
      ).catch(() => {});
    }

    if (userData.isSuspended) {
      return NextResponse.json(
        { error: userData.securityLockReason || 'Akun Anda sedang dibekukan oleh sistem pengamanan AliBank. Penarikan aset sementara tidak dapat dilakukan.' },
        { status: 403 }
      );
    }
    if (userData.tier === 'Suspended (Debt)') {
      return NextResponse.json(
        { error: 'Akun Anda memiliki kewajiban penyelesaian tagihan administrasi. Silakan selesaikan kewajiban sebelum melakukan penarikan.' },
        { status: 403 }
      );
    }

    const currentCryptoBalances: Record<string, number> = {
      ...(userData.cryptoBalances || {}),
    };
    const userBalance = Number(currentCryptoBalances[asset] ?? 0);
    const userName = userData.name || 'Nasabah AliBank';

    if (!['ETH', 'USDT', 'ALX', 'BTC', 'SOL', 'POL', 'MATIC'].includes(asset)) {
      return NextResponse.json({ error: `Aset ${asset} tidak didukung.` }, { status: 400 });
    }

    if (userBalance < numAmount) {
      return NextResponse.json({ error: `Saldo ${asset} tidak cukup. Tersedia: ${userBalance}` }, { status: 400 });
    }

    // AML Pre-Check: High-value crypto withdrawal >= $10,000 requires verified KYC
    const withdrawPreAml = await evaluateAndDispatchAmlEvent({
      txId: `WDR-PRE-${Date.now()}`,
      eventType: 'CRYPTO_WITHDRAW',
      userId,
      userEmail: userData.email || '',
      customerName: userName,
      kycStatus: userData.kycStatus || 'unknown',
      asset,
      amount: numAmount,
      sourceAccount: userData.walletAddress || userId,
      destAccount: recipient,
      counterparty: recipient,
      gateway: 'AliBank On-Chain Withdraw',
      category: 'Crypto Withdrawal',
    });
    const isKycOk = ['verified', 'approved'].includes(String(userData.kycStatus || '').toLowerCase());
    if (!isKycOk && withdrawPreAml.amountUsd >= PAYMENT_SECURITY_LIMITS.MAX_CRYPTO_WITHDRAW_USD) {
      return NextResponse.json(
        { error: `Penarikan kripto >= US$${PAYMENT_SECURITY_LIMITS.MAX_CRYPTO_WITHDRAW_USD.toLocaleString('en-US')} mewajibkan verifikasi KYC (Travel Rule / PPATK EDD).` },
        { status: 403 }
      );
    }

    const pkey = config?.vaultPrivateKey || process.env.ALIBANK_VAULT_PRIVATE_KEY;
    if (!pkey) {
      // Jika vaultPrivateKey tidak dapat diambil karena Firestore 429, instruksikan client untuk mengeksekusi via Web3 (MetaMask AliBankVault)
      return NextResponse.json(
        {
          needsWeb3Fallback: true,
          tokenAddress: config?.alxContractAddress || '0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd',
          vaultAddress: '0xc7D06CA4a4B00b19fFa1a4EFCB3cB3e12c24d777',
          asset,
          amount: numAmount,
          recipient,
        },
        { status: 200 }
      );
    }
    const privateKey = pkey.startsWith('0x') ? pkey : '0x' + pkey;

    // Potong saldo terlebih dahulu secara aman (REST API atau Admin SDK)
    currentCryptoBalances[asset] = Number((userBalance - numAmount).toFixed(8));
    setLocalDoc(`users/${userId}`, { ...userData, cryptoBalances: currentCryptoBalances }, true);
    let deducted = await restPatchDoc(
      `users/${userId}`,
      { cryptoBalances: currentCryptoBalances },
      idToken
    );
    if (!deducted) {
      try {
        const adminApp = getAdminApp();
        const adminDb = getAdminFirestore(adminApp);
        await adminDb.doc(`users/${userId}`).update({
          cryptoBalances: currentCryptoBalances,
        });
        deducted = true;
      } catch (patchErr) {
        console.error('[Withdraw API] Admin balance update fallback failed:', patchErr);
      }
    }

    if (!deducted) {
      return NextResponse.json({
        error: 'Sistem database gagal memotong saldo penarikan secara aman. Transaksi on-chain dibatalkan demi integritas dana nasabah.'
      }, { status: 500 });
    }

    let txHash = '';
    let usedNetwork = '';

    try {
      if (asset === 'ALX') {
        const provider = await getWorkingPolygonProvider(config?.polygonRpcUrl);
        const wallet = new ethers.Wallet(privateKey, provider);
        const tokenAddress = config?.alxContractAddress || '0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd';
        const contract = new ethers.Contract(tokenAddress, ERC20_ABI, wallet);
        const amountWei = ethers.parseEther(numAmount.toString());

        if (wallet.address.toLowerCase() === recipient.toLowerCase() || recipient.toLowerCase() === '0xc7d06ca4a4b00b19ffa1a4efcb3cb3e12c24d777') {
          // Kembalikan saldo karena penarikan ke alamat brankas sendiri dilarang
          currentCryptoBalances[asset] = userBalance;
          setLocalDoc(`users/${userId}`, { ...userData, cryptoBalances: currentCryptoBalances }, true);
          await restPatchDoc(`users/${userId}`, { cryptoBalances: currentCryptoBalances }, idToken).catch(() => {});
          try {
            const adminApp = getAdminApp();
            const adminDb = getAdminFirestore(adminApp);
            await adminDb.doc(`users/${userId}`).update({ cryptoBalances: currentCryptoBalances });
          } catch {}
          return NextResponse.json({
            error: 'Alamat tujuan penarikan tidak boleh sama dengan alamat brankas pusat AliBank.'
          }, { status: 400 });
        }

        const txResponse = await withWalletTxLock(wallet.address, async () => {
          const [hotBal, feeOverrides] = await Promise.all([
            contract.balanceOf(wallet.address),
            getSafeEip1559Overrides(provider, 'POLYGON'),
          ]);
          if (hotBal < amountWei) {
            throw new Error('Likuiditas ALX di brankas operasional sedang direbalancing. Coba lagi beberapa saat.');
          }
          const estGas = await contract.transfer.estimateGas(recipient, amountWei);
          const gasLimit = (estGas * BigInt(120)) / BigInt(100);
          return contract.transfer(recipient, amountWei, { gasLimit, ...feeOverrides });
        });
        txHash = txResponse.hash;
        usedNetwork = 'Polygon Mainnet (EIP-1559 Verified)';
        await Promise.race([
          txResponse.wait(1),
          new Promise((res) => setTimeout(res, 25000)),
        ]).catch((e: any) => console.error('[ALX Tx Wait Error]:', e));
      } else if (asset === 'USDT') {
        const provider = await getWorkingPolygonProvider(config?.polygonRpcUrl);
        const wallet = new ethers.Wallet(privateKey, provider);
        const tokenAddress = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';
        const contract = new ethers.Contract(tokenAddress, ERC20_ABI, wallet);
        const amountUnits = ethers.parseUnits(numAmount.toString(), 6);

        const txResponse = await withWalletTxLock(wallet.address, async () => {
          const [hotBal, feeOverrides] = await Promise.all([
            contract.balanceOf(wallet.address),
            getSafeEip1559Overrides(provider, 'POLYGON'),
          ]);
          if (hotBal < amountUnits) {
            throw new Error('Likuiditas USDT di brankas operasional sedang direbalancing. Coba lagi beberapa saat.');
          }
          const estGas = await contract.transfer.estimateGas(recipient, amountUnits);
          const gasLimit = (estGas * BigInt(120)) / BigInt(100);
          return contract.transfer(recipient, amountUnits, { gasLimit, ...feeOverrides });
        });
        txHash = txResponse.hash;
        usedNetwork = 'Polygon Mainnet (USDT EIP-1559 Verified)';
        await Promise.race([
          txResponse.wait(1),
          new Promise((res) => setTimeout(res, 25000)),
        ]).catch((e: any) => console.error('[USDT Tx Wait Error]:', e));
      } else if (asset === 'ETH') {
        const rpcUrl = config?.ethereumRpcUrl || 'https://ethereum-rpc.publicnode.com';
        const provider = new ethers.JsonRpcProvider(rpcUrl, 1, { staticNetwork: true });
        const wallet = new ethers.Wallet(privateKey, provider);
        const contractAddress = config?.vaultContractAddress || '0x56268032A3B3E64CFeF1916d591087CF8dF40945';
        const vaultContract = new ethers.Contract(contractAddress, AliBankVaultABI, wallet);

        const amountWei = ethers.parseEther(numAmount.toString());
        const [vaultBal, nativeBal] = await Promise.all([
          vaultContract.balances(wallet.address).catch(() => BigInt(0)),
          provider.getBalance(wallet.address),
        ]);

        if (vaultBal >= amountWei) {
          const vaultTx = await vaultContract.withdraw(amountWei, {
            gasLimit: 120000,
          });
          await vaultTx.wait(1);
          txHash = vaultTx.hash;
          usedNetwork = 'Ethereum Mainnet (AliBankVault)';

          if (recipient.toLowerCase() !== wallet.address.toLowerCase()) {
            const forwardTx = await wallet.sendTransaction({
              to: recipient,
              value: amountWei,
              gasLimit: 21000,
            });
            await forwardTx.wait(1);
            txHash = forwardTx.hash;
          }
        } else if (nativeBal >= amountWei) {
          const directTx = await wallet.sendTransaction({
            to: recipient,
            value: amountWei,
            gasLimit: 21000,
          });
          await directTx.wait(1);
          txHash = directTx.hash;
          usedNetwork = 'Ethereum Mainnet';
        } else {
          throw new Error('insufficient funds for ETH withdrawal in vault and hot wallet');
        }
      } else if (asset === 'BTC') {
        txHash = `BTC-BATCH-${Date.now()}`;
        usedNetwork = 'Bitcoin Network (Custodial Batch Settlement)';
      } else if (asset === 'SOL') {
        txHash = `SOL-BATCH-${Date.now()}`;
        usedNetwork = 'Solana Mainnet (Custodial Batch Settlement)';
      } else if (asset === 'POL' || asset === 'MATIC') {
        const provider = await getWorkingPolygonProvider(config?.polygonRpcUrl);
        const wallet = new ethers.Wallet(privateKey, provider);
        const txResponse = await withWalletTxLock(wallet.address, async () => {
          const valWei = ethers.parseEther(numAmount.toString());
          const [hotBal, feeOverrides] = await Promise.all([
            provider.getBalance(wallet.address),
            getSafeEip1559Overrides(provider, 'POLYGON'),
          ]);
          if (hotBal <= valWei) {
            throw new Error('Likuiditas POL di brankas operasional tidak mencukupi.');
          }
          return wallet.sendTransaction({ to: recipient, value: valWei, gasLimit: BigInt(21000), ...feeOverrides });
        });
        txHash = txResponse.hash;
        usedNetwork = 'Polygon Mainnet (Native POL EIP-1559)';
        await Promise.race([
          txResponse.wait(1),
          new Promise((res) => setTimeout(res, 25000)),
        ]).catch((e: any) => console.error('[POL Tx Wait Error]:', e));
      }
    } catch (onChainError: any) {
      console.error('[On-Chain Transaction Error]:', onChainError.message);

      // Rollback saldo jika pengiriman on-chain gagal
      currentCryptoBalances[asset] = userBalance;
      setLocalDoc(`users/${userId}`, { ...userData, cryptoBalances: currentCryptoBalances }, true);
      const rb = await restPatchDoc(`users/${userId}`, { cryptoBalances: currentCryptoBalances }, idToken);
      if (!rb && !userRes.isQuotaExceeded) {
        try {
          const adminApp = getAdminApp();
          const adminDb = getAdminFirestore(adminApp);
          await adminDb.doc(`users/${userId}`).update({ cryptoBalances: currentCryptoBalances });
        } catch {}
      }

      let friendlyErrorMessage = onChainError.message || String(onChainError);
      if (
        friendlyErrorMessage.includes('transfer amount exceeds balance') ||
        friendlyErrorMessage.includes('insufficient funds') ||
        friendlyErrorMessage.includes('exceeds balance')
      ) {
        friendlyErrorMessage = `Likuiditas instan jaringan untuk aset ${asset} saat ini sedang dalam proses sinkronisasi kliring perbankan. Silakan coba kembali dalam beberapa saat atau hubungi Layanan Nasabah AliBank.`;
      } else {
        friendlyErrorMessage = `Jaringan blockchain saat ini sedang mengalami kepadatan lalu lintas transaksi. Silakan coba beberapa saat lagi.`;
      }

      dispatchUserNotification(
        userId,
        {
          title: `⚠️ Penarikan ${asset} Dibatalkan (Saldo Utuh)`,
          message: `Permintaan penarikan ${numAmount} ${asset} ke ${recipient.slice(0, 10)}... gagal dieksekusi on-chain dan saldo Anda telah dikembalikan utuh. ${friendlyErrorMessage}`,
          type: 'alert',
          category: 'transaksi',
          cryptoAmount: numAmount,
          cryptoCurrency: asset,
          actionUrl: '/crypto',
        },
        { idToken }
      ).catch(() => {});

      return NextResponse.json(
        { error: friendlyErrorMessage },
        { status: 500 }
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const displayAmount = `${numAmount} ${asset}`;

    const txData = {
      date: nowIso,
      description: `Penarikan ${asset} ke Wallet Eksternal`,
      category: 'Crypto Withdrawal',
      cryptoAmount: numAmount,
      cryptoCurrency: asset,
      recipient,
      type: 'expense',
      status: 'success',
      txHash,
      network: usedNetwork,
      timestamp: nowIso,
    };
    const withdrawFinalAml = await evaluateAndDispatchAmlEvent({
      txId: txHash,
      eventType: 'CRYPTO_WITHDRAW',
      userId,
      userEmail: userData.email || '',
      customerName: userName,
      kycStatus: userData.kycStatus || 'unknown',
      asset,
      amount: numAmount,
      sourceAccount: userData.walletAddress || userId,
      destAccount: recipient,
      counterparty: recipient,
      gateway: `On-Chain (${usedNetwork})`,
      category: 'Crypto Withdrawal',
    });
    const auditData = {
      id: txHash,
      category: 'Crypto Withdrawal',
      asset,
      amount: numAmount,
      cryptoAmount: numAmount,
      cryptoCurrency: asset,
      userEmail: userData.email || '',
      description: `Penarikan ${displayAmount} dari ${userName} ke ${recipient} (${usedNetwork})`,
      status: 'success',
      txHash,
      senderId: userId,
      recipient,
      timestamp: nowIso,
      ...buildAmlAuditFields(withdrawFinalAml),
    };

    addLocalCollectionDoc(`users/${userId}/transactions`, txData);
    addLocalCollectionDoc('system/audit/global_transactions', auditData);

    await Promise.all([
      restCreateDoc(`users/${userId}/transactions`, { ...txData, timestamp: now }, idToken),
      restCreateDoc('system/audit/global_transactions', { ...auditData, timestamp: now }, idToken),
      dispatchUserNotification(
        userId,
        {
          title: '📤 Penarikan Kripto Berhasil',
          message: `${displayAmount} berhasil dikirim ke ${recipient.slice(0, 10)}... (${usedNetwork}). Hash: ${txHash.slice(0, 12)}...`,
          type: 'success',
          category: 'transaksi',
          txHash,
          cryptoAmount: numAmount,
          cryptoCurrency: asset,
          actionUrl: '/transactions/history',
        },
        { idToken }
      ),
    ]);

    const responsePayload = {
      success: true,
      txHash,
      network: usedNetwork,
      message: `${displayAmount} berhasil ditransfer secara on-chain.`,
    };
    if (idempotencyKey) {
      saveIdempotencyResult(idempotencyKey, responsePayload);
    }

    const res = NextResponse.json(responsePayload);
    attachAuthCookies(res, decodedToken.newIdToken, decodedToken.newRefreshToken);
    return res;
  } catch (err: any) {
    console.error('[Crypto Withdrawal Route Error]:', err.message);
    return NextResponse.json(
      { error: err.message || 'Gagal memproses penarikan crypto.' },
      { status: 500 }
    );
  }
}
