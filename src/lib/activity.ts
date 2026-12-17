import os from "node:os";
import { prisma } from "@/lib/prisma";

export function extractClientIp(request: Request): string {
  const vercelFwd = request.headers.get("x-vercel-forwarded-for");
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const cfIp = request.headers.get("cf-connecting-ip");

  let raw =
    vercelFwd?.split(",")[0]?.trim() ||
    forwarded?.split(",")[0]?.trim() ||
    cfIp?.trim() ||
    realIp?.trim() ||
    "";

  if (!raw) {
    return "Lokal (127.0.0.1)";
  }

  if (raw.startsWith("::ffff:")) {
    raw = raw.slice(7);
  }
  if (raw === "::1" || raw === "127.0.0.1") {
    return "Lokal (127.0.0.1)";
  }
  return raw;
}

export function parseDeviceInfo(userAgent: string | null): string {
  if (!userAgent) return "Perangkat Tidak Diketahui";
  const ua = userAgent.toLowerCase();

  let osName = "Lainnya";
  if (ua.includes("android")) osName = "Android";
  else if (ua.includes("iphone") || ua.includes("ipad")) osName = "iPhone/iPad";
  else if (ua.includes("windows")) osName = "Windows";
  else if (ua.includes("mac os")) osName = "macOS";
  else if (ua.includes("linux")) osName = "Linux";

  let browser = "Browser";
  if (ua.includes("edg/")) browser = "Edge";
  else if (ua.includes("chrome/")) browser = "Chrome";
  else if (ua.includes("safari/") && !ua.includes("chrome/")) browser = "Safari";
  else if (ua.includes("firefox/")) browser = "Firefox";

  return `${osName} • ${browser}`;
}

export function getServerWifiIps(): string[] {
  if (process.env.VERCEL) return [];
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];

  for (const name of Object.keys(interfaces)) {
    const list = interfaces[name];
    if (!list) continue;
    for (const iface of list) {
      if (
        iface.family === "IPv4" &&
        !iface.internal &&
        !iface.address.startsWith("169.254.")
      ) {
        ips.push(iface.address);
      }
    }
  }

  return Array.from(new Set(ips));
}

export async function recordActivity(input: {
  action: string;
  category:
    | "VISIT"
    | "UMUM_VISIT"
    | "PHOTO"
    | "PRINT"
    | "AUTH"
    | "SESSION"
    | "PAYMENT"
    | "SOCIAL";
  actor: string;
  role: string;
  targetCode?: string | null;
  detail: string;
  request?: Request;
  ipAddress?: string;
  deviceInfo?: string;
}): Promise<void> {
  try {
    const ipAddress =
      input.ipAddress ??
      (input.request ? extractClientIp(input.request) : "Sistem");
    const deviceInfo =
      input.deviceInfo ??
      (input.request
        ? parseDeviceInfo(input.request.headers.get("user-agent"))
        : "Server");

    await prisma.activityLog.create({
      data: {
        action: input.action,
        category: input.category,
        actor: input.actor,
        role: input.role,
        targetCode: input.targetCode ?? null,
        detail: input.detail,
        ipAddress,
        deviceInfo,
      },
    });
  } catch (err) {
    console.error("Failed to record activity log:", err);
  }
}
