/**
 * AliBank All-in-One Android EDC & SoftPOS Engine
 * Mendukung: QRIS Dinamis, VA/E-Wallet (DOKU), 3DS 2.x, SoftPOS NFC, 2DS (MOTO), dan MKI.
 * Kepatuhan PCI-DSS: DILARANG menyimpan atau mencatat raw PAN maupun CVV ke database/log.
 */

export type EdcPaymentMode =
  | 'QRIS'
  | 'ALL_DOKU'
  | 'CARD_3DS'
  | 'SOFTPOS_NFC'
  | 'MOTO_2DS'
  | 'MKI';

export type EdcTransactionStatus =
  | 'PENDING'
  | 'AWAITING_3DS'
  | 'APPROVED'
  | 'DECLINED'
  | 'VOIDED';

export interface EdcTerminalConfig {
  merchantId: string;
  terminalId: string;
  merchantName: string;
  merchantAddress: string;
  acquirerName: string;
  allowMotoMki: boolean;
  motoMkiMaxAmountIdr: number;
  updatedAt?: string;
}

export const DEFAULT_EDC_CONFIG: EdcTerminalConfig = {
  merchantId: 'DMT-ALIBANK-8829013',
  terminalId: 'ALX-EDC-01',
  merchantName: 'PT DMT NETWORK SOLUTIONS (ALIBANK)',
  merchantAddress: 'Tasikmalaya, Jawa Barat, Indonesia',
  acquirerName: 'ALIBANK ACQUIRER NETWORK',
  allowMotoMki: false,
  motoMkiMaxAmountIdr: 10_000_000,
};

export interface EdcTransactionRecord {
  orderId: string;
  invoiceId: string;
  merchantUid: string;
  merchantId: string;
  terminalId: string;
  merchantName: string;
  category: string;
  mode: EdcPaymentMode;
  entryModeLabel: string;
  amountIdr: number;
  status: EdcTransactionStatus;
  approvalCode?: string;
  rrn?: string;
  stan?: string;
  paymentChannel?: string;
  paymentUrl?: string;
  maskedPan?: string;
  cardBrand?: string;
  cardBank?: string;
  cardType?: string;
  cardHolder?: string;
  motoReference?: string;
  emvAid?: string;
  emvArqc?: string;
  attestationVerdict?: string;
  acquirerMode?: 'LIVE_DOKU' | 'LIVE_PAYPAL_DIRECT' | 'ACQUIRER_FALLBACK_3DS' | 'SOFTPOS_TOKEN';
  note?: string;
  createdAt: string;
  settledAt?: string;
  voidedAt?: string;
  batchId?: string;
}

export function getEntryModeLabel(mode: EdcPaymentMode): string {
  switch (mode) {
    case 'QRIS':
      return 'QRIS DINAMIS';
    case 'ALL_DOKU':
      return 'VA / E-WALLET';
    case 'CARD_3DS':
      return 'KARTU 3DS 2.x';
    case 'SOFTPOS_NFC':
      return 'CLESS / SOFTPOS NFC';
    case 'MOTO_2DS':
      return '2DS (MOTO)';
    case 'MKI':
      return 'MKI (MANUAL KEY-IN)';
    default:
      return 'EDC TERMINAL';
  }
}

export function generateStanAndRrn(nowMs: number = Date.now()): {
  stan: string;
  rrn: string;
  approvalCode: string;
} {
  const d = new Date(nowMs);
  const stan = String(Math.floor(100000 + Math.random() * 900000));
  const yy = d.getFullYear().toString().slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const rrn = `${yy}${mm}${dd}${stan}`;
  const approvalCode = String(Math.floor(100000 + Math.random() * 900000));
  return { stan, rrn, approvalCode };
}

