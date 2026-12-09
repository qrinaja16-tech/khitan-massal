import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
  type AuthRole,
  type PanitiaJobType,
  type SessionPayload,
} from "@/lib/jwt";

export {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
  type AuthRole,
  type PanitiaJobType,
  type SessionPayload,
};

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  // Selalu baca role & panitiaJob terbaru langsung dari database TiDB
  // agar perubahan tugas oleh Admin langsung berlaku real-time tanpa logout ulang
  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        panitiaJob: true,
      },
    });
    if (!dbUser) return null;
    return {
      userId: dbUser.id,
      username: dbUser.username,
      name: dbUser.name,
      role: dbUser.role as AuthRole,
      panitiaJob: (dbUser.panitiaJob || "ALL") as PanitiaJobType,
    };
  } catch {
    return payload;
  }
}

export async function requireRole(
  allowedRoles: AuthRole[]
): Promise<SessionPayload | null> {
  const session = await getCurrentSession();
  if (!session) return null;
  if (!allowedRoles.includes(session.role)) return null;
  return session;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

let bootstrapPromise: Promise<void> | null = null;

/**
 * Ensures initial Admin/Panitia accounts and default 26 Des 2026 Twibbon sessions exist
 * when the database is freshly pushed. Safe to call concurrently.
 */
export async function ensureBootstrapData(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      try {
        const userCount = await prisma.user.count();
        if (userCount === 0) {
          const adminUser = process.env.SEED_ADMIN_USERNAME || "admin";
          const adminPass = process.env.SEED_ADMIN_PASSWORD || "AdminEvent26!";
          const adminName = process.env.SEED_ADMIN_NAME || "Operator Indoor";

          const adminHash = await hashPassword(adminPass);

          await prisma.user.createMany({
            data: [
              {
                username: adminUser,
                name: adminName,
                passwordHash: adminHash,
                role: "ADMIN",
              },
            ],
            skipDuplicates: true,
          });
        }

        const sessionCount = await prisma.twibbonSession.count();
        if (sessionCount === 0) {
          await prisma.twibbonSession.createMany({
            data: [
              {
                code: "SESI-1",
                name: "Sesi 1 — Registrasi & Pagi",
                shortLabel: "Sesi 1: Pagi",
                timeRange: "08:00 - 12:00 WIB",
                framePreset: "klasik-putih",
                isActive: false,
                sortOrder: 1,
              },
              {
                code: "SESI-2",
                name: "Sesi 2 — Gala & Komunitas",
                shortLabel: "Sesi 2: Gala",
                timeRange: "13:00 - 17:00 WIB",
                framePreset: "gala-navy",
                isActive: true,
                sortOrder: 2,
              },
              {
                code: "SESI-3",
                name: "Sesi 3 — Penutupan & Malam",
                shortLabel: "Sesi 3: Malam",
                timeRange: "18:00 - 21:30 WIB",
                framePreset: "teal-modern",
                isActive: false,
                sortOrder: 3,
              },
            ],
            skipDuplicates: true,
          });
        }
      } catch (err) {
        // Reset promise so future requests can retry if DB wasn't ready yet
        bootstrapPromise = null;
        throw err;
      }
    })();
  }
  return bootstrapPromise;
}
