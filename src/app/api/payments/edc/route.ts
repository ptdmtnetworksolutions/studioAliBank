import { evaluateAndDispatchAmlEvent, buildAmlAuditFields } from '@/lib/aml-sentinel-bridge';
import { NextRequest, NextResponse } from 'next/server';
import { initializeApp, getApps, App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { firebaseConfig } from '@/firebase/config';
import {
  createDokuCheckout,
  createDokuCreditCardPaymentPage,
  checkDokuOrderStatus,
  DOKU_CONFIG_DEFAULT,
  DokuConfig,
} from '@/lib/doku';
import {
  getLocalDoc,
  setLocalDoc,
  addLocalCollectionDoc,
  queryLocalCollection,
} from '@/lib/local-firestore-store';
import {
  extractRequestTokens,
  verifyFirebaseToken,
  attachAuthCookies,
  isAdminIdentity,
} from '@/lib/server-auth';
import { detectCardBin, maskCardNumber } from '@/lib/bin-detector';
import {
  validateLuhnChecksum,
  checkPaymentVelocity,
  checkIdempotency,
  saveIdempotencyResult,
  verifyDeviceAttestation,
  PAYMENT_SECURITY_LIMITS,
} from '@/lib/payment-anomaly-detector';
import { generateEmvCryptogram } from '@/lib/softpos-acquirer';
import {
  DEFAULT_EDC_CONFIG,
  EdcPaymentMode,
  EdcTerminalConfig,
  EdcTransactionRecord,
  generateStanAndRrn,
  getEntryModeLabel,
} from '@/lib/edc-terminal';

export const dynamic = 'force-dynamic';

function getAdminApp(): App | null {
  try {
    if (getApps().length > 0) return getApps()[0];
    return initializeApp({ projectId: firebaseConfig.projectId });
  } catch {
    return null;
  }
}

async function resolveDokuConfig(): Promise<DokuConfig> {
  const config: DokuConfig = { ...DOKU_CONFIG_DEFAULT };
  const localKeys = getLocalDoc('system/api_keys');
  if (localKeys.exists && localKeys.data) {
    const k = localKeys.data;
    if (k.dokuClientId) config.clientId = String(k.dokuClientId);
    if (k.dokuSecretKey) config.secretKey = String(k.dokuSecretKey);
    if (k.dokuApiKey) config.apiKey = String(k.dokuApiKey);
    if (k.dokuIsProduction !== undefined) config.isProduction = Boolean(k.dokuIsProduction);
  }
  try {
    const adminApp = getAdminApp();
    if (adminApp) {
      const db = getFirestore(adminApp);
      const snap = await db.collection('system').doc('api_keys').get();
      if (snap.exists) {
        const k = snap.data();
        if (k?.dokuClientId) config.clientId = String(k.dokuClientId);
        if (k?.dokuSecretKey) config.secretKey = String(k.dokuSecretKey);
        if (k?.dokuApiKey) config.apiKey = String(k.dokuApiKey);
        if (k?.dokuIsProduction !== undefined) config.isProduction = Boolean(k.dokuIsProduction);
      }
    }
  } catch {}
  return config;
}

function getMerchantEdcConfig(merchantUid: string): EdcTerminalConfig {
  const saved = getLocalDoc(`merchants/${merchantUid}/edc_config/terminal`);
  const envMotoEnabled = process.env.ALIBANK_ENABLE_MOTO_MKI === 'true';
  return {
    ...DEFAULT_EDC_CONFIG,
    ...(saved.exists && saved.data ? saved.data : {}),
    allowMotoMki:
      saved.exists && saved.data && typeof saved.data.allowMotoMki === 'boolean'
        ? saved.data.allowMotoMki
        : envMotoEnabled,
  };
}

function saveEdcTransaction(tx: EdcTransactionRecord): void {
  // Pastikan tidak pernah ada raw PAN atau CVV yang tersimpan
  const cleanRecord: EdcTransactionRecord = {
    orderId: tx.orderId,
    invoiceId: tx.invoiceId,
    merchantUid: tx.merchantUid,
    merchantId: tx.merchantId,
    terminalId: tx.terminalId,
    merchantName: tx.merchantName,
    category: tx.category,
    mode: tx.mode,
    entryModeLabel: tx.entryModeLabel,
    amountIdr: tx.amountIdr,
    status: tx.status,
    approvalCode: tx.approvalCode,
    rrn: tx.rrn,
    stan: tx.stan,
    paymentChannel: tx.paymentChannel,
    paymentUrl: tx.paymentUrl,
    maskedPan: tx.maskedPan,
    cardBrand: tx.cardBrand,
    cardBank: tx.cardBank,
    cardType: tx.cardType,
    cardHolder: tx.cardHolder,
    motoReference: tx.motoReference,
    emvAid: tx.emvAid,
    emvArqc: tx.emvArqc,
    attestationVerdict: tx.attestationVerdict,
    acquirerMode: tx.acquirerMode,
    note: tx.note,
    createdAt: tx.createdAt,
    settledAt: tx.settledAt,
    voidedAt: tx.voidedAt,
    batchId: tx.batchId,
  };

  setLocalDoc(`edc_transactions/${tx.orderId}`, cleanRecord, true);
  setLocalDoc(`merchants/${tx.merchantUid}/edc_transactions/${tx.orderId}`, cleanRecord, true);
}

/**
 * GET /api/payments/edc
 * - ?action=status&orderId=EDC-... : Cek status transaksi (termasuk polling DOKU live)
 * - ?action=settlement&date=YYYY-MM-DD : Ringkasan shift/settlement harian + riwayat transaksi
 */
export async function GET(request: NextRequest) {
  try {
    const tokens = extractRequestTokens(request);
    const caller = await verifyFirebaseToken(tokens.idToken, tokens.refreshToken);
    if (!caller) {
      return NextResponse.json({ error: 'Autentikasi merchant diperlukan.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action') || 'settlement';

    if (action === 'status') {
      const orderId = (searchParams.get('orderId') || '').trim();
      if (!orderId) {
        return NextResponse.json({ error: 'orderId wajib diisi.' }, { status: 400 });
      }

      const localTx = getLocalDoc(`edc_transactions/${orderId}`);
      if (!localTx.exists || !localTx.data) {
        return NextResponse.json({ error: 'Transaksi EDC tidak ditemukan.' }, { status: 404 });
      }

      const tx = localTx.data as EdcTransactionRecord;
      if (tx.merchantUid !== caller.uid && !isAdminIdentity(caller)) {
        return NextResponse.json({ error: 'Akses transaksi ditolak.' }, { status: 403 });
      }

      // Jika masih pending / awaiting 3DS, verifikasi langsung ke DOKU Order Status API
      if (tx.status === 'PENDING' || tx.status === 'AWAITING_3DS') {
        const dokuConfig = await resolveDokuConfig();
        const dokuStatus = await checkDokuOrderStatus(orderId, dokuConfig);
        if (dokuStatus.success && String(dokuStatus.transactionStatus || '').toUpperCase() === 'SUCCESS') {
          const { stan, rrn, approvalCode } = generateStanAndRrn();
          const updated: EdcTransactionRecord = {
            ...tx,
            status: 'APPROVED',
            approvalCode: tx.approvalCode || approvalCode,
            rrn: tx.rrn || rrn,
            stan: tx.stan || stan,
            paymentChannel: dokuStatus.channelId || tx.paymentChannel || 'ALIBANK_HOST',
            settledAt: new Date().toISOString(),
          };
          saveEdcTransaction(updated);

          // Sinkronkan status invoice di local store & Firestore
          setLocalDoc(`doku_pending_transactions/${orderId}`, {
            status: 'success',
            settledAt: updated.settledAt,
            paymentChannel: updated.paymentChannel,
          }, true);

          try {
            const adminApp = getAdminApp();
            if (adminApp && tx.invoiceId) {
              const db = getFirestore(adminApp);
              const invSnap = await db
                .collection('merchants')
                .doc(tx.merchantUid)
                .collection('invoices')
                .where('invoiceId', '==', tx.invoiceId)
                .limit(1)
                .get();
              if (!invSnap.empty) {
                await invSnap.docs[0].ref.update({
                  status: 'paid',
                  paidAt: updated.settledAt,
                  approvalCode: updated.approvalCode,
                  paymentChannel: updated.paymentChannel,
                });
              }
            }
          } catch {}

          const edcSettledAml = await evaluateAndDispatchAmlEvent({
            txId: orderId,
            eventType: 'EDC_SETTLED',
            userId: tx.merchantUid || caller.uid,
            userEmail: caller.email || '',
            customerName: tx.merchantName || caller.email || 'Merchant EDC',
            asset: 'IDR',
            amount: tx.amountIdr,
            amountIdr: tx.amountIdr,
            sourceAccount: tx.maskedPan || tx.paymentChannel || 'EDC_CUSTOMER',
            destAccount: tx.merchantUid || caller.uid,
            gateway: `AliBank EDC (${updated.paymentChannel})`,
            txDirection: 'CREDIT',
            category: 'EDC Settlement',
          });
          addLocalCollectionDoc('system/audit/global_transactions', {
            id: orderId,
            category: 'EDC Settlement',
            gateway: `AliBank EDC (${updated.paymentChannel})`,
            status: 'success',
            description: `Settlement EDC ${orderId} Rp ${tx.amountIdr.toLocaleString('id-ID')} (${updated.paymentChannel})`,
            timestamp: updated.settledAt,
            userEmail: caller.email || '',
            ...buildAmlAuditFields(edcSettledAml),
          });

          const res = NextResponse.json({ success: true, transaction: updated });
          attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
          return res;
        }
      }

      const res = NextResponse.json({ success: true, transaction: tx });
      attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
      return res;
    }

    // Default: action === 'settlement'
    const dateParam = (searchParams.get('date') || new Date().toISOString().slice(0, 10)).trim();
    const config = getMerchantEdcConfig(caller.uid);
    const docs = queryLocalCollection(
      `merchants/${caller.uid}/edc_transactions`,
      null,
      [],
      [{ field: 'createdAt', dir: 'desc' }],
      100
    );

    const transactions = docs as EdcTransactionRecord[];
    const todayTxs = transactions.filter((t) => String(t.createdAt || '').startsWith(dateParam));

    const summary = {
      date: dateParam,
      totalApprovedCount: 0,
      totalApprovedIdr: 0,
      totalVoidCount: 0,
      totalVoidIdr: 0,
      totalPendingCount: 0,
      byMode: {
        QRIS: { count: 0, totalIdr: 0 },
        ALL_DOKU: { count: 0, totalIdr: 0 },
        CARD_3DS: { count: 0, totalIdr: 0 },
        SOFTPOS_NFC: { count: 0, totalIdr: 0 },
        MOTO_2DS: { count: 0, totalIdr: 0 },
        MKI: { count: 0, totalIdr: 0 },
      } as Record<EdcPaymentMode, { count: number; totalIdr: number }>,
    };

    for (const tx of todayTxs) {
      if (tx.status === 'APPROVED') {
        summary.totalApprovedCount += 1;
        summary.totalApprovedIdr += Number(tx.amountIdr || 0);
        if (summary.byMode[tx.mode]) {
          summary.byMode[tx.mode].count += 1;
          summary.byMode[tx.mode].totalIdr += Number(tx.amountIdr || 0);
        }
      } else if (tx.status === 'VOIDED') {
        summary.totalVoidCount += 1;
        summary.totalVoidIdr += Number(tx.amountIdr || 0);
      } else if (tx.status === 'PENDING' || tx.status === 'AWAITING_3DS') {
        summary.totalPendingCount += 1;
      }
    }

    const res = NextResponse.json({
      success: true,
      config,
      summary,
      transactions: transactions.slice(0, 30),
    });
    attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
    return res;
  } catch (error: any) {
    console.error('[EDC GET Error]', error);
    return NextResponse.json(
      { error: error.message || 'Gagal memuat data terminal EDC.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/payments/edc
 * Action: 'charge' | 'void' | 'settlement_close' | 'update_config'
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const tokens = extractRequestTokens(request, body);
    const caller = await verifyFirebaseToken(tokens.idToken, tokens.refreshToken);
    if (!caller) {
      return NextResponse.json({ error: 'Autentikasi merchant diperlukan.' }, { status: 401 });
    }

    const action = String(body.action || 'charge');
    const config = getMerchantEdcConfig(caller.uid);

    // 1. UPDATE KONFIGURASI TERMINAL EDC (TID, MID, MOTO/MKI GATE)
    if (action === 'update_config') {
      const nextConfig: EdcTerminalConfig = {
        ...config,
        merchantName:
          typeof body.merchantName === 'string' && body.merchantName.trim()
            ? body.merchantName.trim().slice(0, 64)
            : config.merchantName,
        merchantAddress:
          typeof body.merchantAddress === 'string' && body.merchantAddress.trim()
            ? body.merchantAddress.trim().slice(0, 96)
            : config.merchantAddress,
        terminalId:
          typeof body.terminalId === 'string' && body.terminalId.trim()
            ? body.terminalId.trim().toUpperCase().slice(0, 24)
            : config.terminalId,
        merchantId:
          typeof body.merchantId === 'string' && body.merchantId.trim()
            ? body.merchantId.trim().toUpperCase().slice(0, 32)
            : config.merchantId,
        allowMotoMki:
          typeof body.allowMotoMki === 'boolean' ? body.allowMotoMki : config.allowMotoMki,
        motoMkiMaxAmountIdr:
          typeof body.motoMkiMaxAmountIdr === 'number' && body.motoMkiMaxAmountIdr >= 100_000
            ? Math.min(body.motoMkiMaxAmountIdr, 50_000_000)
            : config.motoMkiMaxAmountIdr,
        updatedAt: new Date().toISOString(),
      };
      setLocalDoc(`merchants/${caller.uid}/edc_config/terminal`, nextConfig, true);
      const res = NextResponse.json({ success: true, config: nextConfig });
      attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
      return res;
    }

    // 2. VOID / PEMBATALAN TRANSAKSI EDC
    if (action === 'void') {
      const orderId = String(body.orderId || '').trim();
      const reason = String(body.reason || 'Merchant Void').trim().slice(0, 120);
      if (!orderId) {
        return NextResponse.json({ error: 'orderId wajib diisi untuk void.' }, { status: 400 });
      }
      const localTx = getLocalDoc(`edc_transactions/${orderId}`);
      if (!localTx.exists || !localTx.data) {
        return NextResponse.json({ error: 'Transaksi tidak ditemukan.' }, { status: 404 });
      }
      const tx = localTx.data as EdcTransactionRecord;
      if (tx.merchantUid !== caller.uid && !isAdminIdentity(caller)) {
        return NextResponse.json({ error: 'Akses void ditolak.' }, { status: 403 });
      }
      if (tx.status === 'VOIDED') {
        return NextResponse.json({ error: 'Transaksi sudah dibatalkan sebelumnya.' }, { status: 400 });
      }

      const voided: EdcTransactionRecord = {
        ...tx,
        status: 'VOIDED',
        voidedAt: new Date().toISOString(),
        note: reason,
      };
      saveEdcTransaction(voided);
      const edcVoidAml = await evaluateAndDispatchAmlEvent({
        txId: `VOID-${orderId}`,
        eventType: 'EDC_VOID',
        userId: caller.uid,
        userEmail: caller.email || '',
        customerName: caller.email || 'Operator EDC',
        asset: 'IDR',
        amount: Math.abs(tx.amountIdr),
        amountIdr: Math.abs(tx.amountIdr),
        sourceAccount: caller.uid,
        destAccount: tx.maskedPan || 'CUSTOMER_REFUND',
        gateway: `AliBank EDC (${tx.mode})`,
        category: 'EDC Void',
      });
      addLocalCollectionDoc('system/audit/global_transactions', {
        id: `VOID-${orderId}`,
        category: 'EDC Void',
        gateway: `AliBank EDC (${tx.mode})`,
        ...buildAmlAuditFields(edcVoidAml),
        amountIdr: -Math.abs(tx.amountIdr),
        status: 'voided',
        reason,
        timestamp: voided.voidedAt,
        userEmail: caller.email,
      });

      const res = NextResponse.json({ success: true, transaction: voided });
      attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
      return res;
    }

    // 3. CLOSE BATCH / SETTLEMENT SHIFT HARIAN
    if (action === 'settlement_close') {
      const today = new Date().toISOString().slice(0, 10);
      const batchId = `BATCH-${today.replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 900))}`;
      const docs = queryLocalCollection(
        `merchants/${caller.uid}/edc_transactions`,
        null,
        [],
        [{ field: 'createdAt', dir: 'desc' }],
        200
      );

      let count = 0;
      let totalIdr = 0;
      for (const d of docs) {
        const tx = d as EdcTransactionRecord;
        if (tx.status === 'APPROVED' && !tx.batchId) {
          count += 1;
          totalIdr += Number(tx.amountIdr || 0);
          saveEdcTransaction({ ...tx, batchId });
        }
      }

      const batchRecord = {
        batchId,
        merchantUid: caller.uid,
        merchantId: config.merchantId,
        terminalId: config.terminalId,
        merchantName: config.merchantName,
        transactionCount: count,
        totalIdr,
        closedAt: new Date().toISOString(),
      };
      setLocalDoc(`merchants/${caller.uid}/edc_batches/${batchId}`, batchRecord, true);

      const res = NextResponse.json({ success: true, batch: batchRecord });
      attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
      return res;
    }

    // 4. CHARGE — PROSES PEMBAYARAN ALL-IN-ONE EDC
    const mode = String(body.mode || 'QRIS').toUpperCase() as EdcPaymentMode;
    const validModes: EdcPaymentMode[] = [
      'QRIS',
      'ALL_DOKU',
      'CARD_3DS',
      'SOFTPOS_NFC',
      'MOTO_2DS',
      'MKI',
    ];
    if (!validModes.includes(mode)) {
      return NextResponse.json({ error: `Mode pembayaran EDC tidak dikenal: ${mode}` }, { status: 400 });
    }

    const amountIdr = Math.round(Number(body.amountIdr || 0));
    if (!Number.isFinite(amountIdr) || amountIdr < 1000 || amountIdr > 500_000_000) {
      return NextResponse.json(
        { error: 'Nominal EDC harus antara Rp 1.000 hingga Rp 500.000.000.' },
        { status: 400 }
      );
    }

    const category = String(body.category || 'Retail').trim().slice(0, 48);
    const customerName = String(body.customerName || 'Pelanggan EDC').trim().slice(0, 64);
    const customerEmail = String(body.customerEmail || caller.email || 'pelanggan@alibank.id').trim();
    const idempotencyKey = String(body.idempotencyKey || '').trim();

    // Idempotency Check
    if (idempotencyKey) {
      const idem = checkIdempotency(`edc:${caller.uid}:${idempotencyKey}`);
      if (idem.isDuplicate && idem.cachedResult) {
        return NextResponse.json(idem.cachedResult);
      }
    }

    // Velocity Rate Limiter
    const vel = checkPaymentVelocity(`edc:${caller.uid}:${mode}`);
    if (!vel.allowed) {
      return NextResponse.json(
        {
          error: `Batas frekuensi transaksi tercapai. Coba lagi dalam ${vel.retryAfterSeconds} detik.`,
        },
        { status: 429 }
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const { stan, rrn } = generateStanAndRrn(nowMs);
    const orderId = `EDC-${mode.replace('_', '')}-${nowMs}-${stan.slice(-4)}`;
    const invoiceId = String(body.invoiceId || orderId);
    const appUrl = 'https://alibank.tarroz.com';
    const callbackUrl = `${appUrl}/merchant/pos?status=callback&orderId=${encodeURIComponent(orderId)}`;
    const dokuConfig = await resolveDokuConfig();

    // --- KANAL A: QRIS DINAMIS & VA / E-WALLET (DOKU CHECKOUT LIVE) ---
    if (mode === 'QRIS' || mode === 'ALL_DOKU') {
      const paymentMethodTypes = mode === 'QRIS' ? ['QRIS'] : undefined;

      const checkoutRes = await createDokuCheckout(
        {
          orderId,
          amount: amountIdr,
          customerName,
          customerEmail,
          callbackUrl,
          paymentMethodTypes,
        },
        dokuConfig
      );

      if (!checkoutRes.success || !checkoutRes.paymentUrl) {
        return NextResponse.json(
          { error: checkoutRes.error || 'Gagal membuat sesi pembayaran AliBank.' },
          { status: 502 }
        );
      }

      const tx: EdcTransactionRecord = {
        orderId,
        invoiceId,
        merchantUid: caller.uid,
        merchantId: config.merchantId,
        terminalId: config.terminalId,
        merchantName: config.merchantName,
        category,
        mode,
        entryModeLabel: getEntryModeLabel(mode),
        amountIdr,
        status: 'PENDING',
        stan,
        rrn,
        paymentChannel: mode === 'QRIS' ? 'QRIS' : 'ALIBANK_CHECKOUT',
        paymentUrl: checkoutRes.paymentUrl,
        acquirerMode: 'LIVE_DOKU',
        createdAt: nowIso,
      };

      saveEdcTransaction(tx);
      setLocalDoc(
        `doku_pending_transactions/${orderId}`,
        {
          orderId,
          invoiceId,
          merchantUid: caller.uid,
          userId: caller.uid,
          amount: amountIdr,
          cryptoAmount: 0,
          cryptoCurrency: 'IDR',
          customerName,
          customerEmail,
          paymentChannel: mode,
          isEdcTransaction: true,
          status: 'pending',
          createdAt: nowIso,
        },
        true
      );

      const responsePayload = { success: true, transaction: tx, paymentUrl: checkoutRes.paymentUrl };
      if (idempotencyKey) saveIdempotencyResult(`edc:${caller.uid}:${idempotencyKey}`, responsePayload);
      const res = NextResponse.json(responsePayload);
      attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
      return res;
    }

    // --- KANAL B: KARTU KREDIT / DEBIT 3DS 2.x (DOKU CREDIT CARD PAYMENT PAGE) ---
    if (mode === 'CARD_3DS') {
      const ccRes = await createDokuCreditCardPaymentPage(
        {
          orderId,
          amount: amountIdr,
          customerName,
          customerEmail,
          callbackUrl,
        },
        dokuConfig
      );

      if (!ccRes.success || !ccRes.paymentUrl) {
        return NextResponse.json(
          { error: ccRes.error || 'Gagal membuka layar verifikasi Kartu 3DS AliBank.' },
          { status: 502 }
        );
      }

      const tx: EdcTransactionRecord = {
        orderId,
        invoiceId,
        merchantUid: caller.uid,
        merchantId: config.merchantId,
        terminalId: config.terminalId,
        merchantName: config.merchantName,
        category,
        mode: 'CARD_3DS',
        entryModeLabel: getEntryModeLabel('CARD_3DS'),
        amountIdr,
        status: 'AWAITING_3DS',
        stan,
        rrn,
        paymentChannel: 'CREDIT_CARD_3DS',
        paymentUrl: ccRes.paymentUrl,
        acquirerMode: 'LIVE_DOKU',
        createdAt: nowIso,
      };

      saveEdcTransaction(tx);
      setLocalDoc(
        `doku_pending_transactions/${orderId}`,
        {
          orderId,
          invoiceId,
          merchantUid: caller.uid,
          userId: caller.uid,
          amount: amountIdr,
          cryptoAmount: 0,
          cryptoCurrency: 'IDR',
          customerName,
          customerEmail,
          paymentChannel: 'CREDIT_CARD_3DS',
          isEdcTransaction: true,
          status: 'pending',
          createdAt: nowIso,
        },
        true
      );

      const responsePayload = { success: true, transaction: tx, paymentUrl: ccRes.paymentUrl };
      if (idempotencyKey) saveIdempotencyResult(`edc:${caller.uid}:${idempotencyKey}`, responsePayload);
      const res = NextResponse.json(responsePayload);
      attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
      return res;
    }

    // --- KANAL C: SOFTPOS NFC, 2DS (MOTO), & MKI (MANUAL KEY-IN) ---
    // Validasi nomor kartu di memori saja — DILARANG menyimpan raw PAN atau CVV ke DB/log!
    const rawCardNumber = String(body.cardNumber || '').replace(/\D/g, '');
    const rawExpiry = String(body.cardExpiry || '').trim();
    const cardHolderName = String(body.cardHolderName || customerName).trim().slice(0, 64);
    const motoReference = String(body.motoReference || '').trim().slice(0, 64);
    const attestationToken = typeof body.attestationToken === 'string' ? body.attestationToken : undefined;

    if (!rawCardNumber || !validateLuhnChecksum(rawCardNumber)) {
      return NextResponse.json(
        { error: 'Nomor kartu tidak valid (gagal verifikasi Luhn Mod-10).' },
        { status: 400 }
      );
    }

    const binInfo = detectCardBin(rawCardNumber);
    const maskedPan = maskCardNumber(rawCardNumber);

    // Validasi khusus SoftPOS NFC
    let attestationVerdict = 'NOT_APPLICABLE';
    if (mode === 'SOFTPOS_NFC') {
      if (amountIdr > PAYMENT_SECURITY_LIMITS.MAX_SOFTPOS_SINGLE_TRANSACTION_IDR) {
        return NextResponse.json(
          {
            error: `Batas maksimal SoftPOS NFC per tap adalah Rp ${PAYMENT_SECURITY_LIMITS.MAX_SOFTPOS_SINGLE_TRANSACTION_IDR.toLocaleString('id-ID')}. Gunakan mode 3DS untuk nominal lebih tinggi.`,
          },
          { status: 400 }
        );
      }
      const att = verifyDeviceAttestation(attestationToken);
      if (!att.isValid) {
        return NextResponse.json(
          { error: att.error || 'Verifikasi integritas perangkat SoftPOS gagal.' },
          { status: 403 }
        );
      }
      attestationVerdict = att.verdict;
    }

    // Validasi khusus 2DS (MOTO) & MKI (Manual Key-In)
    if (mode === 'MOTO_2DS' || mode === 'MKI') {
      if (amountIdr > config.motoMkiMaxAmountIdr) {
        return NextResponse.json(
          {
            error: `Nominal melebihi batas keamanan ${mode === 'MOTO_2DS' ? '2DS (MOTO)' : 'MKI'} terminal (Rp ${config.motoMkiMaxAmountIdr.toLocaleString('id-ID')}). Gunakan 3DS untuk transaksi bernominal besar.`,
          },
          { status: 400 }
        );
      }
      if (mode === 'MOTO_2DS' && !motoReference) {
        return NextResponse.json(
          { error: 'Nomor referensi pesanan telepon/email (MOTO Ref) wajib diisi untuk transaksi 2DS (MOTO).' },
          { status: 400 }
        );
      }
    }

    // Hitung EMV Cryptogram / AID (tanpa menyimpan raw PAN)
    const emvArqc = generateEmvCryptogram(rawCardNumber, amountIdr, nowMs);
    const emvAid =
      binInfo.network === 'GPN'
        ? 'A0000006021010'
        : binInfo.network === 'VISA'
        ? 'A0000000031010'
        : 'A0000000041010';

    // Cek apakah merchant sudah memiliki izin Acquirer MID untuk direct 2DS (MOTO) / MKI non-3DS
    // Jika belum aktif (default aman PCI-DSS), arahkan otomatis ke DOKU Credit Card 3DS Payment Page
    // sehingga kartu tetap dapat diproses secara live & legal tanpa menyimpan CVV/PAN!
    const ccFallback = await createDokuCreditCardPaymentPage(
      {
        orderId,
        amount: amountIdr,
        customerName: cardHolderName,
        customerEmail,
        callbackUrl,
      },
      dokuConfig
    );

    if (!ccFallback.success || !ccFallback.paymentUrl) {
      return NextResponse.json(
        {
          error:
            ccFallback.error ||
            'Gagal menginisialisasi saluran akuisisi kartu AliBank.',
        },
        { status: 502 }
      );
    }

    const tx: EdcTransactionRecord = {
      orderId,
      invoiceId,
      merchantUid: caller.uid,
      merchantId: config.merchantId,
      terminalId: config.terminalId,
      merchantName: config.merchantName,
      category,
      mode,
      entryModeLabel: getEntryModeLabel(mode),
      amountIdr,
      status: 'AWAITING_3DS',
      stan,
      rrn,
      paymentChannel:
        mode === 'SOFTPOS_NFC'
          ? 'ALIBANK_SOFTPOS_NFC'
          : mode === 'MOTO_2DS'
          ? 'ALIBANK_MOTO_2DS'
          : 'ALIBANK_MKI',
      paymentUrl: ccFallback.paymentUrl,
      maskedPan,
      cardBrand: binInfo.network,
      cardBank: binInfo.bank.name,
      cardType: binInfo.cardType,
      cardHolder: cardHolderName,
      motoReference: motoReference || undefined,
      emvAid,
      emvArqc,
      attestationVerdict,
      acquirerMode: config.allowMotoMki ? 'LIVE_DOKU' : 'ACQUIRER_FALLBACK_3DS',
      note:
        (mode === 'MOTO_2DS' || mode === 'MKI') && !config.allowMotoMki
          ? 'Otorisasi diarahkan aman melalui verifikasi 3D-Secure AliBank.'
          : rawExpiry
          ? `Exp: ${rawExpiry.slice(0, 7)}`
          : undefined,
      createdAt: nowIso,
    };

    saveEdcTransaction(tx);
    setLocalDoc(
      `doku_pending_transactions/${orderId}`,
      {
        orderId,
        invoiceId,
        merchantUid: caller.uid,
        userId: caller.uid,
        amount: amountIdr,
        cryptoAmount: 0,
        cryptoCurrency: 'IDR',
        customerName: cardHolderName,
        customerEmail,
        maskedPan,
        bankName: binInfo.bank.name,
        network: binInfo.network,
        paymentChannel: tx.paymentChannel,
        isEdcTransaction: true,
        status: 'pending',
        createdAt: nowIso,
      },
      true
    );

    const responsePayload = {
      success: true,
      transaction: tx,
      paymentUrl: ccFallback.paymentUrl,
      requires3dsChallenge: true,
      pciNotice:
        'Data kartu hanya divalidasi di memori (zero raw PAN/CVV storage). Lanjutkan verifikasi CVV & OTP pada layar AliBank di bawah.',
    };
    if (idempotencyKey) saveIdempotencyResult(`edc:${caller.uid}:${idempotencyKey}`, responsePayload);

    const res = NextResponse.json(responsePayload);
    attachAuthCookies(res, caller.newIdToken, caller.newRefreshToken);
    return res;
  } catch (error: any) {
    console.error('[EDC POST Error]', error);
    return NextResponse.json(
      { error: error.message || 'Terjadi kesalahan saat memproses transaksi EDC.' },
      { status: 500 }
    );
  }
}
