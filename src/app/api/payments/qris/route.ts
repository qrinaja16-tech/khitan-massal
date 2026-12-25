import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createMidtransQrisCharge } from "@/lib/midtrans";
import { getAppSettings } from "@/lib/settings";
import { getCustomPriceMap, normalizePriceKey } from "@/lib/custom-prices";
import { recordActivity } from "@/lib/activity";

const createQrisSchema = z.object({
  photoId: z.string().trim().min(5).max(64),
  selectedCount: z.number().int().min(1).max(10).optional(),
  isAllBundle: z.boolean().optional(),
});

const RATE_LIMIT_MAX = 15;
const RATE_LIMIT_WINDOW_MS = 60_000;
const chargeAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  if (chargeAttempts.size > 500) {
    for (const [k, v] of chargeAttempts.entries()) {
      if (v.resetAt <= now) chargeAttempts.delete(k);
    }
  }
  const entry = chargeAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    chargeAttempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) return false;
  entry.count += 1;
  return true;
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan QRIS. Tunggu 1 menit lalu coba lagi." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = createQrisSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "ID foto tidak valid." },
        { status: 400 }
      );
    }

    const [photo, settings] = await Promise.all([
      prisma.photo.findUnique({
        where: { id: parsed.data.photoId },
        select: {
          id: true,
          queueCode: true,
          participantName: true,
          isPublished: true,
        },
      }),
      getAppSettings(),
    ]);

    if (!photo) {
      return NextResponse.json(
        { error: "Foto tidak ditemukan." },
        { status: 404 }
      );
    }

    const selectedCount = parsed.data.selectedCount;
    const isAllBundle = Boolean(parsed.data.isAllBundle);
    const customPrices = await getCustomPriceMap();
    const customEntry = customPrices[normalizePriceKey(photo)];
    const singleUnit =
      customEntry?.singlePrice !== undefined
        ? customEntry.singlePrice
        : settings.effectivePhotoPrice;
    const bundleUnit =
      customEntry?.bundlePrice !== undefined
        ? customEntry.bundlePrice
        : settings.effectivePhotoPrice >= 8000
          ? 25000
          : settings.effectivePhotoPrice * 4;

    const amount =
      singleUnit <= 0 && !isAllBundle
        ? 0
        : bundleUnit <= 0 && isAllBundle
          ? 0
          : selectedCount
            ? isAllBundle || selectedCount >= 4
              ? bundleUnit
              : selectedCount * singleUnit
            : singleUnit;
    if (amount <= 0) {
      return NextResponse.json(
        {
          free: true,
          amount: 0,
          downloadUrl: `/api/photos/${photo.id}/download`,
          photoCode: photo.queueCode,
          participantName: photo.participantName,
        },
        { status: 200 }
      );
    }

    const randomSuffix = crypto.randomBytes(4).toString("hex").toUpperCase();
    const orderId = `L26-${photo.queueCode}-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`;
    const downloadToken = crypto.randomBytes(24).toString("hex");
    const itemName = selectedCount
      ? `${isAllBundle || selectedCount >= 4 ? `Paket ${selectedCount} Foto HD` : `${selectedCount} Foto HD`}${
          photo.participantName ? ` ${photo.participantName}` : ` #${photo.queueCode}`
        }`
      : `Foto HD #${photo.queueCode}${
          photo.participantName ? ` ${photo.participantName}` : ""
        }`;

    const charge = await createMidtransQrisCharge({
      orderId,
      grossAmount: amount,
      photoId: photo.id,
      itemName,
    });

    await prisma.paymentOrder.create({
      data: {
        orderId: charge.orderId,
        photoId: photo.id,
        amount,
        status: "PENDING",
        qrString: charge.qrString,
        qrUrl: charge.qrUrl,
        midtransTxId: charge.transactionId,
        downloadToken,
        expiresAt: charge.expiryTime,
      },
    });

    void recordActivity({
      action: "Buat QRIS Pembayaran",
      category: "PAYMENT",
      actor: "Pengunjung Publik",
      role: "USER",
      targetCode: photo.queueCode,
      detail: `Order ${charge.orderId} • Rp ${amount.toLocaleString("id-ID")} untuk #${photo.queueCode}`,
      request,
    });

    return NextResponse.json(
      {
        orderId: charge.orderId,
        transactionId: charge.transactionId,
        amount,
        status: "PENDING",
        qrUrl: charge.qrUrl,
        qrString: charge.qrString,
        expiryTime: charge.expiryTimeRaw,
        expiresAt: charge.expiryTime?.toISOString() ?? null,
        photoCode: photo.queueCode,
        participantName: photo.participantName,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[PAYMENT_QRIS_CREATE_ERROR]", error);
    const code = error instanceof Error ? error.message : "UNKNOWN";
    const msg =
      code === "MIDTRANS_KEY_MISSING"
        ? "MIDTRANS_SERVER_KEY belum terpasang di Environment Variables server."
        : code === "MIDTRANS_HTTP_401"
          ? "Autentikasi Midtrans ditolak (401). Periksa MIDTRANS_SERVER_KEY & MIDTRANS_IS_PRODUCTION di environment server."
          : code === "MIDTRANS_QRIS_INACTIVE"
            ? "Kanal Core API QRIS belum aktif pada akun Midtrans merchant ini (kode 402)."
            : `Gagal membuat kode QRIS Midtrans (${code}). Silakan coba beberapa saat lagi.`;
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
