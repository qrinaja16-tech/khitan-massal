import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import {
  deleteFromCloudinary,
  uploadJpgToCloudinary,
  validateJpgBuffer,
} from "@/lib/cloudinary";
import { recordActivity } from "@/lib/activity";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat menerapkan twibbon." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await prisma.photo.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Foto tidak ditemukan." },
        { status: 404 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const publishParam = formData.get("publish");
    const shouldPublish = publishParam !== "false";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File hasil twibbon JPG wajib disertakan." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    try {
      validateJpgBuffer(buffer, file.type);
    } catch (validationError) {
      return NextResponse.json(
        {
          error:
            validationError instanceof Error
              ? validationError.message
              : "File twibbon bukan JPG yang valid.",
        },
        { status: 400 }
      );
    }

    const uploadResult = await uploadJpgToCloudinary(buffer, {
      subfolder: "twibbon",
      publicId: `${existing.queueCode}_twibbon_${Date.now()}`,
    });

    if (existing.twibbonPublicId) {
      await deleteFromCloudinary(existing.twibbonPublicId);
    }

    const updated = await prisma.photo.update({
      where: { id },
      data: {
        twibbonUrl: uploadResult.url,
        twibbonPublicId: uploadResult.publicId,
        status:
          existing.status === "SELESAI_CETAK" ? "SELESAI_CETAK" : "SIAP_CETAK",
        isPublished: shouldPublish,
        twibbonAppliedAt: new Date(),
        width: uploadResult.width || existing.width,
        height: uploadResult.height || existing.height,
        fileSizeBytes: uploadResult.bytes || buffer.byteLength,
      },
      include: {
        session: true,
      },
    });

    void recordActivity({
      action: "Terapkan Twibbon",
      category: "PHOTO",
      actor: admin.name,
      role: admin.role,
      targetCode: updated.queueCode,
      detail: `Twibbon diterapkan ke #${updated.queueCode}.JPG${
        shouldPublish ? " & dipublikasikan" : ""
      }`,
      request,
    });

    return NextResponse.json({ photo: updated });
  } catch (error) {
    console.error("POST /api/photos/[id]/twibbon error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan hasil twibbon JPG.",
      },
      { status: 500 }
    );
  }
}
