import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, requireRole } from "@/lib/auth";
import {
  uploadJpgToCloudinary,
  validateJpgBuffer,
} from "@/lib/cloudinary";
import { formatQueueCode } from "@/lib/format";
import { recordActivity } from "@/lib/activity";

export async function POST(request: Request) {
  try {
    const staff = await requireRole(["PANITIA", "ADMIN"]);
    if (!staff) {
      return NextResponse.json(
        { error: "Akses ditolak. Login sebagai Panitia atau Admin." },
        { status: 401 }
      );
    }
    if (
      staff.role === "PANITIA" &&
      staff.panitiaJob !== "CAPTURE" &&
      staff.panitiaJob !== "ALL"
    ) {
      return NextResponse.json(
        { error: "Akun Anda ditugaskan untuk Pengambilan Foto, bukan Pengambilan Gambar." },
        { status: 403 }
      );
    }

    await ensureBootstrapData();

    const formData = await request.formData();
    const file = formData.get("file");
    const requestedSessionId = formData.get("sessionId");
    const deviceLabelRaw = formData.get("deviceLabel");
    const participantNameRaw = formData.get("participantName");
    const parentWhatsappRaw = formData.get("parentWhatsapp");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File foto JPG wajib disertakan." },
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
              : "File bukan format JPG yang valid.",
        },
        { status: 400 }
      );
    }

    let session =
      typeof requestedSessionId === "string" && requestedSessionId
        ? await prisma.twibbonSession.findUnique({
            where: { id: requestedSessionId },
          })
        : null;

    if (!session) {
      session = await prisma.twibbonSession.findFirst({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
      });
    }

    if (!session) {
      session = await prisma.twibbonSession.findFirst({
        orderBy: { sortOrder: "asc" },
      });
    }

    if (!session) {
      return NextResponse.json(
        { error: "Belum ada sesi twibbon yang tersedia." },
        { status: 400 }
      );
    }

    const maxAgg = await prisma.photo.aggregate({
      _max: { queueNumber: true },
    });
    const queueNumber = (maxAgg._max.queueNumber ?? 0) + 1;
    const queueCode = formatQueueCode(queueNumber);
    const timestamp = Date.now();

    const uploadResult = await uploadJpgToCloudinary(buffer, {
      subfolder: "raw",
      publicId: `${queueCode}_${timestamp}`,
    });

    const deviceLabel =
      typeof deviceLabelRaw === "string" && deviceLabelRaw.trim()
        ? deviceLabelRaw.trim().slice(0, 80)
        : "Outdoor • Kamera / HP";

    const participantName =
      typeof participantNameRaw === "string" && participantNameRaw.trim()
        ? participantNameRaw.trim().slice(0, 80)
        : null;

    let parentWhatsapp: string | null = null;
    if (typeof parentWhatsappRaw === "string" && parentWhatsappRaw.trim()) {
      const digits = parentWhatsappRaw.replace(/\D/g, "");
      if (digits.length >= 8) {
        parentWhatsapp = digits.startsWith("0")
          ? `62${digits.slice(1)}`
          : digits;
      }
    }

    const photo = await prisma.photo.create({
      data: {
        queueCode,
        queueNumber,
        rawUrl: uploadResult.url,
        rawPublicId: uploadResult.publicId,
        status: "MENUNGGU_TWIBBON",
        isPublished: false,
        participantName,
        parentWhatsapp,
        capturedBy: staff.name,
        deviceLabel,
        width: uploadResult.width || 1080,
        height: uploadResult.height || 1440,
        fileSizeBytes: uploadResult.bytes || buffer.byteLength,
        sessionId: session.id,
      },
      include: {
        session: true,
      },
    });

    void recordActivity({
      action: "Upload Foto JPG",
      category: "PHOTO",
      actor: staff.name,
      role: staff.role,
      targetCode: photo.queueCode,
      detail: `Foto #${photo.queueCode}.JPG${
        participantName ? ` (${participantName})` : ""
      } diunggah dari ${deviceLabel}`,
      request,
    });

    return NextResponse.json({ photo }, { status: 201 });
  } catch (error) {
    console.error("POST /api/photos/upload error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal mengunggah foto JPG.",
      },
      { status: 500 }
    );
  }
}
