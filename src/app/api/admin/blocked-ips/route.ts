import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";
import { invalidateBlockedIpCache } from "@/lib/blocked-ip";
import { containsHtmlOrPhpPayload } from "@/lib/validations";

const blockIpSchema = z.object({
  ipAddress: z
    .string()
    .trim()
    .min(3, "Alamat IP tidak valid.")
    .max(64, "Alamat IP terlalu panjang.")
    .refine((val) => !containsHtmlOrPhpPayload(val), {
      message: "Alamat IP tidak valid.",
    }),
  reason: z
    .string()
    .trim()
    .max(120)
    .optional()
    .default("Spam / penyalahgunaan"),
});

export async function GET() {
  const admin = await requireRole(["ADMIN"]);
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }
  try {
    const blockedIps = await prisma.blockedIp.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return NextResponse.json({
      blockedIps: blockedIps.map((b) => ({
        ...b,
        createdAt: b.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("GET /api/admin/blocked-ips error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar IP terblokir." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const admin = await requireRole(["ADMIN"]);
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = blockIpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input IP tidak valid." },
        { status: 400 }
      );
    }

    const ipAddress = parsed.data.ipAddress.trim();
    const saved = await prisma.blockedIp.upsert({
      where: { ipAddress },
      update: {
        reason: parsed.data.reason,
        blockedBy: admin.name,
      },
      create: {
        ipAddress,
        reason: parsed.data.reason,
        blockedBy: admin.name,
      },
    });

    invalidateBlockedIpCache();

    void recordActivity({
      action: "Blokir IP Pengganggu",
      category: "SOCIAL",
      actor: admin.name,
      role: admin.role,
      detail: `Memblokir IP ${ipAddress} (${parsed.data.reason})`,
      request,
    });

    return NextResponse.json({
      blockedIp: { ...saved, createdAt: saved.createdAt.toISOString() },
    });
  } catch (error) {
    console.error("POST /api/admin/blocked-ips error:", error);
    return NextResponse.json(
      { error: "Gagal memblokir IP." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const admin = await requireRole(["ADMIN"]);
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  try {
    const ipAddress = request.nextUrl.searchParams.get("ipAddress")?.trim() || "";
    if (!ipAddress) {
      return NextResponse.json(
        { error: "Parameter ipAddress wajib diisi." },
        { status: 400 }
      );
    }

    await prisma.blockedIp.deleteMany({ where: { ipAddress } });
    invalidateBlockedIpCache();

    void recordActivity({
      action: "Buka Blokir IP",
      category: "SOCIAL",
      actor: admin.name,
      role: admin.role,
      detail: `Membuka blokir IP ${ipAddress}`,
      request,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/blocked-ips error:", error);
    return NextResponse.json(
      { error: "Gagal membuka blokir IP." },
      { status: 500 }
    );
  }
}
