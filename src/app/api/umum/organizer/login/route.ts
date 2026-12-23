import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, verifyPassword } from "@/lib/auth";
import { signSessionToken } from "@/lib/jwt";
import { extractClientIp, recordActivity } from "@/lib/activity";
import { loginInputSchema } from "@/lib/validations";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store",
};

// Rate limit bertingkat: salah 3x -> 1 mnt, 5 mnt, 10 mnt, 30 mnt, 1 jam
const LOCK_LEVELS_SEC = [60, 300, 600, 1800, 3600] as const;
const attempts = new Map<string, { fails: number; lockedUntil: number }>();

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { ...CORS_HEADERS, ...extra },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  const ip = extractClientIp(request);
  const now = Date.now();
  const state = attempts.get(ip) ?? { fails: 0, lockedUntil: 0 };

  if (state.lockedUntil > now) {
    const wait = Math.ceil((state.lockedUntil - now) / 1000);
    return json(
      { error: `Terlalu banyak percobaan salah. Coba lagi dalam ${Math.ceil(wait / 60)} menit.`, retryAfterSec: wait },
      429,
      { "Retry-After": String(wait) }
    );
  }

  try {
    await ensureBootstrapData();
    const body = await request.json().catch(() => null);
    const parsed = loginInputSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message || "Input login tidak valid." }, 400);
    }

    const input = parsed.data.username.trim();
    const digits = input.replace(/\D/g, "");
    const phone = digits.startsWith("62") ? `0${digits.slice(2)}` : digits;

    const candidates = await prisma.user.findMany({
      where: {
        role: { in: ["PANITIA", "ADMIN"] },
        OR: [
          { username: input },
          ...(phone.length >= 6 && phone.length <= 15 ? [{ phone }] : []),
        ],
      },
      take: 3,
    });

    let user = null;
    for (const c of candidates) {
      if (await verifyPassword(parsed.data.password, c.passwordHash)) {
        user = c;
        break;
      }
    }

    if (!user) {
      state.fails += 1;
      const notFound = candidates.length === 0;
      let msg = notFound ? "Nomor tidak terdaftar." : "Password salah.";
      if (state.fails % 3 === 0) {
        const level = Math.min(state.fails / 3 - 1, LOCK_LEVELS_SEC.length - 1);
        state.lockedUntil = now + LOCK_LEVELS_SEC[level] * 1000;
        msg = `Salah 3x. Login dikunci ${LOCK_LEVELS_SEC[level] / 60} menit.`;
      } else {
        msg += ` Sisa ${3 - (state.fails % 3)} percobaan.`;
      }
      attempts.set(ip, state);
      return json({ error: msg, code: notFound ? "NOT_FOUND" : "WRONG_PASSWORD" }, 401);
    }

    if (user.role === "PANITIA" && user.panitiaJob === "NONE") {
      return json({ error: "Akun panitia ini sedang dinonaktifkan oleh Admin." }, 403);
    }

    attempts.delete(ip);
    const token = await signSessionToken({
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      panitiaJob: user.panitiaJob,
    });

    void recordActivity({
      action: "Login Penyelenggara",
      category: "AUTH",
      actor: user.name,
      role: user.role,
      targetCode: "UMUM",
      detail: `${user.name} masuk ke halaman Penyelenggara (Pendaftaran Umum)`,
      request,
    });

    return json({ token, user: { name: user.name, role: user.role } });
  } catch (error) {
    console.error("POST /api/umum/organizer/login error:", error);
    return json({ error: "Gagal memproses login." }, 500);
  }
}
