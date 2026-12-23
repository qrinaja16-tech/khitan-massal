import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";

const createPaymentSchema = z.object({
  photoId: z.string().trim().min(3),
  amount: z.number().int().min(0).max(5_000_000),
  status: z.enum(["PENDING", "PAID", "EXPIRED", "FAILED"]).default("PAID"),
});

const updatePaymentSchema = z.object({
  id: z.string().trim().min(3),
  status: z.enum(["PENDING", "PAID", "EXPIRED", "FAILED"]).optional(),
  amount: z.number().int().min(0).max(5_000_000).optional(),
});

async function requireAdmin() {
  const session = await getCurrentSession();
  if (!session || session.role !== "ADMIN") return null;
  return session;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  // Otomatis ubah transaksi PENDING yang sudah lewat 15 menit menjadi EXPIRED
  const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
  await prisma.paymentOrder.updateMany({
    where: {
      status: "PENDING",
      createdAt: { lt: fifteenMinsAgo },
    },
    data: { status: "EXPIRED" },
  });

  const orders = await prisma.paymentOrder.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      photo: {
        select: {
          id: true,
          queueCode: true,
          participantName: true,
        },
      },
    },
  });

  const paidOrders = orders.filter((o) => o.status === "PAID");
  const totalRevenue = paidOrders.reduce((sum, o) => sum + o.amount, 0);
  const totalPhotosSold = paidOrders.reduce((sum, o) => {
    if (o.amount >= 25000) return sum + 5;
    if (o.amount >= 8000) return sum + Math.max(1, Math.round(o.amount / 8000));
    return sum + 1;
  }, 0);

  return NextResponse.json({
    summary: {
      totalOrders: orders.length,
      paidCount: paidOrders.length,
      pendingCount: orders.filter((o) => o.status === "PENDING").length,
      totalPhotosSold,
      totalRevenue,
    },
    orders: orders.map((o) => ({
      id: o.id,
      orderId: o.orderId,
      photoId: o.photoId,
      queueCode: o.photo?.queueCode ?? "-",
      participantName: o.photo?.participantName ?? "-",
      amount: o.amount,
      status: o.status,
      paidAt: o.paidAt?.toISOString() ?? null,
      createdAt: o.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data transaksi tidak valid." },
      { status: 400 }
    );
  }

  const photo = await prisma.photo.findUnique({
    where: { id: parsed.data.photoId },
    select: { id: true, queueCode: true },
  });
  if (!photo) {
    return NextResponse.json({ error: "Foto tidak ditemukan." }, { status: 404 });
  }

  const orderId = `MANUAL-${photo.queueCode}-${Date.now().toString(36).toUpperCase()}`;
  const created = await prisma.paymentOrder.create({
    data: {
      orderId,
      photoId: photo.id,
      amount: parsed.data.amount,
      status: parsed.data.status,
      downloadToken: crypto.randomBytes(20).toString("hex"),
      paidAt: parsed.data.status === "PAID" ? new Date() : null,
      expiresAt: new Date(Date.now() + 900_000),
    },
  });

  return NextResponse.json({ order: created }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = updatePaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data update transaksi tidak valid." },
      { status: 400 }
    );
  }

  const updated = await prisma.paymentOrder.update({
    where: { id: parsed.data.id },
    data: {
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(parsed.data.amount !== undefined ? { amount: parsed.data.amount } : {}),
      ...(parsed.data.status === "PAID" ? { paidAt: new Date() } : {}),
    },
  });

  return NextResponse.json({ order: updated });
}

export async function DELETE(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  const mode = request.nextUrl.searchParams.get("mode")?.trim();
  if (mode === "expired") {
    const res = await prisma.paymentOrder.deleteMany({
      where: { status: { in: ["EXPIRED", "FAILED"] } },
    });
    return NextResponse.json({ ok: true, deletedCount: res.count });
  }

  const idsParam = request.nextUrl.searchParams.get("ids")?.trim();
  if (idsParam) {
    const ids = idsParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length > 0) {
      const res = await prisma.paymentOrder.deleteMany({
        where: { id: { in: ids } },
      });
      return NextResponse.json({ ok: true, deletedCount: res.count });
    }
  }

  const id = request.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "ID transaksi wajib diisi." }, { status: 400 });
  }

  await prisma.paymentOrder.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
