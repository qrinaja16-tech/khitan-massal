import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export type AuthRole = "USER" | "PANITIA" | "ADMIN";
export type PanitiaJobType = "CAPTURE" | "PICKUP" | "ALL" | "NONE";

export interface SessionPayload {
  userId: string;
  username: string;
  name: string;
  role: AuthRole;
  panitiaJob: PanitiaJobType;
}

export const SESSION_COOKIE_NAME = "lensa26_session";

function getSecretKey(): Uint8Array {
  const secret =
    process.env.AUTH_SESSION_SECRET ||
    "dev-only-lensa26-secret-key-change-in-production-32chars";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.userId === "string" &&
      typeof payload.username === "string" &&
      typeof payload.name === "string" &&
      (payload.role === "ADMIN" ||
        payload.role === "PANITIA" ||
        payload.role === "USER")
    ) {
      return {
        userId: payload.userId,
        username: payload.username,
        name: payload.name,
        role: payload.role,
        panitiaJob:
          payload.panitiaJob === "CAPTURE" ||
          payload.panitiaJob === "PICKUP" ||
          payload.panitiaJob === "ALL" ||
          payload.panitiaJob === "NONE"
            ? payload.panitiaJob
            : "ALL",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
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

          const panitiaUser = process.env.SEED_PANITIA_USERNAME || "panitia";
          const panitiaPass =
            process.env.SEED_PANITIA_PASSWORD || "PanitiaOutdoor26!";
          const panitiaName =
            process.env.SEED_PANITIA_NAME || "Petugas Outdoor";

          const [adminHash, panitiaHash] = await Promise.all([
            hashPassword(adminPass),
            hashPassword(panitiaPass),
          ]);

          await prisma.user.createMany({
            data: [
              {
                username: adminUser,
                name: adminName,
                passwordHash: adminHash,
                role: "ADMIN",
              },
              {
                username: panitiaUser,
                name: panitiaName,
                passwordHash: panitiaHash,
                role: "PANITIA",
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
