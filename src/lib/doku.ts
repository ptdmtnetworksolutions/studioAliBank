/**
 * DOKU Payment Gateway Client & Cryptographic Signature Engine
 * Berlisensi Bank Indonesia (Kategori 1 - Payment Gateway, Acquirer & Switching)
 * Mitra Resmi: PT DMT Network Solutions
 * 
 * Mendukung:
 * - Virtual Account Seluruh Bank (BSI, BCA, Mandiri, BRI, BNI, Danamon, CIMB, Permata)
 * - QRIS Dinamis Bank Indonesia
 * - SNAP BI Direct Debit (BCA OneKlik, Mandiri Direct Debit, BRI Direct Debit)
 * - Kartu Kredit & Debit Internasional (Visa, Mastercard, JCB)
 */

import crypto from 'crypto';

export interface DokuConfig {
  clientId: string;
  secretKey: string;
  apiKey: string;
  isProduction: boolean;
}

export const DOKU_DEFAULT_CLIENT_ID = 'BRN-0209-1775738330323';

export const DOKU_CONFIG_DEFAULT: DokuConfig = {
  clientId: (process.env.DOKU_CLIENT_ID || DOKU_DEFAULT_CLIENT_ID).trim(),
  secretKey: (process.env.DOKU_SECRET_KEY || '').trim(),
  apiKey: (process.env.DOKU_API_KEY || '').trim(),
  isProduction: process.env.DOKU_IS_PRODUCTION !== 'false'
};

export interface DokuCheckoutRequest {
  orderId: string;
  amount: number;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  callbackUrl?: string;
  autoRedirect?: boolean;
  paymentMethodTypes?: string[];
  cardToken?: string;
  saveCard?: boolean;
}

export interface DokuCheckoutResponse {
  payment: {
    url: string;
    token_id?: string;
  };
  order: {
    invoice_number: string;
    amount: number;
  };
}

/**
 * Generate DOKU HMAC-SHA256 Signature Sesuai Spesifikasi Resmi DOKU v1
 * Digest = Base64(SHA256(rawBody))
 * Component = "Client-Id:{clientId}\nRequest-Id:{requestId}\nRequest-Timestamp:{requestTimestamp}\nRequest-Target:{requestTarget}\nDigest:{digest}"
 * Signature = "HMACSHA256=" + Base64(HMAC-SHA256(secretKey, Component))
 */
export function generateDokuSignature({
  clientId,
  requestId,
  requestTimestamp,
  requestTarget,
  rawBody,
  secretKey
}: {
  clientId: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  rawBody: string;
  secretKey: string;
}): { signature: string; digest: string } {
  // 1. Calculate Digest
  const digest = crypto.createHash('sha256').update(rawBody).digest('base64');

  // 2. Build component string-to-sign
  const component = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${requestTimestamp}\nRequest-Target:${requestTarget}\nDigest:${digest}`;

  // 3. Compute HMAC-SHA256
  const hmac = crypto.createHmac('sha256', secretKey).update(component).digest('base64');
  const signature = `HMACSHA256=${hmac}`;

  return { signature, digest };
}

/**
 * Verifikasi signature webhook yang dikirimkan oleh server DOKU
 */
export function verifyDokuWebhookSignature({
  clientId,
  requestId,
  requestTimestamp,
  requestTarget,
  rawBody,
  incomingSignature,
  secretKey
}: {
  clientId: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  rawBody: string;
  incomingSignature: string;
  secretKey: string;
}): boolean {
  try {
    const { signature } = generateDokuSignature({
      clientId,
      requestId,
      requestTimestamp,
      requestTarget,
      rawBody,
      secretKey
    });

    if (!secretKey || !incomingSignature) return false;
    const cleanIncoming = Buffer.from(incomingSignature.trim(), 'utf8');
    const cleanGenerated = Buffer.from(signature.trim(), 'utf8');
    if (cleanIncoming.length !== cleanGenerated.length) return false;

    return crypto.timingSafeEqual(cleanIncoming, cleanGenerated);
  } catch (err) {
    console.error('[DOKU] Signature verification error:', err);
    return false;
  }
}

/**
 * Membuat transaksi DOKU Checkout Payment Link
 */
/**
 * Helper internal untuk memanggil DOKU Checkout API dengan dukungan opsional payment_method_types.
 */
async function postDokuCheckout(
  req: DokuCheckoutRequest,
  config: DokuConfig,
  paymentMethodTypes?: string[]
): Promise<{ ok: boolean; status: number; json: any }> {
  const baseUrl = config.isProduction
    ? 'https://api.doku.com'
    : 'https://api-sandbox.doku.com';

  const endpoint = '/checkout/v1/payment';
  const requestId = `REQ-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const requestTimestamp = new Date().toISOString().slice(0, 19) + 'Z';

  const paymentSection: Record<string, any> = {
    payment_due_date: 60 // 60 menit
  };
  if (paymentMethodTypes && paymentMethodTypes.length > 0) {
    paymentSection.payment_method_types = paymentMethodTypes;
  }

  const payload = {
    order: {
      amount: Math.round(req.amount),
      invoice_number: req.orderId,
      currency: 'IDR',
      callback_url: req.callbackUrl || 'https://alibank.tarroz.com/crypto/buy?status=success',
      auto_redirect: req.autoRedirect ?? true
    },
    payment: paymentSection,
    customer: {
      id: `CUST-${req.orderId.slice(-6)}`,
      name: req.customerName,
      email: req.customerEmail || 'customer@alibank.id',
      phone: req.customerPhone || '08123456789'
    }
  };

  const rawBody = JSON.stringify(payload);
  const { signature, digest } = generateDokuSignature({
    clientId: config.clientId,
    requestId,
    requestTimestamp,
    requestTarget: endpoint,
    rawBody,
    secretKey: config.secretKey
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Client-Id': config.clientId,
    'Request-Id': requestId,
    'Request-Timestamp': requestTimestamp,
    'Signature': signature,
    'Digest': digest
  };
  if (config.apiKey) {
    headers['Authorization'] = `Bearer ${config.apiKey}`;
  }

  const response = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers,
    body: rawBody,
    cache: 'no-store'
  });

  const json = await response.json();
  return { ok: response.ok, status: response.status, json };
}

