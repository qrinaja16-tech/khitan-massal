import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, getCurrentSession } from "@/lib/auth";
import { PublicGalleryClient } from "@/components/PublicGalleryClient";
import type { PhotoDto, TwibbonSessionDto } from "@/types/photobooth";

import { connection } from "next/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await connection();
  const currentUser = await getCurrentSession();
  let photos: PhotoDto[] = [];
  let sessions: TwibbonSessionDto[] = [];
  let activeSession: TwibbonSessionDto | null = null;

  try {
    await ensureBootstrapData();
    const [rawSessions, rawPhotos] = await Promise.all([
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
    ]);

    sessions = rawSessions;
    activeSession = rawSessions.find((s) => s.isActive) ?? rawSessions[0] ?? null;
    photos = rawPhotos.map((p) => ({
      ...p,
      capturedAt: p.capturedAt.toISOString(),
      twibbonAppliedAt: p.twibbonAppliedAt?.toISOString() ?? null,
      printedAt: p.printedAt?.toISOString() ?? null,
      pickedUpAt: p.pickedUpAt?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
    }));
  } catch {
    // Database might not be connected yet during initial setup
  }

  return (
    <PublicGalleryClient
      initialPhotos={photos}
      initialSessions={sessions}
      initialActiveSession={activeSession}
      currentUser={currentUser}
    />
  );
}
