import crypto from "node:crypto";
import { getPublicAppBaseUrl } from "@/lib/participant-url";

function cleanEnv(raw?: string): string {
  if (!raw) return "";
  let s = raw.trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function getPhotoDownloadPrice(): number {
  const raw = cleanEnv(
    process.env.PHOTO_DOWNLOAD_PRICE || process.env.NEXT_PUBLIC_PHOTO_PRICE
  );
  const parsed = Number.parseInt(raw, 10);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return parsed;
  }
  return 10000;
}

export function isMidtransProduction(): boolean {
  const flag = cleanEnv(process.env.MIDTRANS_IS_PRODUCTION).toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  const key = cleanEnv(process.env.MIDTRANS_SERVER_KEY);
  return key.startsWith("Mid-server-") && !key.startsWith("SB-");
}

export function getMidtransMerchantId(): string | null {
  const id = cleanEnv(process.env.MIDTRANS_MERCHANT_ID);
  return id || null;
}

function getMidtransApiBase(): string {
  return isMidtransProduction()
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
}

function getMidtransServerKey(): string {
  const key = cleanEnv(process.env.MIDTRANS_SERVER_KEY);
  if (!key) {
    throw new Error("MIDTRANS_KEY_MISSING");
  }
  return key;
}

function getWebhookOverrideUrl(): string | null {
  const base = getPublicAppBaseUrl();
  if (!base.startsWith("https://")) return null;
  return `${base}/api/payments/webhook`;
}

