import { NextRequest, NextResponse } from 'next/server';
import {
  extractRequestTokens,
  verifyFirebaseToken,
  isAdminIdentity,
} from '@/lib/server-auth';
import { queryLocalCollection } from '@/lib/local-firestore-store';
import {
  evaluateAndDispatchAmlEvent,
  AmlEventType,
} from '@/lib/aml-sentinel-bridge';

export const dynamic = 'force-dynamic';

function inferEventType(category?: string): AmlEventType {
  const c = String(category || '').toLowerCase();
  if (c.includes('withdraw') || c.includes('penarikan')) return 'CRYPTO_WITHDRAW';
  if (c.includes('inflow') || c.includes('deposit')) return 'CRYPTO_DEPOSIT';
  if (c.includes('softpos')) return 'SOFTPOS_INIT';
  if (c.includes('void')) return 'EDC_VOID';
  if (c.includes('edc')) return 'EDC_SETTLED';
  if (c.includes('settlement') || c.includes('checkout') || c.includes('doku')) return 'CHECKOUT_SETTLEMENT';
  if (c.includes('nfc')) return 'NFC_POS_CAPTURE';
  return 'TRANSFER';
}

export async function POST(req: NextRequest) {
  const tokens = extractRequestTokens(req);
  const caller = tokens.idToken ? await verifyFirebaseToken(tokens.idToken, tokens.refreshToken) : null;
  if (!caller || !isAdminIdentity(caller)) {
    return NextResponse.json({ error: 'Akses khusus Administrator AliBank.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const maxItems = Math.min(50, Math.max(1, Number(body?.limit || 25)));

  // Accept real historical rows from admin UI or fallback to local audit store
  const inputLogs: any[] = Array.isArray(body?.logs) && body.logs.length > 0
    ? body.logs
    : queryLocalCollection('system/audit/global_transactions', null, [], [{ field: 'timestamp', dir: 'desc' }], maxItems * 2);

  let scanned = 0;
  let sent = 0;
  let duplicate = 0;
  let skipped = 0;
  let failed = 0;
  let lastTargetUrl: string | null = null;
  const errors: Array<{ txId: string; httpStatus: number | null; error: string }> = [];
  const seenIds = new Set<string>();

  for (const row of inputLogs) {
    if (sent + duplicate >= maxItems) break;
    scanned++;

    const rawId = String(row?.id || row?.txHash || '').trim();
    if (!rawId || seenIds.has(rawId)) {
      skipped++;
      continue;
    }
    seenIds.add(rawId);

    const amountIdr = Math.abs(Number(row?.amountIdr || 0));
    if (!Number.isFinite(amountIdr) || amountIdr <= 0) {
      skipped++;
      continue;
    }

    const res = await evaluateAndDispatchAmlEvent(
      {
        txId: rawId,
        eventType: inferEventType(row?.category),
        userId: String(row?.senderId || row?.userId || row?.userEmail || 'ALIBANK'),
        userEmail: String(row?.userEmail || ''),
        customerName: String(row?.userEmail || row?.senderId || 'Nasabah AliBank'),
        kycStatus: 'verified',
        asset: String(row?.cryptoCurrency || row?.asset || 'IDR'),
        amount: Number(row?.cryptoAmount || amountIdr),
        amountIdr,
        sourceAccount: String(row?.senderId || row?.userEmail || 'ALIBANK-USER'),
        destAccount: String(row?.recipientId || row?.recipient || row?.gateway || 'ALIBANK-CORE'),
        gateway: String(row?.gateway || row?.category || 'AliBank Core'),
        fundingSource: String(row?.description || row?.category || 'Transaksi Riil AliBank').slice(0, 120),
        category: String(row?.category || 'Transfer'),
      },
      { awaitSentinel: true }
    );

    if (res.sentinelTargetUrl) lastTargetUrl = res.sentinelTargetUrl;

    if (res.sentinelSyncStatus === 'SENT') {
      if (res.sentinelDuplicate) duplicate++;
      else sent++;
    } else if (res.sentinelSyncStatus === 'SKIPPED') {
      skipped++;
    } else {
      failed++;
      if (errors.length < 5) {
        errors.push({
          txId: rawId,
          httpStatus: res.sentinelHttpStatus ?? null,
          error: res.sentinelError || 'Gagal kirim ke Sentinel',
        });
      }
      // Stop early on auth failure (401/403)
      if (res.sentinelHttpStatus === 401 || res.sentinelHttpStatus === 403) {
        break;
      }
    }
  }

  return NextResponse.json({
    ok: failed === 0 && (sent > 0 || duplicate > 0),
    scanned,
    sent,
    duplicate,
    skipped,
    failed,
    targetUrl: lastTargetUrl,
    errors,
  });
}
