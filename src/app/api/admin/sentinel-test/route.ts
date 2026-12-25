import { NextRequest, NextResponse } from 'next/server';
import {
  extractRequestTokens,
  verifyFirebaseToken,
  isAdminIdentity,
} from '@/lib/server-auth';
import {
  evaluateAndDispatchAmlEvent,
  getSentinelBridgeConfig,
} from '@/lib/aml-sentinel-bridge';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const tokens = extractRequestTokens(req);
  const caller = tokens.idToken ? await verifyFirebaseToken(tokens.idToken, tokens.refreshToken) : null;
  if (!caller || !isAdminIdentity(caller)) {
    return NextResponse.json({ error: 'Akses khusus Administrator AliBank.' }, { status: 403 });
  }

  const cfg = getSentinelBridgeConfig();
  return NextResponse.json({
    ok: true,
    configured: cfg.configured,
    ingestUrls: cfg.ingestUrls,
    tenantMode: cfg.tenantMode,
    timeoutMs: cfg.timeoutMs,
  });
}

export async function POST(req: NextRequest) {
  const tokens = extractRequestTokens(req);
  const caller = tokens.idToken ? await verifyFirebaseToken(tokens.idToken, tokens.refreshToken) : null;
  if (!caller || !isAdminIdentity(caller)) {
    return NextResponse.json({ error: 'Akses khusus Administrator AliBank.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const amountIdr = Number(body?.amountIdr || 150_000);
  const txId = String(body?.txId || `ALI-SYNC-TEST-${Date.now()}`);
  const cfg = getSentinelBridgeConfig();

  const result = await evaluateAndDispatchAmlEvent(
    {
      txId,
      eventType: 'TRANSFER',
      userId: caller.uid,
      userEmail: caller.email || 'admin@alibank.tarroz.com',
      customerName: 'AliBank Sentinel Connectivity Probe',
      kycStatus: 'verified',
      asset: 'IDR',
      amount: amountIdr,
      amountIdr,
      sourceAccount: 'ALIBANK-CORE-PROBE',
      destAccount: 'SENTINEL-INGEST-CHECK',
      gateway: 'AliBank Core AML Bridge',
      fundingSource: 'Uji Konektivitas Real-Time AliBank -> Tarroz Sentinel',
    },
    { awaitSentinel: true }
  );

  return NextResponse.json({
    ok: result.sentinelSyncStatus === 'SENT',
    txId,
    httpStatus: result.sentinelHttpStatus ?? null,
    targetUrl: result.sentinelTargetUrl ?? null,
    attemptedUrls: cfg.ingestUrls,
    error: result.sentinelError ?? null,
    result,
  });
}
