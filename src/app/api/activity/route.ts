import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getServerWifiIps } from "@/lib/activity";

function getWibHourKeyAndLabel(date: Date): { key: string; label: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const hour = get("hour") === "24" ? "00" : get("hour").padStart(2, "0");
  return {
    key: `${get("year")}-${get("month")}-${get("day")} ${hour}:00`,
    label: `${hour}:00`,
  };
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

    // Di MySQL/TiDB, targetCode NULL tidak cocok dengan NOT: { targetCode: "UMUM" },
    // jadi wajib pakai OR: [{ targetCode: null }, { targetCode: { not: "UMUM" } }]
    const landingVisitWhere = {
      category: "VISIT",
      OR: [{ targetCode: null }, { targetCode: { not: "UMUM" } }],
    };

    const umumVisitWhere = {
      OR: [
        { category: "UMUM_VISIT" },
        { category: "VISIT", targetCode: "UMUM" },
      ],
    };

    const where =
      category === "VISIT"
        ? landingVisitWhere
        : category === "UMUM_VISIT"
          ? umumVisitWhere
          : category && category !== "ALL"
            ? { category }
            : undefined;

    const [
      logs,
      totalVisits,
      visitIps,
      umumVisits,
      umumVisitIps,
      recentAllForChart,
    ] = await Promise.all([
      prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      prisma.activityLog.count({
        where: landingVisitWhere,
      }),
      prisma.activityLog.findMany({
        where: landingVisitWhere,
        select: { ipAddress: true },
        distinct: ["ipAddress"],
      }),
      prisma.activityLog.count({
        where: umumVisitWhere,
      }),
      prisma.activityLog.findMany({
        where: umumVisitWhere,
        select: { ipAddress: true },
        distinct: ["ipAddress"],
      }),
      prisma.activityLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 400,
        select: {
          category: true,
          targetCode: true,
          createdAt: true,
        },
      }),
    ]);

    const buckets = new Map<
      string,
      { hour: string; visits: number; umumVisits: number; actions: number }
    >();

    for (const item of [...recentAllForChart].reverse()) {
      const { key, label } = getWibHourKeyAndLabel(item.createdAt);
      const entry = buckets.get(key) ?? {
        hour: label,
        visits: 0,
        umumVisits: 0,
        actions: 0,
      };
      const isUmumVisit =
        item.category === "UMUM_VISIT" ||
        (item.category === "VISIT" && item.targetCode === "UMUM");
      if (isUmumVisit) {
        entry.umumVisits += 1;
      } else if (item.category === "VISIT") {
        entry.visits += 1;
      } else {
        entry.actions += 1;
      }
      buckets.set(key, entry);
    }

    const hourlyStats = Array.from(buckets.values()).slice(-12);

    return NextResponse.json({
      logs,
      totalVisits,
      uniqueVisitorCount: visitIps.length,
      umumVisits,
      umumUniqueVisitorCount: umumVisitIps.length,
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
