import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, getCurrentSession } from "@/lib/auth";
import { getAppSettings } from "@/lib/settings";
import {
  formatQueueCode,
  toCloudinaryProtectedPreviewUrl,
} from "@/lib/format";

export async function GET(request: Request) {
  try {
    await ensureBootstrapData();

    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope") || "public";
    const status = searchParams.get("status");
    const sessionId = searchParams.get("sessionId");
    const q = (searchParams.get("q") || "").trim();

    if (scope === "all") {
      const auth = await getCurrentSession();
      if (!auth || (auth.role !== "ADMIN" && auth.role !== "PANITIA")) {
        return NextResponse.json(
          { error: "Autentikasi panitia atau admin diperlukan." },
          { status: 401 }
        );
      }
    }

    const isAllScope = scope === "all";
    const where: Record<string, unknown> = {};

    if (!isAllScope) {
      where.isPublished = true;
    }

    if (
      status &&
      (status === "MENUNGGU_TWIBBON" ||
        status === "SIAP_CETAK" ||
        status === "SELESAI_CETAK")
    ) {
      where.status = status;
    }

    if (sessionId && sessionId !== "all") {
      where.sessionId = sessionId;
    }

    if (q) {
      where.OR = [
        { queueCode: { contains: q } },
        { participantName: { contains: q } },
        { capturedBy: { contains: q } },
      ];
    }

    const [sessions, photos, countsRaw, maxQueue, appSettings] =
      await Promise.all([
        prisma.twibbonSession.findMany({
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        }),
        prisma.photo.findMany({
          where,
          include: {
            session: {
              select: {
                id: true,
                code: true,
                name: true,
                shortLabel: true,
                timeRange: true,
                framePreset: true,
                frameUrl: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        isAllScope
          ? prisma.photo.groupBy({
              by: ["status"],
              _count: { _all: true },
            })
          : Promise.resolve([]),
        isAllScope
          ? prisma.photo.aggregate({
              _max: { queueNumber: true },
            })
          : Promise.resolve({ _max: { queueNumber: 0 } }),
        getAppSettings(),
      ]);

    const activeSession =
      sessions.find((s) => s.isActive) ?? sessions[0] ?? null;

    const counts = {
      MENUNGGU_TWIBBON: 0,
      SIAP_CETAK: 0,
      SELESAI_CETAK: 0,
      TOTAL: isAllScope ? 0 : photos.length,
    };

    for (const row of countsRaw) {
      counts[row.status] = row._count._all;
      counts.TOTAL += row._count._all;
    }

    const nextQueueNumber = (maxQueue._max.queueNumber ?? 0) + 1;

    // Untuk akses publik, JANGAN kirim URL HD bersih — hanya kirim preview ber-watermark resolusi rendah
    const sanitizedPhotos = isAllScope
      ? photos
      : photos.map((p) => {
          const previewUrl = toCloudinaryProtectedPreviewUrl(
            p.twibbonUrl || p.rawUrl,
            480
          );
          return {
            ...p,
            rawUrl: previewUrl,
            twibbonUrl: previewUrl,
          };
        });

    return NextResponse.json({
      photos: sanitizedPhotos,
      sessions,
      activeSession,
      counts,
      photoPrice: appSettings.photoPrice,
      effectivePhotoPrice: appSettings.effectivePhotoPrice,
      freeUntilEnabled: appSettings.freeUntilEnabled,
      freeUntilAt: appSettings.freeUntilAt,
      nextQueueCode: formatQueueCode(nextQueueNumber),
    });
  } catch (error) {
    console.error("GET /api/photos error:", error);
    return NextResponse.json(
      { error: "Gagal memuat data foto." },
      { status: 500 }
    );
  }
}
