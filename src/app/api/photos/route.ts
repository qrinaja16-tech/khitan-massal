import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, getCurrentSession } from "@/lib/auth";
import { getAuthenticatedVisitor } from "@/lib/visitor-auth";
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

    const [visitor, currentStaff] = await Promise.all([
      isAllScope ? Promise.resolve(null) : getAuthenticatedVisitor(),
      isAllScope ? Promise.resolve(null) : getCurrentSession(),
    ]);
    const isPublicAdmin = currentStaff?.role === "ADMIN";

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
            _count: {
              select: {
                likes: true,
                comments: true,
              },
            },
            ...(!isAllScope
              ? {
                  comments: {
                    orderBy: { createdAt: "desc" as const },
                    take: 50,
                    include: {
                      visitor: {
                        select: { id: true, name: true },
                      },
                    },
                  },
                }
              : {}),
            ...(visitor
              ? {
                  likes: {
                    where: { visitorId: visitor.id },
                    select: { id: true },
                    take: 1,
                  },
                }
              : {}),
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

    const deleteWindowMins = appSettings.commentDeleteWindowMinutes;
    const deleteWindowMs = deleteWindowMins * 60_000;
    const nowMs = Date.now();

    // Untuk akses publik, JANGAN kirim URL HD bersih — hanya kirim preview ber-watermark resolusi rendah
    const sanitizedPhotos = isAllScope
      ? photos.map((p) => {
          const { _count, ...rest } = p;
          return {
            ...rest,
            likeCount: _count.likes,
            commentCount: _count.comments,
          };
        })
      : photos.map((p) => {
          const previewUrl = toCloudinaryProtectedPreviewUrl(
            p.twibbonUrl || p.rawUrl,
            480
          );
          const photoWithRelations = p as typeof p & {
            likes?: Array<{ id: string }>;
            comments?: Array<{
              id: string;
              content: string;
              createdAt: Date;
              visitor: { id: string; name: string };
            }>;
          };
          const { _count, likes, comments: rawComments, ...rest } =
            photoWithRelations;
          const typedComments = (rawComments ?? []) as Array<{
            id: string;
            content: string;
            createdAt: Date;
            visitor: { id: string; name: string };
          }>;
          return {
            ...rest,
            rawUrl: previewUrl,
            twibbonUrl: previewUrl,
            likeCount: _count.likes,
            commentCount: _count.comments,
            likedByMe: Boolean(likes && likes.length > 0),
            comments: typedComments.map((c) => {
              const isMine = Boolean(visitor && visitor.id === c.visitor.id);
              const expiresAtMs = c.createdAt.getTime() + deleteWindowMs;
              const withinWindow =
                deleteWindowMins > 0 && nowMs <= expiresAtMs;
              return {
                id: c.id,
                content: c.content,
                visitorName: c.visitor.name,
                isMine,
                canDelete: Boolean(isPublicAdmin || (isMine && withinWindow)),
                canDeleteByAdmin: isPublicAdmin,
                deleteExpiresAt:
                  isMine && deleteWindowMins > 0
                    ? new Date(expiresAtMs).toISOString()
                    : null,
                createdAt: c.createdAt.toISOString(),
              };
            }),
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
      commentDeleteWindowMinutes: deleteWindowMins,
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
