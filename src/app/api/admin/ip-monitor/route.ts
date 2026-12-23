import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";

export async function GET() {
  const session = await getCurrentSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  const [logs, blockedRows] = await Promise.all([
    prisma.activityLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 600,
      select: {
        ipAddress: true,
        action: true,
        category: true,
        actor: true,
        detail: true,
        deviceInfo: true,
        createdAt: true,
      },
    }),
    prisma.blockedIp.findMany({
      orderBy: { createdAt: "desc" },
      select: { ipAddress: true, reason: true, createdAt: true },
    }),
  ]);

  const blockedSet = new Set(blockedRows.map((b) => b.ipAddress));
  const map = new Map<
    string,
    {
      ipAddress: string;
      totalEvents: number;
      failedLogins: number;
      paymentEvents: number;
      lastAction: string;
      lastActor: string;
      lastDetail: string;
      deviceInfo: string;
      lastSeen: string;
    }
  >();

  for (const log of logs) {
    const ip = (log.ipAddress || "-").trim();
    if (!ip || ip === "-") continue;
    const isFail =
      log.action.toLowerCase().includes("gagal") ||
      log.detail.toLowerCase().includes("blokir") ||
      log.detail.toLowerCase().includes("html/php");
    const isPayment =
      log.category === "PAYMENT" ||
      log.action.toLowerCase().includes("qris") ||
      log.action.toLowerCase().includes("bayar") ||
      log.action.toLowerCase().includes("lunas");

    const existing = map.get(ip);
    if (!existing) {
      map.set(ip, {
        ipAddress: ip,
        totalEvents: 1,
        failedLogins: isFail ? 1 : 0,
        paymentEvents: isPayment ? 1 : 0,
        lastAction: log.action,
        lastActor: log.actor,
        lastDetail: log.detail,
        deviceInfo: log.deviceInfo || "-",
        lastSeen: log.createdAt.toISOString(),
      });
    } else {
      existing.totalEvents += 1;
      if (isFail) existing.failedLogins += 1;
      if (isPayment) existing.paymentEvents += 1;
    }
  }

  // Pastikan IP yang diblokir tetap muncul meski belum ada di 600 log terakhir
  for (const b of blockedRows) {
    if (!map.has(b.ipAddress)) {
      map.set(b.ipAddress, {
        ipAddress: b.ipAddress,
        totalEvents: 0,
        failedLogins: 0,
        paymentEvents: 0,
        lastAction: "Diblokir Admin",
        lastActor: "Admin",
        lastDetail: b.reason || "Diblokir manual",
        deviceInfo: "-",
        lastSeen: b.createdAt.toISOString(),
      });
    }
  }

  const ips = Array.from(map.values()).map((item) => {
    const isBlocked = blockedSet.has(item.ipAddress);
    const isSuspicious =
      !isBlocked && (item.failedLogins >= 2 || item.totalEvents >= 80);
    const isBuyer = item.paymentEvents > 0;
    const status: "BLOCKED" | "SUSPICIOUS" | "BUYER" | "NORMAL" = isBlocked
      ? "BLOCKED"
      : isSuspicious
        ? "SUSPICIOUS"
        : isBuyer
          ? "BUYER"
          : "NORMAL";
    return { ...item, status, isBlocked, isSuspicious, isBuyer };
  });

  // Urutkan: Diblokir & Mencurigakan paling atas, lalu Pembeli, lalu terbaru
  const weight = { BLOCKED: 3, SUSPICIOUS: 2, BUYER: 1, NORMAL: 0 };
  ips.sort(
    (a, b) =>
      weight[b.status] - weight[a.status] ||
      new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime()
  );

  return NextResponse.json({
    summary: {
      totalIps: ips.length,
      suspiciousCount: ips.filter((i) => i.status === "SUSPICIOUS").length,
      buyerCount: ips.filter((i) => i.isBuyer).length,
      blockedCount: ips.filter((i) => i.isBlocked).length,
    },
    ips,
  });
}
