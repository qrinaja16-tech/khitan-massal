import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  mapMidtransStatus,
  verifyMidtransWebhookSignature,
} from "@/lib/midtrans";
import { recordActivity } from "@/lib/activity";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      order_id?: string;
      status_code?: string;
      gross_amount?: string;
      signature_key?: string;
      transaction_status?: string;
      fraud_status?: string;
      transaction_id?: string;
    } | null;

    if (
      !body ||
      typeof body.order_id !== "string" ||
      typeof body.status_code !== "string" ||
      typeof body.gross_amount !== "string" ||
      typeof body.signature_key !== "string"
    ) {
      return NextResponse.json(
        { error: "Payload notifikasi Midtrans tidak lengkap." },
        { status: 400 }
      );
    }

    const validSig = verifyMidtransWebhookSignature({
      orderId: body.order_id,
      statusCode: body.status_code,
      grossAmount: body.gross_amount,
      signatureKey: body.signature_key,
    });

    if (!validSig) {
      return NextResponse.json(
        { error: "Signature tidak valid." },
        { status: 403 }
      );
    }

    const existing = await prisma.paymentOrder.findUnique({
      where: { orderId: body.order_id },
      include: { photo: { select: { queueCode: true } } },
    });

    if (!existing) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const grossAmountNum = Number.parseFloat(body.gross_amount);
    if (
      !Number.isFinite(grossAmountNum) ||
      Math.round(grossAmountNum) !== existing.amount
    ) {
      return NextResponse.json(
        { error: "Nominal pembayaran tidak cocok dengan pesanan." },
        { status: 400 }
      );
    }

    const nextStatus = mapMidtransStatus(
      body.transaction_status,
      body.fraud_status
    );

    if (existing.status !== "PAID" && nextStatus !== existing.status) {
      await prisma.paymentOrder.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          midtransTxId: body.transaction_id || existing.midtransTxId,
          ...(nextStatus === "PAID" ? { paidAt: new Date() } : {}),
        },
      });

      if (nextStatus === "PAID") {
        void recordActivity({
          action: "Webhook QRIS Lunas",
          category: "PAYMENT",
          actor: "Midtrans Webhook",
          role: "SYSTEM",
          targetCode: existing.photo.queueCode,
          detail: `Order ${existing.orderId} LUNAS via webhook (Rp ${existing.amount.toLocaleString("id-ID")})`,
          request,
        });
      } else if (nextStatus === "EXPIRED" || nextStatus === "FAILED") {
        void recordActivity({
          action:
            nextStatus === "EXPIRED"
              ? "Webhook QRIS Kedaluwarsa"
              : "Webhook QRIS Dibatalkan",
          category: "PAYMENT",
          actor: "Midtrans Webhook",
          role: "SYSTEM",
          targetCode: existing.photo.queueCode,
          detail: `Order ${existing.orderId} berstatus ${body.transaction_status || nextStatus}`,
          request,
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[MIDTRANS_WEBHOOK_ERROR]", error);
    return NextResponse.json(
      { error: "Gagal memproses webhook." },
      { status: 500 }
    );
  }
}
