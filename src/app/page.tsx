import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, getCurrentSession } from "@/lib/auth";
import { getAppSettings } from "@/lib/settings";
import { PublicGalleryClient } from "@/components/PublicGalleryClient";
import { toCloudinaryProtectedPreviewUrl } from "@/lib/format";
import type { PhotoDto, TwibbonSessionDto } from "@/types/photobooth";

import { connection } from "next/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await connection();
  const currentUser = await getCurrentSession();
  let photos: PhotoDto[] = [];
  let sessions: TwibbonSessionDto[] = [];
  let activeSession: TwibbonSessionDto | null = null;
  let photoPrice = 10000;
  let freeUntilEnabled = true;
  let freeUntilAt: string | null = "2026-12-26T17:00:00+07:00";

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
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      getAppSettings(),
    ]);

    photoPrice = appSettings.photoPrice;
    freeUntilEnabled = appSettings.freeUntilEnabled;
    freeUntilAt = appSettings.freeUntilAt;
    sessions = rawSessions;
    activeSession = rawSessions.find((s) => s.isActive) ?? rawSessions[0] ?? null;
    photos = rawPhotos.map((p) => {
      const previewUrl = toCloudinaryProtectedPreviewUrl(
        p.twibbonUrl || p.rawUrl,
        480
      );
      return {
        ...p,
        rawUrl: previewUrl,
        twibbonUrl: previewUrl,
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
      initialPhotoPrice={photoPrice}
      initialFreeUntilEnabled={freeUntilEnabled}
      initialFreeUntilAt={freeUntilAt}
    />
  );
}
