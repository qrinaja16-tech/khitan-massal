import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  extractClientIp,
  parseDeviceInfo,
  recordActivity,
} from "@/lib/activity";
import {
  attachVisitorCookie,
  getAuthenticatedVisitor,
  getOrCreateDeviceVisitor,
} from "@/lib/visitor-auth";
import { getAppSettings } from "@/lib/settings";
import { isIpBlocked } from "@/lib/blocked-ip";
import { photoCommentSchema } from "@/lib/validations";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/jwt";

const socialActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("like") }),
  z.object({ action: z.literal("share") }),
  z.object({
    action: z.literal("comment"),
    content: photoCommentSchema,
  }),
]);

const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
const socialAttempts = new Map<string, { count: number; resetAt: number }>();

function allowRate(ip: string): boolean {
  const now = Date.now();
  if (socialAttempts.size > 500) {
    for (const [k, v] of socialAttempts.entries()) {
      if (v.resetAt <= now) socialAttempts.delete(k);
    }
  }
  const entry = socialAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    socialAttempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) return false;
  entry.count += 1;
  return true;
}

const PHOTO_ID_REGEX = /^[a-zA-Z0-9_-]{5,64}$/;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || !PHOTO_ID_REGEX.test(id)) {
      return NextResponse.json({ error: "ID foto tidak valid." }, { status: 400 });
    }

    const adminToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const [visitor, adminSession, appSettings] = await Promise.all([
      getAuthenticatedVisitor(request),
      adminToken ? verifySessionToken(adminToken) : Promise.resolve(null),
      getAppSettings(),
    ]);
    const isAdmin = adminSession?.role === "ADMIN";
    const deleteWindowMinutes = appSettings.commentDeleteWindowMinutes;
    const deleteWindowMs = deleteWindowMinutes * 60_000;
    const nowMs = Date.now();

    const [likeCount, likedRow, comments] = await Promise.all([
      prisma.photoLike.count({ where: { photoId: id } }),
      visitor
        ? prisma.photoLike.findUnique({
            where: {
              photoId_visitorId: { photoId: id, visitorId: visitor.id },
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      prisma.photoComment.findMany({
        where: { photoId: id },
        orderBy: { createdAt: "desc" },
        take: 150,
        include: {
          visitor: { select: { id: true, name: true } },
        },
      }),
    ]);

    return NextResponse.json({
      photoId: id,
      likeCount,
      commentCount: comments.length,
      likedByMe: Boolean(likedRow),
      commentDeleteWindowMinutes: deleteWindowMinutes,
      visitor,
      comments: comments.map((c) => {
        const isMine = Boolean(visitor && visitor.id === c.visitor.id);
        const expiresAtMs = c.createdAt.getTime() + deleteWindowMs;
        const withinWindow = deleteWindowMinutes > 0 && nowMs <= expiresAtMs;
        return {
          id: c.id,
          content: c.content,
          visitorName: c.visitor.name,
          ipAddress: isAdmin ? c.ipAddress : undefined,
          isMine,
          canDelete: Boolean(isAdmin || (isMine && withinWindow)),
          canDeleteByAdmin: isAdmin,
          deleteExpiresAt:
            isMine && deleteWindowMinutes > 0
              ? new Date(expiresAtMs).toISOString()
              : null,
          createdAt: c.createdAt.toISOString(),
        };
      }),
    });
  } catch (error) {
    console.error("[PHOTO_SOCIAL_GET_ERROR]", error);
    return NextResponse.json(
      { error: "Gagal memuat data like & komentar." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = extractClientIp(request);
  const device = parseDeviceInfo(request.headers.get("user-agent"));
  if (await isIpBlocked(ip)) {
    return NextResponse.json(
      { error: "Akses interaksi dari perangkat ini sedang dibatasi oleh Admin." },
      { status: 403 }
    );
  }
  if (!allowRate(ip)) {
    return NextResponse.json(
      { error: "Terlalu banyak aktivitas. Tunggu sebentar lalu coba lagi." },
      { status: 429 }
    );
  }

  try {
    const { id } = await context.params;
    if (!id || !PHOTO_ID_REGEX.test(id)) {
      return NextResponse.json({ error: "ID foto tidak valid." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = socialActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Input ditolak: maksimal 100 karakter dan tidak boleh mengandung kode HTML/PHP/SQL.",
        },
        { status: 400 }
      );
    }

    const photo = await prisma.photo.findUnique({
      where: { id },
      select: { id: true, queueCode: true, participantName: true },
    });
    if (!photo) {
      return NextResponse.json(
        { error: "Foto tidak ditemukan." },
        { status: 404 }
      );
    }

    // SHARE bebas langsung tanpa perlu membuat record baru
    if (parsed.data.action === "share") {
      const existingVisitor = await getAuthenticatedVisitor(request);
      void recordActivity({
        action: "Bagikan Foto",
        category: "SOCIAL",
        actor: existingVisitor ? existingVisitor.name : "Pengunjung Publik",
        role: "USER",
        targetCode: photo.queueCode,
        detail: `Membagikan link foto #${photo.queueCode}${
          photo.participantName ? ` (${photo.participantName})` : ""
        } • IP: ${ip}`,
        request,
        ipAddress: ip,
        deviceInfo: device,
      });
      return NextResponse.json({ ok: true });
    }

    // LIKE & COMMENT langsung otomatis pakai ID HP (`user-{3kode}`) tanpa login!
    const { visitor, token } = await getOrCreateDeviceVisitor(request);

    if (parsed.data.action === "like") {
      const existingLike = await prisma.photoLike.findUnique({
        where: {
          photoId_visitorId: { photoId: photo.id, visitorId: visitor.id },
        },
        select: { id: true },
      });

      let liked = false;
      if (existingLike) {
        await prisma.photoLike.delete({ where: { id: existingLike.id } });
        liked = false;
      } else {
        await prisma.photoLike.create({
          data: {
            photoId: photo.id,
            visitorId: visitor.id,
            ipAddress: ip,
            deviceInfo: device,
          },
        });
        liked = true;
      }

      const likeCount = await prisma.photoLike.count({
        where: { photoId: photo.id },
      });

      void recordActivity({
        action: liked ? "Like Foto" : "Batal Like Foto",
        category: "SOCIAL",
        actor: visitor.name,
        role: "USER",
        targetCode: photo.queueCode,
        detail: `${visitor.name} ${
          liked ? "menyukai" : "membatalkan like pada"
        } foto #${photo.queueCode}${
          photo.participantName ? ` (${photo.participantName})` : ""
        } • IP: ${ip}`,
        request,
        ipAddress: ip,
        deviceInfo: device,
      });

      const response = NextResponse.json({
        likedByMe: liked,
        likeCount,
        visitor,
      });
      attachVisitorCookie(response, token);
      return response;
    }

    // COMMENT (maks. 100 karakter, anti-HTML/PHP/SQLi)
    const [created, appSettings] = await Promise.all([
      prisma.photoComment.create({
        data: {
          photoId: photo.id,
          visitorId: visitor.id,
          content: parsed.data.content,
          ipAddress: ip,
          deviceInfo: device,
        },
        include: {
          visitor: { select: { id: true, name: true } },
        },
      }),
      getAppSettings(),
    ]);

    const commentCount = await prisma.photoComment.count({
      where: { photoId: photo.id },
    });

    const deleteWindowMinutes = appSettings.commentDeleteWindowMinutes;
    const deleteExpiresAt =
      deleteWindowMinutes > 0
        ? new Date(
            created.createdAt.getTime() + deleteWindowMinutes * 60_000
          ).toISOString()
        : null;

    void recordActivity({
      action: "Komentar Foto",
      category: "SOCIAL",
      actor: visitor.name,
      role: "USER",
      targetCode: photo.queueCode,
      detail: `${visitor.name} berkomentar di #${photo.queueCode}: "${created.content}" • IP: ${ip}`,
      request,
      ipAddress: ip,
      deviceInfo: device,
    });

    const response = NextResponse.json(
      {
        visitor,
        comment: {
          id: created.id,
          content: created.content,
          visitorName: created.visitor.name,
          isMine: true,
          canDelete: deleteWindowMinutes > 0,
          canDeleteByAdmin: false,
          deleteExpiresAt,
          createdAt: created.createdAt.toISOString(),
        },
        commentCount,
        commentDeleteWindowMinutes: deleteWindowMinutes,
      },
      { status: 201 }
    );
    attachVisitorCookie(response, token);
    return response;
  } catch (error) {
    console.error("[PHOTO_SOCIAL_POST_ERROR]", error);
    return NextResponse.json(
      { error: "Gagal memproses interaksi foto." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = extractClientIp(request);
  const device = parseDeviceInfo(request.headers.get("user-agent"));
  try {
    const { id } = await context.params;
    const commentId = request.nextUrl.searchParams.get("commentId")?.trim() || "";
    if (!id || !PHOTO_ID_REGEX.test(id) || !PHOTO_ID_REGEX.test(commentId)) {
      return NextResponse.json(
        { error: "Parameter komentar tidak valid." },
        { status: 400 }
      );
    }

    const adminToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const [visitor, adminSession, appSettings] = await Promise.all([
      getAuthenticatedVisitor(request),
      adminToken ? verifySessionToken(adminToken) : Promise.resolve(null),
      getAppSettings(),
    ]);
    const isAdmin = adminSession?.role === "ADMIN";

    if (!visitor && !isAdmin) {
      return NextResponse.json({ error: "Tidak diizinkan." }, { status: 401 });
    }

    const comment = await prisma.photoComment.findUnique({
      where: { id: commentId },
      include: {
        photo: { select: { queueCode: true } },
        visitor: { select: { name: true } },
      },
    });

    if (!comment || comment.photoId !== id) {
      return NextResponse.json(
        { error: "Komentar tidak ditemukan." },
        { status: 404 }
      );
    }

    if (!isAdmin && comment.visitorId !== visitor?.id) {
      return NextResponse.json(
        { error: "Anda hanya bisa menghapus komentar milik sendiri." },
        { status: 403 }
      );
    }

    if (!isAdmin) {
      const limitMins = appSettings.commentDeleteWindowMinutes;
      if (limitMins <= 0) {
        return NextResponse.json(
          { error: "Komentar yang sudah dikirim tidak dapat dihapus." },
          { status: 403 }
        );
      }
      const deadlineMs = comment.createdAt.getTime() + limitMins * 60_000;
      if (Date.now() > deadlineMs) {
        return NextResponse.json(
          {
            error: `Batas waktu hapus komentar (${limitMins} menit) sudah berakhir.`,
          },
          { status: 403 }
        );
      }
    }

    await prisma.photoComment.delete({ where: { id: comment.id } });
    const commentCount = await prisma.photoComment.count({
      where: { photoId: id },
    });

    void recordActivity({
      action: isAdmin ? "Moderasi Hapus Komentar" : "Hapus Komentar",
      category: "SOCIAL",
      actor: isAdmin ? adminSession.name : visitor!.name,
      role: isAdmin ? "ADMIN" : "USER",
      targetCode: comment.photo.queueCode,
      detail: `Menghapus komentar dari ${comment.visitor.name} di #${comment.photo.queueCode}: "${comment.content}" • IP: ${ip}`,
      request,
      ipAddress: ip,
      deviceInfo: device,
    });

    return NextResponse.json({ ok: true, commentCount });
  } catch (error) {
    console.error("[PHOTO_SOCIAL_DELETE_ERROR]", error);
    return NextResponse.json(
      { error: "Gagal menghapus komentar." },
      { status: 500 }
    );
  }
}
