import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ensureBootstrapData,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifyPassword,
  type AuthRole,
  type PanitiaJobType,
} from "@/lib/auth";
import { recordActivity } from "@/lib/activity";
import { loginInputSchema } from "@/lib/validations";

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 menit
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();

  if (loginAttempts.size > 500) {
    for (const [key, entry] of loginAttempts.entries()) {
      if (entry.resetAt <= now) loginAttempts.delete(key);
    }
  }

  const current = loginAttempts.get(ip);
  if (!current || current.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (current.count >= RATE_LIMIT_MAX) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((current.resetAt - now) / 1000)
    );
    return { allowed: false, retryAfterSec };
  }

  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function normalizePhoneLookup(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) return `0${digits.slice(2)}`;
  return digits;
}

export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);
  const rateCheck = checkRateLimit(clientIp);

  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak percobaan login. Coba lagi dalam ${rateCheck.retryAfterSec} detik.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateCheck.retryAfterSec) },
      }
    );
  }

  try {
    await ensureBootstrapData();

    const body = await request.json().catch(() => null);
    const parsed = loginInputSchema.safeParse(body);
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
      take: 5,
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
        { error: "Email / No. Telepon / Username atau password salah." },
        { status: 401 }
      );
    }

    loginAttempts.delete(clientIp);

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
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });

    void recordActivity({
      action: "Login Petugas",
      category: "AUTH",
      actor: user.name,
      role,
      detail: `Berhasil masuk sebagai ${role}`,
      request,
    });

    return response;
  } catch (error) {
    console.error("[AUTH_LOGIN_ERROR]", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan pada server saat login." },
      { status: 500 }
    );
  }
}
