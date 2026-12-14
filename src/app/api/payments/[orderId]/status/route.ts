import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMidtransTransactionStatus } from "@/lib/midtrans";
import { recordActivity } from "@/lib/activity";

const ORDER_ID_REGEX = /^[A-Za-z0-9_-]{6,80}$/;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    if (!orderId || !ORDER_ID_REGEX.test(orderId)) {
      return NextResponse.json(
        { error: "Order ID tidak valid." },
        { status: 400 }
      );
    }

    const order = await prisma.paymentOrder.findUnique({
      where: { orderId },
      include: {
        photo: {
          select: { id: true, queueCode: true, participantName: true },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }

    if (order.status === "PAID") {
      return NextResponse.json({
        orderId: order.orderId,
        status: "PAID",
        amount: order.amount,
        paidAt: order.paidAt?.toISOString() ?? null,
        downloadToken: order.downloadToken,
        downloadUrl: `/api/photos/${order.photoId}/download?token=${encodeURIComponent(
          order.downloadToken
        )}`,
      });
    }

    if (order.status === "PENDING") {
      try {
        const live = await getMidtransTransactionStatus(order.orderId);
        if (live.status !== "PENDING") {
          const updated = await prisma.paymentOrder.update({
            where: { id: order.id },
            data: {
              status: live.status,
              midtransTxId: live.transactionId || order.midtransTxId,
              ...(live.status === "PAID" ? { paidAt: new Date() } : {}),
            },
          });

          if (live.status === "PAID") {
            void recordActivity({
              action: "Pembayaran QRIS Lunas",
              category: "PAYMENT",
              actor: "Pengunjung Publik",
              role: "USER",
              targetCode: order.photo.queueCode,
              detail: `Order ${order.orderId} LUNAS (Rp ${order.amount.toLocaleString("id-ID")}) untuk #${order.photo.queueCode}`,
              request,
            });

            return NextResponse.json({
              orderId: updated.orderId,
              status: "PAID",
              amount: updated.amount,
              paidAt: updated.paidAt?.toISOString() ?? null,
              downloadToken: updated.downloadToken,
              downloadUrl: `/api/photos/${updated.photoId}/download?token=${encodeURIComponent(
                updated.downloadToken
              )}`,
            });
          }

          return NextResponse.json({
            orderId: updated.orderId,
            status: updated.status,
            rawStatus: live.rawStatus,
            amount: updated.amount,
            expiresAt: updated.expiresAt?.toISOString() ?? null,
          });
        }
      } catch (err) {
        console.error("[MIDTRANS_STATUS_POLL_ERROR]", err);
      }

      // Cek kadaluarsa lokal bila melewati expiresAt
      if (order.expiresAt && order.expiresAt.getTime() < Date.now()) {
        await prisma.paymentOrder.update({
          where: { id: order.id },
          data: { status: "EXPIRED" },
        });
        return NextResponse.json({
          orderId: order.orderId,
          status: "EXPIRED",
          amount: order.amount,
        });
      }
    }

    return NextResponse.json({
      orderId: order.orderId,
      status: order.status,
      amount: order.amount,
      expiresAt: order.expiresAt?.toISOString() ?? null,
    });
  } catch (error) {
    console.error("[PAYMENT_STATUS_ERROR]", error);
    return NextResponse.json(
      { error: "Gagal memeriksa status pembayaran." },
      { status: 500 }
    );
  }
}