/**
 * Buat transaksi DOKU Checkout (Payment Link / Token).
 * Jika filter channel ditolak DOKU, otomatis retry tanpa filter agar semua channel aktif DOKU tampil.
 */
export async function createDokuCheckout(
  req: DokuCheckoutRequest,
  config: DokuConfig = DOKU_CONFIG_DEFAULT
): Promise<{ success: boolean; paymentUrl?: string; error?: string; rawData?: any }> {
  try {
    const resolvedConfig: DokuConfig = {
      clientId: config.clientId || DOKU_CONFIG_DEFAULT.clientId,
      secretKey: config.secretKey || DOKU_CONFIG_DEFAULT.secretKey,
      apiKey: config.apiKey || DOKU_CONFIG_DEFAULT.apiKey,
      isProduction: config.isProduction ?? DOKU_CONFIG_DEFAULT.isProduction
    };

    let res = await postDokuCheckout(req, resolvedConfig, req.paymentMethodTypes);

    if (!res.ok && req.paymentMethodTypes && req.paymentMethodTypes.length > 0) {
      console.warn('[DOKU Checkout] Channel filter fallback retry without payment_method_types:', res.json);
      res = await postDokuCheckout(req, resolvedConfig, undefined);
    }

    if (!res.ok) {
      console.error('[DOKU Checkout Error]', res.json);
      return {
        success: false,
        error: res.json?.error?.message || res.json?.message || `DOKU HTTP Error ${res.status}`,
        rawData: res.json
      };
    }

    const paymentUrl = res.json?.response?.payment?.url || res.json?.payment?.url;
    if (!paymentUrl) {
      return {
        success: false,
        error: 'URL pembayaran DOKU tidak ditemukan dalam respon.',
        rawData: res.json
      };
    }

    return {
      success: true,
      paymentUrl,
      rawData: res.json
    };
  } catch (error: any) {
    console.error('[DOKU Checkout Exception]', error);
    return {
      success: false,
      error: error.message || 'Gagal menghubungi server DOKU.'
    };
  }
}

/**
 * Buat sesi Credit Card Direct Payment Page (`POST /credit-card/v1/payment-page`)
 * untuk alur verifikasi kartu (CVV + OTP 3D-Secure) langsung tanpa menu multi-channel checkout.
 */
