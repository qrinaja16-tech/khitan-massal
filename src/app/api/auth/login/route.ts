import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  ensureBootstrapData,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
  type AuthRole,
  type PanitiaJobType,
} from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Email, No. Telepon, atau Username wajib diisi."),
  password: z.string().min(1, "Password wajib diisi."),
});

function normalizePhoneLookup(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) return `0${digits.slice(2)}`;
  return digits;
}

export async function POST(request: Request) {
  try {
    await ensureBootstrapData();

    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input login tidak valid." },
        { status: 400 }
      );
    }

    const { username, password } = parsed.data;
    const trimmedInput = username.trim();
    const loweredInput = trimmedInput.toLowerCase();
    const phoneCandidate = normalizePhoneLookup(trimmedInput);

    const candidates = await prisma.user.findMany({
      where: {
        OR: [
          { username: trimmedInput },
          ...(loweredInput !== trimmedInput ? [{ username: loweredInput }] : []),
          ...(phoneCandidate.length >= 6 ? [{ phone: phoneCandidate }] : []),
          { name: trimmedInput },
        ],
      },
    });

    let user = null;
    for (const candidate of candidates) {
      if (await verifyPassword(password, candidate.passwordHash)) {
        user = candidate;
        break;
      }
    }

    if (!user) {
      return NextResponse.json(
        { error: "No. Telepon / Nama / Username atau password salah." },
        { status: 401 }
      );
    }

    const role = user.role as AuthRole;
    const panitiaJob = (user.panitiaJob || "ALL") as PanitiaJobType;
    const token = await signSessionToken({
      userId: user.id,
      username: user.username,
      name: user.name,
      role,
      panitiaJob,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        phone: user.phone,
        name: user.name,
        role,
        panitiaJob,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24, // 24 hours
    });

    void recordActivity({
      action: "Login Petugas",
      category: "AUTH",
      actor: user.name,
      role,
      detail: `Berhasil masuk sebagai ${role} (${user.username})`,
      request,
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);
    const errObj = error as { code?: string; name?: string; message?: string };
    const code =
      typeof errObj?.code === "string"
        ? errObj.code
        : typeof errObj?.name === "string"
          ? errObj.name
          : "UNKNOWN";
    const missingDb = !process.env.DATABASE_URL?.trim();
    const detail = missingDb
      ? "DATABASE_URL belum terbaca di server (pastikan sudah disimpan & redeploy)."
      : code === "P1001"
        ? "Server tidak dapat menjangkau database TiDB (P1001)."
        : code === "P1000"
          ? "Autentikasi database gagal — periksa DATABASE_URL (P1000)."
          : `Terjadi kesalahan pada server saat login (${code}).`;
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
