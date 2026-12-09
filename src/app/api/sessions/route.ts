import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, requireRole } from "@/lib/auth";

const createSessionSchema = z.object({
  code: z.string().trim().min(2, "Kode sesi wajib diisi.").max(32),
  name: z.string().trim().min(3, "Nama sesi wajib diisi.").max(100),
  shortLabel: z.string().trim().min(2, "Label singkat wajib diisi.").max(40),
  timeRange: z.string().trim().min(3, "Rentang waktu wajib diisi.").max(50),
  framePreset: z.string().trim().default("gala-navy"),
  frameUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("https://"), "URL frame harus menggunakan HTTPS.")
    .optional()
    .or(z.literal("")),
  isActive: z.boolean().optional().default(false),
});

export async function GET() {
  try {
    await ensureBootstrapData();
    const sessions = await prisma.twibbonSession.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: {
          select: { photos: true },
        },
      },
    });
    return NextResponse.json({ sessions });
  } catch (error) {
    console.error("GET /api/sessions error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar sesi twibbon." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat membuat sesi." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = createSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data sesi tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const count = await prisma.twibbonSession.count();

    const session = await prisma.$transaction(async (tx) => {
      if (data.isActive) {
        await tx.twibbonSession.updateMany({
          data: { isActive: false },
        });
      }

      return tx.twibbonSession.create({
        data: {
          code: data.code.toUpperCase(),
          name: data.name,
          shortLabel: data.shortLabel,
          timeRange: data.timeRange,
          framePreset: data.framePreset,
          frameUrl: data.frameUrl || null,
          isActive: data.isActive ?? false,
          sortOrder: count + 1,
        },
      });
    });

    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    console.error("POST /api/sessions error:", error);
    return NextResponse.json(
      { error: "Gagal membuat sesi twibbon baru." },
      { status: 500 }
    );
  }
}