export async function createDokuCreditCardPaymentPage(
  req: DokuCheckoutRequest,
  config: DokuConfig = DOKU_CONFIG_DEFAULT
): Promise<{ success: boolean; paymentUrl?: string; error?: string; rawData?: any }> {
  try {
    const resolvedConfig: DokuConfig = {
      clientId: config.clientId || DOKU_CONFIG_DEFAULT.clientId,
      secretKey: config.secretKey || DOKU_CONFIG_DEFAULT.secretKey,
      apiKey: config.apiKey || DOKU_CONFIG_DEFAULT.apiKey,
      isProduction: config.isProduction ?? DOKU_CONFIG_DEFAULT.isProduction
    };

    const baseUrl = resolvedConfig.isProduction
      ? 'https://api.doku.com'
      : 'https://api-sandbox.doku.com';
    const endpoint = '/credit-card/v1/payment-page';
    const buildPayload = (includeCardSection: boolean) => {
      const base: Record<string, any> = {
        order: {
          invoice_number: req.orderId,
          amount: Math.round(req.amount),
          callback_url: req.callbackUrl || 'https://alibank.tarroz.com/crypto/buy?status=success',
          auto_redirect: req.autoRedirect ?? true
        },
        customer: {
          id: req.customerId || `CUST-${req.orderId.slice(-6)}`,
          name: req.customerName,
          email: req.customerEmail || 'customer@alibank.id',
          phone: req.customerPhone || '08123456789'
        }
      };
      if (includeCardSection) {
        const cardSection: Record<string, any> = {
          save: req.saveCard ?? true
        };
        if (req.cardToken) {
          cardSection.token = req.cardToken;
        }
        base.card = cardSection;
      }
      return base;
    };

    const callPaymentPage = async (includeCardSection: boolean) => {
      const reqId = `CC-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const reqTs = new Date().toISOString().slice(0, 19) + 'Z';
      const rawBody = JSON.stringify(buildPayload(includeCardSection));
      const { signature, digest } = generateDokuSignature({
        clientId: resolvedConfig.clientId,
        requestId: reqId,
        requestTimestamp: reqTs,
        requestTarget: endpoint,
        rawBody,
        secretKey: resolvedConfig.secretKey
      });
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Client-Id': resolvedConfig.clientId,
        'Request-Id': reqId,
        'Request-Timestamp': reqTs,
        'Signature': signature,
        'Digest': digest
      };
      if (resolvedConfig.apiKey) {
        headers['Authorization'] = `Bearer ${resolvedConfig.apiKey}`;
      }
      const response = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers,
        body: rawBody,
        cache: 'no-store'
      });
      const json = await response.json();
      return { ok: response.ok, status: response.status, json };
    };

    let result = await callPaymentPage(true);
    if (!result.ok) {
      result = await callPaymentPage(false);
    }
    const json = result.json;

    if (!result.ok) {
      return {
        success: false,
        error: json?.error?.message || json?.message || `Credit Card Page HTTP Error ${result.status}`,
        rawData: json
      };
    }

    const paymentUrl =
      json?.credit_card_payment_page?.url ||
      json?.response?.credit_card_payment_page?.url ||
      json?.payment?.url;

    if (!paymentUrl) {
      return {
        success: false,
        error: 'URL verifikasi kartu tidak ditemukan dalam respon gateway.',
        rawData: json
      };
    }

    return {
      success: true,
      paymentUrl,
      rawData: json
    };
  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Gagal menghubungi gateway verifikasi kartu.'
    };
  }
}

/**
 * Cek status transaksi langsung ke DOKU Orders Status API v1 (`GET /orders/v1/status/{invoiceNumber}`).
 * Signature GET tidak menggunakan komponen Digest.
 */
export async function checkDokuOrderStatus(
  orderId: string,
  config: DokuConfig = DOKU_CONFIG_DEFAULT
): Promise<{
  success: boolean;
  transactionStatus?: string;
  orderNumber?: string;
  amount?: number;
  channelId?: string;
  rawData?: any;
  error?: string;
}> {
  try {
    const resolvedConfig: DokuConfig = {
      clientId: config.clientId || DOKU_CONFIG_DEFAULT.clientId,
      secretKey: config.secretKey || DOKU_CONFIG_DEFAULT.secretKey,
      apiKey: config.apiKey || DOKU_CONFIG_DEFAULT.apiKey,
      isProduction: config.isProduction ?? DOKU_CONFIG_DEFAULT.isProduction
    };

    const baseUrl = resolvedConfig.isProduction
      ? 'https://api.doku.com'
      : 'https://api-sandbox.doku.com';
    const requestTarget = `/orders/v1/status/${encodeURIComponent(orderId)}`;
    const requestId = `STAT-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const requestTimestamp = new Date().toISOString().slice(0, 19) + 'Z';

    const component = `Client-Id:${resolvedConfig.clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${requestTimestamp}\nRequest-Target:${requestTarget}`;
    const hmac = crypto
      .createHmac('sha256', resolvedConfig.secretKey)
      .update(component)
      .digest('base64');

    const headers: Record<string, string> = {
      'Client-Id': resolvedConfig.clientId,
      'Request-Id': requestId,
      'Request-Timestamp': requestTimestamp,
      'Signature': `HMACSHA256=${hmac}`
    };
    if (resolvedConfig.apiKey) {
      headers['Authorization'] = `Bearer ${resolvedConfig.apiKey}`;
    }

    const response = await fetch(`${baseUrl}${requestTarget}`, {
      method: 'GET',
      headers,
      cache: 'no-store'
    });
    const resJson = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: resJson?.error?.message || resJson?.message || `DOKU Status HTTP Error ${response.status}`,
        rawData: resJson
      };
    }

    const txStatus = String(
      resJson?.transaction?.status ||
      resJson?.order?.status ||
      'PENDING'
    ).toUpperCase();

    return {
      success: true,
      transactionStatus: txStatus,
      orderNumber: resJson?.order?.invoice_number || orderId,
      amount: Number(resJson?.order?.amount || 0),
      channelId: resJson?.channel?.id || resJson?.acquirer?.id,
      rawData: resJson
    };
  } catch (error: any) {
    console.error('[DOKU Status Exception]', error);
    return {
      success: false,
      error: error.message || 'Gagal memeriksa status transaksi DOKU.'
    };
  }
}

