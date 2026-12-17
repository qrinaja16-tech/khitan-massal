import { prisma } from "@/lib/prisma";

const CACHE_TTL_MS = 10_000;
let blockedSetCache: { ips: Set<string>; expiresAt: number } | null = null;

export function invalidateBlockedIpCache(): void {
  blockedSetCache = null;
}

export async function getBlockedIpSet(): Promise<Set<string>> {
  const now = Date.now();
  if (blockedSetCache && blockedSetCache.expiresAt > now) {
    return blockedSetCache.ips;
  }
  try {
    const rows = await prisma.blockedIp.findMany({
      select: { ipAddress: true },
    });
    const set = new Set(rows.map((r) => r.ipAddress.trim().toLowerCase()));
    blockedSetCache = { ips: set, expiresAt: now + CACHE_TTL_MS };
    return set;
  } catch {
    return blockedSetCache?.ips ?? new Set();
  }
}

export async function isIpBlocked(ip: string): Promise<boolean> {
  const clean = (ip || "").trim().toLowerCase();
  if (!clean || clean === "-" || clean === "sistem") return false;
  const set = await getBlockedIpSet();
  return set.has(clean);
}
