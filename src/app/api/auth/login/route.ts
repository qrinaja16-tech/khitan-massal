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
import { containsHtmlOrPhpPayload, loginInputSchema } from "@/lib/validations";

const FAILS_PER_STRIKE = 3;
// Bertingkat: 3x salah -> 1 mnt, +3x -> 5 mnt, +3x -> 10 mnt, +3x -> 30 mnt, +3x -> 1 jam
const LOCKOUT_LEVELS_SEC = [60, 300, 600, 1800, 3600] as const;
const LOCK_HISTORY_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 jam

interface RateState {
  failCount: number;
  lockedUntil: number;
  hydrated: boolean;
}

const loginRateMap = new Map<string, RateState>();

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function formatDurationId(totalSec: number): string {
  const sec = Math.max(1, Math.ceil(totalSec));
  if (sec >= 3600) {
    const hours = Math.floor(sec / 3600);
    const remMin = Math.floor((sec % 3600) / 60);
    return remMin > 0 ? `${hours} jam ${remMin} menit` : `${hours} jam`;
  }
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    return remSec > 0 ? `${mins} menit ${remSec} detik` : `${mins} menit`;
  }
  return `${sec} detik`;
}

function getLockDurationSecForFailCount(failCount: number): number {
  const strikeIndex = Math.min(
    Math.floor(failCount / FAILS_PER_STRIKE) - 1,
    LOCKOUT_LEVELS_SEC.length - 1
  );
  return LOCKOUT_LEVELS_SEC[Math.max(0, strikeIndex)];
}

function getNextLockDurationSec(failCount: number): number {
  const nextStrikeIndex = Math.min(
    Math.floor(failCount / FAILS_PER_STRIKE),
    LOCKOUT_LEVELS_SEC.length - 1
  );
  return LOCKOUT_LEVELS_SEC[Math.max(0, nextStrikeIndex)];
}

async function getOrHydrateRateState(ip: string): Promise<RateState> {
  if (loginRateMap.size > 500) {
    const now = Date.now();
    for (const [k, v] of loginRateMap.entries()) {
      if (v.lockedUntil <= now && v.failCount === 0) {
        loginRateMap.delete(k);
      }
    }
  }

  const cached = loginRateMap.get(ip);
  if (cached?.hydrated) {
    return cached;
  }

  const state: RateState = { failCount: 0, lockedUntil: 0, hydrated: true };
  try {
    const since = new Date(Date.now() - LOCK_HISTORY_WINDOW_MS);
    const recentLogs = await prisma.activityLog.findMany({
      where: {
        category: "AUTH",
        ipAddress: ip,
        createdAt: { gte: since },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        action: true,
        targetCode: true,
      },
    });

    let consecutiveFails = 0;
    let latestLockedUntil = 0;

    for (const log of recentLogs) {
      if (log.action === "Login Petugas") {
        break;
      }
      if (log.action === "Login Gagal") {
        if (consecutiveFails === 0 && log.targetCode) {
          const parsedTs = Number.parseInt(log.targetCode, 10);
          if (Number.isFinite(parsedTs) && parsedTs > Date.now()) {
            latestLockedUntil = parsedTs;
          }
        }
        consecutiveFails += 1;
      }
    }

    state.failCount = consecutiveFails;
    state.lockedUntil = latestLockedUntil;
  } catch {
    // Fallback aman ke state in-memory bila query log gagal sesaat
  }

  loginRateMap.set(ip, state);
  return state;
}

async function registerLoginFailure(
  ip: string,
  request: NextRequest,
  reason: string
): Promise<{
  locked: boolean;
  retryAfterSec: number;
  lockedUntil: number;
  remainingAttempts: number;
  nextLockDurationSec: number;
  strikeLevel: number;
}> {
  const state = await getOrHydrateRateState(ip);
  state.failCount += 1;

  const isLockTrigger = state.failCount % FAILS_PER_STRIKE === 0;
  let retryAfterSec = 0;
  let lockedUntil = 0;
  let strikeLevel = Math.min(
    Math.floor(state.failCount / FAILS_PER_STRIKE),
    LOCKOUT_LEVELS_SEC.length
  );

  if (isLockTrigger) {
    retryAfterSec = getLockDurationSecForFailCount(state.failCount);
    lockedUntil = Date.now() + retryAfterSec * 1000;
    state.lockedUntil = lockedUntil;
  } else {
    strikeLevel = Math.min(
      Math.floor(state.failCount / FAILS_PER_STRIKE),
      LOCKOUT_LEVELS_SEC.length
    );
  }

  loginRateMap.set(ip, state);

  await recordActivity({
    action: "Login Gagal",
    category: "AUTH",
    actor: "Tamu",
    role: "USER",
    targetCode: lockedUntil > 0 ? String(lockedUntil) : null,
    detail: lockedUntil > 0
      ? `${reason} (Salah ke-${state.failCount}, dikunci ${formatDurationId(retryAfterSec)})`
      : `${reason} (Salah ke-${state.failCount})`,
    request,
  });

  const remainingAttempts = isLockTrigger
    ? 0
    : FAILS_PER_STRIKE - (state.failCount % FAILS_PER_STRIKE);

  return {
    locked: isLockTrigger,
    retryAfterSec,
    lockedUntil,
    remainingAttempts,
    nextLockDurationSec: getNextLockDurationSec(state.failCount),
    strikeLevel,
  };
}

