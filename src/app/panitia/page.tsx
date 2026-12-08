import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, requireRole } from "@/lib/auth";
import { formatQueueCode } from "@/lib/format";
import { PanitiaCaptureClient } from "@/components/PanitiaCaptureClient";
import type { PhotoDto, TwibbonSessionDto } from "@/types/photobooth";

export const dynamic = "force-dynamic";

export default async function PanitiaPage() {
  const session = await requireRole(["PANITIA", "ADMIN"]);
  if (!session) {
    redirect("/login?next=/panitia&required=PANITIA");
  }

  await ensureBootstrapData();

  const [dbUser, sessions, recentRaw, maxAgg] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.userId },
      select: { panitiaJob: true },
    }),
    prisma.twibbonSession.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.photo.findMany({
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
      take: 50,
    }),
    prisma.photo.aggregate({
      _max: { queueNumber: true },
    }),
  ]);

  const effectiveJob = dbUser?.panitiaJob ?? session.panitiaJob;

  const activeSession: TwibbonSessionDto | null =
    sessions.find((s) => s.isActive) ?? sessions[0] ?? null;

  const recentPhotos: PhotoDto[] = recentRaw.map((p) => ({
    ...p,
    capturedAt: p.capturedAt.toISOString(),
    twibbonAppliedAt: p.twibbonAppliedAt?.toISOString() ?? null,
    printedAt: p.printedAt?.toISOString() ?? null,
    pickedUpAt: p.pickedUpAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  }));

  const nextQueueCode = formatQueueCode((maxAgg._max.queueNumber ?? 0) + 1);

  return (
    <PanitiaCaptureClient
      operatorName={session.name}
      operatorRole={session.role}
      operatorJob={effectiveJob}
      initialActiveSession={activeSession}
      initialRecentPhotos={recentPhotos}
      initialNextQueueCode={nextQueueCode}
    />
  );
}
