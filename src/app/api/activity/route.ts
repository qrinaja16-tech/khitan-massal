import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getServerWifiIps } from "@/lib/activity";

function getWibHourLabel(date: Date): string {
  const hour = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(date);
  return `${hour.padStart(2, "0")}:00`;
}

export async function GET(request: Request) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat melihat log aktivitas." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");

    const where =
      category && category !== "ALL" ? { category } : undefined;

    const [logs, totalVisits, visitIps, recentAllForChart] = await Promise.all([
      prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      prisma.activityLog.count({
        where: { category: "VISIT" },
      }),
      prisma.activityLog.findMany({
        where: { category: "VISIT" },
        select: { ipAddress: true },
        distinct: ["ipAddress"],
      }),
      prisma.activityLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 400,
        select: {
          category: true,
          createdAt: true,
        },
      }),
    ]);

    const buckets = new Map<
      string,
      { hour: string; visits: number; actions: number }
    >();

    for (const item of [...recentAllForChart].reverse()) {
      const hour = getWibHourLabel(item.createdAt);
      const entry = buckets.get(hour) ?? { hour, visits: 0, actions: 0 };
      if (item.category === "VISIT") {
        entry.visits += 1;
      } else {
        entry.actions += 1;
      }
      buckets.set(hour, entry);
    }

    const hourlyStats = Array.from(buckets.values()).slice(-12);

    return NextResponse.json({
      logs,
      totalVisits,
      uniqueVisitorCount: visitIps.length,
      serverWifiIps: getServerWifiIps(),
      hourlyStats,
    });
  } catch (error) {
    console.error("GET /api/activity error:", error);
    return NextResponse.json(
      { error: "Gagal memuat log aktivitas." },
      { status: 500 }
    );
  }
}
