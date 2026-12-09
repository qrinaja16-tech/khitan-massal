import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireRole } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";
import {
  containsHtmlOrPhpPayload,
  staffPasswordSchema,
  staffPhoneSchema,
} from "@/lib/validations";

const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama anggota wajib diisi.")
    .max(80)
    .refine((val) => !containsHtmlOrPhpPayload(val), {
      message: "Nama tidak boleh mengandung kode atau file HTML/PHP.",
    }),
  phone: staffPhoneSchema,
  password: staffPasswordSchema,
  role: z.enum(["PANITIA", "ADMIN"]).default("PANITIA"),
  panitiaJob: z.enum(["CAPTURE", "PICKUP", "ALL", "NONE"]).default("CAPTURE"),
});

export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export async function GET() {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat melihat anggota." },
        { status: 403 }
      );
    }

    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        phone: true,
        name: true,
        role: true,
        panitiaJob: true,
        createdAt: true,
      },
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ users });
  } catch (error) {
    console.error("GET /api/users error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar anggota." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat menambah anggota." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data anggota tidak valid." },
        { status: 400 }
      );
    }

    const { name, phone, password, role, panitiaJob } = parsed.data;
    const normalizedPhone = normalizePhoneNumber(phone);
    if (normalizedPhone.length < 8) {
      return NextResponse.json(
        { error: "Nomor telepon tidak valid." },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ phone: normalizedPhone }, { username: normalizedPhone }],
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Nomor telepon ${normalizedPhone} sudah terdaftar.` },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const created = await prisma.user.create({
      data: {
        username: normalizedPhone,
        phone: normalizedPhone,
        name,
        passwordHash,
        role,
        panitiaJob: role === "ADMIN" ? "ALL" : panitiaJob,
      },
      select: {
        id: true,
        username: true,
        phone: true,
        name: true,
        role: true,
        panitiaJob: true,
        createdAt: true,
      },
    });

    void recordActivity({
      action: "Tambah Anggota",
      category: "AUTH",
      actor: admin.name,
      role: admin.role,
      detail: `Menambahkan ${created.name} (${created.phone}) sebagai ${created.role} • Tugas: ${created.panitiaJob}`,
      request,
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/users error:", error);
    return NextResponse.json(
      { error: "Gagal menambahkan anggota baru." },
      { status: 500 }
    );
  }
}
