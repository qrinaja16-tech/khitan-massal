import crypto from "node:crypto";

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

function getMidtransApiBase(): string {
  return isMidtransProduction()
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
}

function getMidtransSnapBase(): string {
  return isMidtransProduction()
    ? "https://app.midtrans.com"
    : "https://app.sandbox.midtrans.com";
}

function getMidtransServerKey(): string {
  const key = cleanEnv(process.env.MIDTRANS_SERVER_KEY);
  if (!key) {
    throw new Error("MIDTRANS_KEY_MISSING");
  }
  return key;
}

function getAuthHeader(): string {
  const serverKey = getMidtransServerKey();
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

export interface MidtransQrisChargeResult {
  mode: "core" | "snap";
  orderId: string;
  transactionId: string | null;
  grossAmount: number;
  qrString: string | null;
  qrUrl: string | null;
  snapToken: string | null;
  redirectUrl: string | null;
  expiryTime: Date | null;
}

interface MidtransChargeResponse {
  status_code?: string;
  status_message?: string;
  transaction_id?: string;
  order_id?: string;
  expiry_time?: string;
  qr_string?: string;
  actions?: Array<{
    name?: string;
    method?: string;
    url?: string;
  }>;
}

interface MidtransSnapResponse {
  token?: string;
  redirect_url?: string;
  error_messages?: string[];
}

function parseMidtransExpiry(raw?: string): Date | null {
  if (!raw) return null;
  const isoLike = raw.includes("T") ? raw : `${raw.replace(" ", "T")}+07:00`;
  const d = new Date(isoLike);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Membuat transaksi QRIS Midtrans:
 * 1) Menggunakan Midtrans Snap QRIS (enabled_payments: ["other_qris"]) yang aktif di akun merchant
 *    untuk di-embed langsung di layar via snap.embed().
 * 2) Bila Core API QRIS diaktifkan (MIDTRANS_USE_CORE_API="true"), otomatis memakai Core API /v2/charge.
 */
export async function createMidtransQrisCharge(params: {
  orderId: string;
  grossAmount: number;
  photoId: string;
  itemName: string;
}): Promise<MidtransQrisChargeResult> {
  const safeName = params.itemName.slice(0, 50);
  const useCoreFirst =
    cleanEnv(process.env.MIDTRANS_USE_CORE_API).toLowerCase() === "true";

  if (useCoreFirst) {
    const coreRes = await fetch(`${getMidtransApiBase()}/v2/charge`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: getAuthHeader(),
      },
      body: JSON.stringify({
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
      }),
      cache: "no-store",
    });

    const coreData = (await coreRes
      .json()
      .catch(() => ({}))) as MidtransChargeResponse;
    const code = String(coreData.status_code || coreRes.status);
    if (
      coreRes.ok &&
      (code === "201" || code === "200") &&
      (coreData.qr_string || coreData.actions?.length)
    ) {
      const qrAction = coreData.actions?.find(
        (a) =>
          a.name === "generate-qr-code" || a.name === "generate-qr-code-v2"
      );
      return {
        mode: "core",
        orderId: coreData.order_id || params.orderId,
        transactionId: coreData.transaction_id || null,
        grossAmount: params.grossAmount,
        qrString: coreData.qr_string || null,
        qrUrl: qrAction?.url || null,
        snapToken: null,
        redirectUrl: null,
        expiryTime:
          parseMidtransExpiry(coreData.expiry_time) ??
          new Date(Date.now() + 15 * 60 * 1000),
      };
    }
  }

  // Midtrans Snap QRIS (di-embed langsung ke dalam modal pada layar)
  const snapRes = await fetch(
    `${getMidtransSnapBase()}/snap/v1/transactions`,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: getAuthHeader(),
      },
      body: JSON.stringify({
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
        enabled_payments: ["other_qris"],
        expiry: {
          duration: 15,
          unit: "minutes",
        },
      }),
      cache: "no-store",
    }
  );

  const snapData = (await snapRes
    .json()
    .catch(() => ({}))) as MidtransSnapResponse;

  if (snapRes.ok && snapData.token) {
    return {
      mode: "snap",
      orderId: params.orderId,
      transactionId: null,
      grossAmount: params.grossAmount,
      qrString: null,
      qrUrl: snapData.redirect_url || null,
      snapToken: snapData.token,
      redirectUrl: snapData.redirect_url || null,
      expiryTime: new Date(Date.now() + 15 * 60 * 1000),
    };
  }

  console.error("[MIDTRANS_SNAP_QRIS_FAILED]", {
    orderId: params.orderId,
    httpStatus: snapRes.status,
    isProd: isMidtransProduction(),
    errors: snapData.error_messages,
  });
  throw new Error(`MIDTRANS_HTTP_${snapRes.status}`);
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

  // Snap transaction sebelum user membuka/scan masih 404 di /v2/status -> tetap PENDING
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
