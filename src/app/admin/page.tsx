import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, requireRole } from "@/lib/auth";
import { getAppSettings } from "@/lib/settings";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import type {
  PhotoCounts,
  PhotoDto,
  TwibbonSessionDto,
} from "@/types/photobooth";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await requireRole(["ADMIN"]);
  if (!session) {
    redirect("/login?next=/admin&required=ADMIN");
  }

  await ensureBootstrapData();

  const [rawSessions, rawPhotos, countsRaw, appSettings, umumVisits, umumVisitIps] =
    await Promise.all([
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
        take: 100,
      }),
      prisma.photo.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      getAppSettings(),
      prisma.activityLog.count({
        where: {
          OR: [
            { category: "UMUM_VISIT" },
            { category: "VISIT", targetCode: "UMUM" },
          ],
        },
      }),
      prisma.activityLog.findMany({
        where: {
          OR: [
            { category: "UMUM_VISIT" },
            { category: "VISIT", targetCode: "UMUM" },
          ],
        },
        select: { ipAddress: true },
        distinct: ["ipAddress"],
      }),
    ]);

  const counts: PhotoCounts = {
    MENUNGGU_TWIBBON: 0,
    SIAP_CETAK: 0,
    SELESAI_CETAK: 0,
    TOTAL: 0,
  };
  for (const row of countsRaw) {
    counts[row.status] = row._count._all;
    counts.TOTAL += row._count._all;
  }

  const sessions: TwibbonSessionDto[] = rawSessions;
  const activeSession =
    rawSessions.find((s) => s.isActive) ?? rawSessions[0] ?? null;

  const photos: PhotoDto[] = rawPhotos.map((p) => ({
    ...p,
    capturedAt: p.capturedAt.toISOString(),
    twibbonAppliedAt: p.twibbonAppliedAt?.toISOString() ?? null,
    printedAt: p.printedAt?.toISOString() ?? null,
    pickedUpAt: p.pickedUpAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  }));

  return (
    <AdminDashboardClient
      operatorName={session.name}
      initialPhotos={photos}
      initialSessions={sessions}
      initialActiveSession={activeSession}
      initialCounts={counts}
      initialPhotoPrice={appSettings.photoPrice}
      initialMedicalWhatsapp={appSettings.medicalWhatsapp}
      initialFreeUntilEnabled={appSettings.freeUntilEnabled}
      initialFreeUntilAt={appSettings.freeUntilAt}
      initialCommentDeleteWindowMinutes={appSettings.commentDeleteWindowMinutes}
      initialUmum={{
        isOpen: appSettings.umumIsOpen,
        registeredCount: appSettings.umumRegisteredCount,
        quota: appSettings.umumQuota,
        admin1Name: appSettings.umumAdmin1Name,
        admin1Phone: appSettings.umumAdmin1Phone,
        admin2Name: appSettings.umumAdmin2Name,
        admin2Phone: appSettings.umumAdmin2Phone,
        closedMessage: appSettings.umumClosedMessage,
        visits: umumVisits,
        uniqueVisitors: umumVisitIps.length,
      }}
    />
  );
}