function getAuthHeader(): string {
  const serverKey = getMidtransServerKey();
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

export interface MidtransQrisChargeResult {
  orderId: string;
  transactionId: string | null;
  grossAmount: number;
  qrUrl: string | null;
  qrString: string | null;
  expiryTime: Date | null;
  expiryTimeRaw: string | null;
  transactionStatus: string;
}

interface MidtransChargeResponse {
  status_code?: string;
  status_message?: string;
  transaction_id?: string;
  transaction_status?: string;
  order_id?: string;
  expiry_time?: string;
  qr_string?: string;
  actions?: Array<{
    name?: string;
    method?: string;
    url?: string;
  }>;
}

function parseMidtransExpiry(raw?: string): Date | null {
  if (!raw) return null;
  const isoLike = raw.includes("T") ? raw : `${raw.replace(" ", "T")}+07:00`;
  const d = new Date(isoLike);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Membuat transaksi QRIS langsung via Midtrans Core API (/v2/charge).
 * Hanya berjalan di server menggunakan MIDTRANS_SERVER_KEY.
 */
export async function createMidtransQrisCharge(params: {
  orderId: string;
  grossAmount: number;
  photoId: string;
  itemName: string;
}): Promise<MidtransQrisChargeResult> {
  const safeName = params.itemName.slice(0, 50);
  const endpoint = `${getMidtransApiBase()}/v2/charge`;

  const attemptPayloads: Array<Record<string, unknown>> = [
    {
      payment_type: "qris",
      transaction_details: {
        order_id: params.orderId,
        gross_amount: params.grossAmount,
      },
      item_details: [
        {
          id: params.photoId.slice(0, 50),
          price: params.grossAmount,
          quantity: 1,
          name: safeName,
        },
      ],
      custom_expiry: {
        expiry_duration: 15,
        unit: "minute",
      },
    },
    {
      payment_type: "qris",
      qris: { acquirer: "gopay" },
      transaction_details: {
        order_id: params.orderId,
        gross_amount: params.grossAmount,
      },
      item_details: [
        {
          id: params.photoId.slice(0, 50),
          price: params.grossAmount,
          quantity: 1,
          name: safeName,
        },
      ],
      custom_expiry: {
        expiry_duration: 15,
        unit: "minute",
      },
    },
  ];

  let lastHttpStatus = 500;
  let lastCode = "500";
  let lastMessage = "";

  const webhookOverrideUrl = getWebhookOverrideUrl();
  const requestHeaders: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: getAuthHeader(),
    ...(webhookOverrideUrl
      ? { "X-Override-Notification": webhookOverrideUrl }
      : {}),
  };

  for (const payload of attemptPayloads) {
    const coreRes = await fetch(endpoint, {
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify(payload),
      cache: "no-store",
    });

    const coreData = (await coreRes
      .json()
      .catch(() => ({}))) as MidtransChargeResponse;
    const code = String(coreData.status_code || coreRes.status);
    lastHttpStatus = coreRes.status;
    lastCode = code;
    lastMessage = coreData.status_message || "";

    const qrAction =
      coreData.actions?.find((a) => a.name === "generate-qr-code") ||
      coreData.actions?.find((a) => a.name === "generate-qr-code-v2");

    const qrUrl = qrAction?.url || null;
    const qrString = coreData.qr_string || null;

    if (
      coreRes.ok &&
      (code === "201" || code === "200") &&
      (qrUrl || qrString)
    ) {
      return {
        orderId: coreData.order_id || params.orderId,
        transactionId: coreData.transaction_id || null,
        grossAmount: params.grossAmount,
        qrUrl,
        qrString,
        expiryTime:
          parseMidtransExpiry(coreData.expiry_time) ??
          new Date(Date.now() + 15 * 60 * 1000),
        expiryTimeRaw: coreData.expiry_time || null,
        transactionStatus: coreData.transaction_status || "pending",
      };
    }

    // Jika bukan 402 (misal 401/400/500), langsung hentikan retry acquirer
    if (coreRes.status !== 402 && code !== "402") {
      break;
    }
  }

  console.error("[MIDTRANS_CORE_QRIS_FAILED]", {
    orderId: params.orderId,
    merchantId: getMidtransMerchantId(),
    httpStatus: lastHttpStatus,
    statusCode: lastCode,
    statusMessage: lastMessage,
    isProd: isMidtransProduction(),
  });

  if (lastHttpStatus === 401 || lastCode === "401") {
    throw new Error("MIDTRANS_HTTP_401");
  }
  if (lastHttpStatus === 402 || lastCode === "402") {
    throw new Error("MIDTRANS_QRIS_INACTIVE");
  }
  throw new Error(`MIDTRANS_HTTP_${lastCode}`);
}

export type MappedPaymentStatus = "PENDING" | "PAID" | "EXPIRED" | "FAILED";

export function mapMidtransStatus(
  transactionStatus?: string,
  fraudStatus?: string
): MappedPaymentStatus {
  const tx = (transactionStatus || "").toLowerCase();
  const fraud = (fraudStatus || "").toLowerCase();

  if (tx === "settlement") return "PAID";
  if (tx === "capture") {
    return fraud === "challenge" ? "PENDING" : "PAID";
  }
  if (tx === "expire") return "EXPIRED";
  if (tx === "cancel" || tx === "deny" || tx === "failure") return "FAILED";
  return "PENDING";
}

export async function getMidtransTransactionStatus(orderId: string): Promise<{
  status: MappedPaymentStatus;
  transactionId: string | null;
  rawStatus: string;
}> {
  const res = await fetch(
    `${getMidtransApiBase()}/v2/${encodeURIComponent(orderId)}/status`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: getAuthHeader(),
      },
      cache: "no-store",
    }
  );

  const data = (await res.json().catch(() => ({}))) as {
    status_code?: string;
    transaction_status?: string;
    fraud_status?: string;
    transaction_id?: string;
  };

  if (String(data.status_code) === "404") {
    return {
      status: "PENDING",
      transactionId: null,
      rawStatus: "pending",
    };
  }

  return {
    status: mapMidtransStatus(data.transaction_status, data.fraud_status),
    transactionId: data.transaction_id || null,
    rawStatus: data.transaction_status || "unknown",
  };
}

export function verifyMidtransWebhookSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
}): boolean {
  try {
    const serverKey = getMidtransServerKey();
    const expected = crypto
      .createHash("sha512")
      .update(
        `${params.orderId}${params.statusCode}${params.grossAmount}${serverKey}`
      )
      .digest("hex");

    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(params.signatureKey.trim().toLowerCase(), "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