export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount || 0).toLocaleString('id-ID')}`;
}

/**
 * Format struk thermal ESC/POS (lebar 32 karakter untuk kertas 58mm)
 */
export function formatThermalReceiptText(
  tx: EdcTransactionRecord,
  config: EdcTerminalConfig = DEFAULT_EDC_CONFIG
): string {
  const sep = '--------------------------------';
  const dt = new Date(tx.settledAt || tx.createdAt);
  const dateStr = dt.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeStr = dt.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const lines: string[] = [
    '          ALIBANK EDC',
    (tx.merchantName || config.merchantName).slice(0, 32),
    (config.merchantAddress || '').slice(0, 32),
    sep,
    `MID : ${tx.merchantId || config.merchantId}`,
    `TID : ${tx.terminalId || config.terminalId}`,
    `TGL : ${dateStr} ${timeStr}`,
    `REF : ${tx.orderId}`,
    sep,
    `MODE  : ${tx.entryModeLabel}`,
    `STATUS: ${tx.status}`,
  ];

  if (tx.maskedPan) {
    lines.push(`KARTU : ${tx.maskedPan}`);
  }
  if (tx.cardBrand || tx.cardBank) {
    lines.push(`BANK  : ${[tx.cardBank, tx.cardBrand].filter(Boolean).join(' / ').slice(0, 24)}`);
  }
  if (tx.approvalCode) {
    lines.push(`APPR  : ${tx.approvalCode}`);
  }
  if (tx.rrn) {
    lines.push(`RRN   : ${tx.rrn}`);
  }
  if (tx.stan) {
    lines.push(`TRACE : ${tx.stan}`);
  }
  if (tx.emvAid) {
    lines.push(`AID   : ${tx.emvAid}`);
  }
  if (tx.emvArqc) {
    lines.push(`ARQC  : ${tx.emvArqc}`);
  }
  if (tx.motoReference) {
    lines.push(`MOTO  : ${tx.motoReference.slice(0, 24)}`);
  }

  lines.push(
    sep,
    `TOTAL : ${formatRupiah(tx.amountIdr)}`,
    sep,
    tx.status === 'VOIDED'
      ? '   *** TRANSAKSI DIBATALKAN ***'
      : '   *** TRANSAKSI BERHASIL ***',
    '  SIMPAN STRUK INI SEBAGAI BUKTI',
    '     PEMBAYARAN YANG SAH',
    '   Powered by AliBank Terminal',
    '',
    ''
  );

  return lines.join('\n');
}

/**
 * Format HTML struk untuk Android PrintManager atau Browser Print
 */
export function formatHtmlReceipt(
  tx: EdcTransactionRecord,
  config: EdcTerminalConfig = DEFAULT_EDC_CONFIG
): string {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const dt = new Date(tx.settledAt || tx.createdAt).toLocaleString('id-ID');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Struk EDC ${esc(tx.orderId)}</title>
<style>
  body { font-family: 'Courier New', monospace; width: 280px; margin: 0 auto; padding: 12px; color: #111; font-size: 12px; }
  h2, p { margin: 2px 0; text-align: center; }
  hr { border: none; border-top: 1px dashed #333; margin: 8px 0; }
  .row { display: flex; justify-content: space-between; margin: 3px 0; gap: 8px; }
  .total { font-size: 15px; font-weight: bold; }
  .badge { text-align: center; font-weight: bold; padding: 4px; border: 1px solid #111; margin: 8px 0; }
</style>
</head>
<body>
  <h2>ALIBANK EDC</h2>
  <p><strong>${esc(tx.merchantName || config.merchantName)}</strong></p>
  <p>${esc(config.merchantAddress)}</p>
  <hr />
  <div class="row"><span>MID</span><span>${esc(tx.merchantId || config.merchantId)}</span></div>
  <div class="row"><span>TID</span><span>${esc(tx.terminalId || config.terminalId)}</span></div>
  <div class="row"><span>Tanggal</span><span>${esc(dt)}</span></div>
  <div class="row"><span>Order ID</span><span>${esc(tx.orderId)}</span></div>
  <hr />
  <div class="row"><span>Metode</span><span>${esc(tx.entryModeLabel)}</span></div>
  <div class="row"><span>Kategori</span><span>${esc(tx.category)}</span></div>
  ${tx.maskedPan ? `<div class="row"><span>Kartu</span><span>${esc(tx.maskedPan)}</span></div>` : ''}
  ${tx.cardBank ? `<div class="row"><span>Penerbit</span><span>${esc(tx.cardBank)} (${esc(tx.cardBrand || '')})</span></div>` : ''}
  ${tx.approvalCode ? `<div class="row"><span>Approval</span><span>${esc(tx.approvalCode)}</span></div>` : ''}
  ${tx.rrn ? `<div class="row"><span>RRN</span><span>${esc(tx.rrn)}</span></div>` : ''}
  ${tx.emvAid ? `<div class="row"><span>EMV AID</span><span>${esc(tx.emvAid)}</span></div>` : ''}
  <hr />
  <div class="row total"><span>TOTAL</span><span>${esc(formatRupiah(tx.amountIdr))}</span></div>
  <div class="badge">${esc(tx.status)}</div>
  <p>Simpan struk ini sebagai bukti sah.</p>
  <p>Powered by AliBank Terminal</p>
</body>
</html>`;
}
