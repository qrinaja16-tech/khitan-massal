import { SignJWT, jwtVerify } from "jose";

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
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 jam

function normalizeEnvValue(raw?: string): string {
  if (!raw) return "";
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function getSecretKey(): Uint8Array {
  const secret =
    normalizeEnvValue(process.env.AUTH_SESSION_SECRET) ||
    "dev-only-lensa26-secret-key-change-in-production-32chars";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  payload: SessionPayload
): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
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