function normalizePhoneLookup(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) return `0${digits.slice(2)}`;
  return digits;
}

export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);

  try {
    const rateState = await getOrHydrateRateState(clientIp);
    const now = Date.now();

    if (rateState.lockedUntil > now) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((rateState.lockedUntil - now) / 1000)
      );
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan login salah. Silakan tunggu ${formatDurationId(retryAfterSec)} sebelum mencoba lagi.`,
          retryAfterSec,
          lockedUntil: rateState.lockedUntil,
          remainingAttempts: 0,
        },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfterSec) },
        }
      );
    }

    await ensureBootstrapData();

    const body = await request.json().catch(() => null);
    const rawUsername =
      body && typeof body.username === "string" ? body.username : "";
    const rawPassword =
      body && typeof body.password === "string" ? body.password : "";

    const parsed = loginInputSchema.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Input login tidak valid.";

      // Jika terdeteksi upaya injeksi HTML/PHP, ikut hitung ke rate limit bertingkat
      if (
        containsHtmlOrPhpPayload(rawUsername) ||
        containsHtmlOrPhpPayload(rawPassword)
      ) {
        const failInfo = await registerLoginFailure(
          clientIp,
          request,
          "Blokir payload HTML/PHP pada form login"
        );
        if (failInfo.locked) {
          return NextResponse.json(
            {
              error: `Terdeteksi input tidak diizinkan (HTML/PHP) berulang. Akses login dikunci selama ${formatDurationId(failInfo.retryAfterSec)}.`,
              retryAfterSec: failInfo.retryAfterSec,
              lockedUntil: failInfo.lockedUntil,
              remainingAttempts: 0,
            },
            {
              status: 429,
              headers: { "Retry-After": String(failInfo.retryAfterSec) },
            }
          );
        }
        return NextResponse.json(
          {
            error: `${msg} (Sisa ${failInfo.remainingAttempts} percobaan sebelum dikunci ${formatDurationId(failInfo.nextLockDurationSec)}.)`,
            remainingAttempts: failInfo.remainingAttempts,
          },
          { status: 400 }
        );
      }

      return NextResponse.json({ error: msg }, { status: 400 });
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
          ...(phoneCandidate.length >= 6 && phoneCandidate.length <= 15
            ? [{ phone: phoneCandidate }]
            : []),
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
      const accountNotFound = candidates.length === 0;
      const failInfo = await registerLoginFailure(
        clientIp,
        request,
        accountNotFound ? "Akun login tidak terdaftar" : "Password login salah"
      );

      if (failInfo.locked) {
        return NextResponse.json(
          {
            error: `Login gagal 3 kali. Akun/perangkat dikunci sementara selama ${formatDurationId(failInfo.retryAfterSec)}.`,
            retryAfterSec: failInfo.retryAfterSec,
            lockedUntil: failInfo.lockedUntil,
            remainingAttempts: 0,
            strikeLevel: failInfo.strikeLevel,
          },
          {
            status: 429,
            headers: { "Retry-After": String(failInfo.retryAfterSec) },
          }
        );
      }

      const reasonMsg = accountNotFound
        ? "Akun tidak terdaftar. Periksa kembali Email / No. Telepon / Username Anda."
        : "Password salah. Silakan periksa kembali.";

      return NextResponse.json(
        {
          error: `${reasonMsg} Sisa ${failInfo.remainingAttempts} percobaan sebelum tunggu ${formatDurationId(failInfo.nextLockDurationSec)}.`,
          code: accountNotFound ? "NOT_FOUND" : "WRONG_PASSWORD",
          remainingAttempts: failInfo.remainingAttempts,
        },
        { status: 401 }
      );
    }

    // Login berhasil -> reset hitungan gagal untuk IP ini
    loginRateMap.set(clientIp, {
      failCount: 0,
      lockedUntil: 0,
      hydrated: true,
    });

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

    await recordActivity({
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
