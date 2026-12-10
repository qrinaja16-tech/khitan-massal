import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordActivity } from "@/lib/activity";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  try {
    await recordActivity({
      action: "Buka Halaman Pendaftaran Umum",
      category: "UMUM_VISIT",
      actor: "Calon Peserta Umum",
      role: "USER",
      targetCode: "UMUM",
      detail: "Mengunjungi halaman informasi & pendaftaran Khitan Massal Umum",
      request,
    });

    const umumVisitWhere = {
      OR: [
        { category: "UMUM_VISIT" },
        { category: "VISIT", targetCode: "UMUM" },
      ],
    };

    const [visits, uniqueIps] = await Promise.all([
      prisma.activityLog.count({
        where: umumVisitWhere,
      }),
      prisma.activityLog.findMany({
        where: umumVisitWhere,
        select: { ipAddress: true },
        distinct: ["ipAddress"],
      }),
    ]);

    return NextResponse.json(
      {
        ok: true,
        visits,
        uniqueVisitors: uniqueIps.length,
      },
      { headers: CORS_HEADERS }
    );
  } catch (error) {
    console.error("POST /api/umum/visit error:", error);
    return NextResponse.json(
      { ok: false },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
