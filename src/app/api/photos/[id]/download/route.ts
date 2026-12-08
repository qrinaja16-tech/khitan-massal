import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const variant = searchParams.get("variant") || "final";

    const photo = await prisma.photo.findUnique({
      where: { id },
    });

    if (!photo) {
      return NextResponse.json(
        { error: "Foto tidak ditemukan." },
        { status: 404 }
      );
    }

    if (!photo.isPublished) {
      const session = await getCurrentSession();
      if (!session || (session.role !== "ADMIN" && session.role !== "PANITIA")) {
        return NextResponse.json(
          { error: "Foto belum dipublikasikan." },
          { status: 403 }
        );
      }
    }

    const targetUrl =
      variant === "raw"
        ? photo.rawUrl
        : photo.twibbonUrl || photo.rawUrl;

    const upstream = await fetch(targetUrl);
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Gagal mengambil file JPG dari penyimpanan." },
        { status: 502 }
      );
    }

    const arrayBuffer = await upstream.arrayBuffer();
    const safeName = photo.participantName
      ? photo.participantName
          .trim()
          .replace(/[^a-zA-Z0-9\s-]/g, "")
          .replace(/\s+/g, "-")
          .slice(0, 40)
      : "";
    const baseName = safeName
      ? `${photo.queueCode}-${safeName}`
      : photo.queueCode;
    const filename =
      variant === "raw" ? `${baseName}-raw.jpg` : `${baseName}.jpg`;

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (error) {
    console.error("GET /api/photos/[id]/download error:", error);
    return NextResponse.json(
      { error: "Gagal mengunduh file JPG." },
      { status: 500 }
    );
  }
}
