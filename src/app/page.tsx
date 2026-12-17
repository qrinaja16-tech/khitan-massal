import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, getCurrentSession } from "@/lib/auth";
import {
  getAuthenticatedVisitor,
  mapPhotoCommentsForClient,
} from "@/lib/visitor-auth";
import { getAppSettings } from "@/lib/settings";
import { PublicGalleryClient } from "@/components/PublicGalleryClient";
import { toCloudinaryProtectedPreviewUrl } from "@/lib/format";
import type {
  PhotoDto,
  TwibbonSessionDto,
  VisitorDto,
} from "@/types/photobooth";

import { connection } from "next/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await connection();
  const [currentUser, initialVisitor] = await Promise.all([
    getCurrentSession(),
    getAuthenticatedVisitor(),
  ]);
  let photos: PhotoDto[] = [];
  let sessions: TwibbonSessionDto[] = [];
  let activeSession: TwibbonSessionDto | null = null;
  let photoPrice = 10000;
  let freeUntilEnabled = true;
  let freeUntilAt: string | null = "2026-12-26T17:00:00+07:00";
  let commentDeleteWindowMinutes = 10;

  try {
    await ensureBootstrapData();
    const [rawSessions, rawPhotos, appSettings] = await Promise.all([
      prisma.twibbonSession.findMany({
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      prisma.photo.findMany({
        where: { isPublished: true },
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
          comments: {
            orderBy: { createdAt: "desc" },
            take: 50,
            include: {
              visitor: {
                select: { id: true, name: true },
              },
            },
          },
          ...(initialVisitor
            ? {
                likes: {
                  where: { visitorId: initialVisitor.id },
                  select: { id: true },
                  take: 1,
                },
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      getAppSettings(),
    ]);

    photoPrice = appSettings.photoPrice;
    freeUntilEnabled = appSettings.freeUntilEnabled;
    freeUntilAt = appSettings.freeUntilAt;
    commentDeleteWindowMinutes = appSettings.commentDeleteWindowMinutes;
    const isAdmin = currentUser?.role === "ADMIN";
    sessions = rawSessions;
    activeSession = rawSessions.find((s) => s.isActive) ?? rawSessions[0] ?? null;
    photos = rawPhotos.map((p) => {
      const previewUrl = toCloudinaryProtectedPreviewUrl(
        p.twibbonUrl || p.rawUrl,
        480
      );
      const { _count, likes, comments: rawComments, ...rest } = p as typeof p & {
        likes?: Array<{ id: string }>;
      };
      return {
        ...rest,
        rawUrl: previewUrl,
        twibbonUrl: previewUrl,
        likeCount: _count.likes,
        commentCount: _count.comments,
        likedByMe: Boolean(likes && likes.length > 0),
        comments: mapPhotoCommentsForClient({
          comments: rawComments,
          visitorId: initialVisitor?.id,
          isAdmin,
          deleteWindowMinutes: commentDeleteWindowMinutes,
        }),
        capturedAt: p.capturedAt.toISOString(),
        twibbonAppliedAt: p.twibbonAppliedAt?.toISOString() ?? null,
        printedAt: p.printedAt?.toISOString() ?? null,
        pickedUpAt: p.pickedUpAt?.toISOString() ?? null,
        createdAt: p.createdAt.toISOString(),
      };
    });
  } catch {
    // Database might not be connected yet during initial setup
  }

  return (
    <PublicGalleryClient
      initialPhotos={photos}
      initialSessions={sessions}
      initialActiveSession={activeSession}
      currentUser={currentUser}
      initialVisitor={initialVisitor as VisitorDto | null}
      initialPhotoPrice={photoPrice}
      initialFreeUntilEnabled={freeUntilEnabled}
      initialFreeUntilAt={freeUntilAt}
      initialCommentDeleteWindowMinutes={commentDeleteWindowMinutes}
    />
  );
}
