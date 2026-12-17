import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractClientIp, parseDeviceInfo } from "@/lib/activity";

export const VISITOR_COOKIE_NAME = "lensa26_visitor_session";
// Sekali teridentifikasi, ID perangkat aktif permanen (auto-refresh setiap kunjungan)
export const VISITOR_MAX_AGE_SECONDS = 60 * 60 * 24 * 400;

export interface VisitorSessionPayload {
  visitorId: string;
  email: string;
  name: string;
}

const DEVICE_CODE_CHARS = "23456789abcdefghjkmnpqrstuvwxyz";

function generate3CharDeviceCode(): string {
  let code = "";
  for (let i = 0; i < 3; i += 1) {
    code += DEVICE_CODE_CHARS[crypto.randomInt(0, DEVICE_CODE_CHARS.length)];
  }
  return code;
}

function getSecretKey(): Uint8Array {
  const raw = (process.env.AUTH_SESSION_SECRET || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const secret =
    raw || "dev-only-lensa26-secret-key-change-in-production-32chars";
  return new TextEncoder().encode(`visitor:${secret}`);
}

export async function signVisitorToken(
  payload: VisitorSessionPayload
): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10y")
    .sign(getSecretKey());
}

export async function verifyVisitorToken(
  token: string
): Promise<VisitorSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    if (
      typeof payload.visitorId === "string" &&
      typeof payload.email === "string" &&
      typeof payload.name === "string"
    ) {
      return {
        visitorId: payload.visitorId,
        email: payload.email,
        name: payload.name,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function attachVisitorCookie(
  response: NextResponse,
  token: string
): void {
  response.cookies.set(VISITOR_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: VISITOR_MAX_AGE_SECONDS,
  });
}

export function clearVisitorCookie(response: NextResponse): void {
  response.cookies.set(VISITOR_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Membaca identitas perangkat pengunjung jika cookie sudah ada (tanpa membuat baru).
 */
export async function getAuthenticatedVisitor(request?: NextRequest): Promise<{
  id: string;
  email: string;
  name: string;
} | null> {
  try {
    let token: string | undefined;
    if (request) {
      token = request.cookies.get(VISITOR_COOKIE_NAME)?.value;
    } else {
      const store = await cookies();
      token = store.get(VISITOR_COOKIE_NAME)?.value;
    }
    if (!token) return null;

    const payload = await verifyVisitorToken(token);
    if (!payload) return null;

    const account = await prisma.visitorAccount.findUnique({
      where: { id: payload.visitorId },
      select: { id: true, email: true, name: true },
    });
    return account;
  } catch {
    return null;
  }
}

/**
 * Mengambil identitas perangkat yang sudah ada, atau otomatis membuatkan ID baru `user-{3kode}`
 * secara transparan tanpa login.
 */
export async function getOrCreateDeviceVisitor(request: NextRequest): Promise<{
  visitor: { id: string; email: string; name: string };
  token: string;
  isNew: boolean;
}> {
  const ip = extractClientIp(request);
  const device = parseDeviceInfo(request.headers.get("user-agent"));

  const existing = await getAuthenticatedVisitor(request);
  if (existing) {
    // Perbarui IP & perangkat terakhir secara diam-diam
    void prisma.visitorAccount
      .update({
        where: { id: existing.id },
        data: { ipAddress: ip, deviceInfo: device },
      })
      .catch(() => {});

    const token = await signVisitorToken({
      visitorId: existing.id,
      email: existing.email,
      name: existing.name,
    });
    return { visitor: existing, token, isNew: false };
  }

  // Generate nama unik user-{3kode acak}
  let created: { id: string; email: string; name: string } | null = null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generate3CharDeviceCode();
    const displayName = `user-${code}`;
    const deviceKey = `device-${code}-${crypto.randomBytes(4).toString("hex")}@hp.local`;
    const dupName = await prisma.visitorAccount.findFirst({
      where: { name: displayName },
      select: { id: true },
    });
    if (dupName && attempt < 6) continue;

    created = await prisma.visitorAccount.create({
      data: {
        email: deviceKey,
        name: displayName,
        emailVerified: true,
        ipAddress: ip,
        deviceInfo: device,
      },
      select: { id: true, email: true, name: true },
    });
    break;
  }

  if (!created) {
    const fallbackCode = generate3CharDeviceCode();
    created = await prisma.visitorAccount.create({
      data: {
        email: `device-${crypto.randomBytes(6).toString("hex")}@hp.local`,
        name: `user-${fallbackCode}`,
        emailVerified: true,
        ipAddress: ip,
        deviceInfo: device,
      },
      select: { id: true, email: true, name: true },
    });
  }

  const token = await signVisitorToken({
    visitorId: created.id,
    email: created.email,
    name: created.name,
  });

  return { visitor: created, token, isNew: true };
}

export function mapPhotoCommentsForClient(params: {
  comments: Array<{
    id: string;
    content: string;
    createdAt: Date;
    visitor: { id: string; name: string };
  }>;
  visitorId?: string | null;
  isAdmin: boolean;
  deleteWindowMinutes: number;
}) {
  const { comments, visitorId, isAdmin, deleteWindowMinutes } = params;
  const deleteWindowMs = deleteWindowMinutes * 60_000;
  const nowMs = Date.now();
  return comments.map((c) => {
    const isMine = Boolean(visitorId && visitorId === c.visitor.id);
    const expiresAtMs = c.createdAt.getTime() + deleteWindowMs;
    const withinWindow = deleteWindowMinutes > 0 && nowMs <= expiresAtMs;
    return {
      id: c.id,
      content: c.content,
      visitorName: c.visitor.name,
      isMine,
      canDelete: Boolean(isAdmin || (isMine && withinWindow)),
      canDeleteByAdmin: isAdmin,
      deleteExpiresAt:
        isMine && deleteWindowMinutes > 0
          ? new Date(expiresAtMs).toISOString()
          : null,
      createdAt: c.createdAt.toISOString(),
    };
  });
}
