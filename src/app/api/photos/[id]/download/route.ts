import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";
import { getAppSettings } from "@/lib/settings";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const variant = searchParams.get("variant") || "final";
    const downloadToken = (searchParams.get("token") || "").trim();

    const photo = await prisma.photo.findUnique({
      where: { id },
    });

    if (!photo) {
      return NextResponse.json(
        { error: "Foto tidak ditemukan." },
        { status: 404 }
      );
    }

    const session = await getCurrentSession();
    const isStaff =
      Boolean(session) &&
      (session?.role === "ADMIN" || session?.role === "PANITIA");

    if (!isStaff) {
      const settings = await getAppSettings();
      if (settings.effectivePhotoPrice > 0) {
        // Pengunjung publik WAJIB melampirkan token pembayaran QRIS yang berstatus PAID
        if (
          !downloadToken ||
          downloadToken.length < 16 ||
          downloadToken.length > 128
        ) {
          return NextResponse.json(
            {
              error:
                "Pembayaran QRIS diperlukan sebelum mengunduh foto kualitas HD.",
            },
            { status: 402 }
          );
        }

        const paidOrder = await prisma.paymentOrder.findFirst({
          where: {
            photoId: photo.id,
            downloadToken,
            status: "PAID",
          },
          select: { id: true },
        });

        if (!paidOrder) {
          return NextResponse.json(
            {
              error:
                "Pembayaran belum lunas atau token unduhan tidak valid. Silakan selesaikan pembayaran QRIS.",
            },
            { status: 402 }
          );
        }
      }
    }

    const targetUrl =
      variant === "raw" && isStaff
        ? photo.rawUrl
        : photo.twibbonUrl || photo.rawUrl;

    if (!targetUrl.startsWith("https://res.cloudinary.com/")) {
      return NextResponse.json(
        { error: "Sumber gambar tidak valid." },
        { status: 400 }
      );
    }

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
      variant === "raw" && isStaff ? `${baseName}-raw.jpg` : `${baseName}.jpg`;

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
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
