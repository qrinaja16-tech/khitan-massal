import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function GET() {
  const admin = await requireRole(["ADMIN"]);
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  try {
    const comments = await prisma.photoComment.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        photo: {
          select: { id: true, queueCode: true, participantName: true },
        },
        visitor: {
          select: { name: true },
        },
      },
    });

    return NextResponse.json({
      comments: comments.map((c) => ({
        id: c.id,
        photoId: c.photo.id,
        queueCode: c.photo.queueCode,
        participantName: c.photo.participantName,
        visitorName: c.visitor.name,
        content: c.content,
        ipAddress: c.ipAddress,
        deviceInfo: c.deviceInfo,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("GET /api/admin/comments error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar komentar." },
      { status: 500 }
    );
  }
}
