import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureBootstrapData, requireRole } from "@/lib/auth";
import { uploadJpgToCloudinary } from "@/lib/cloudinary";
import { formatQueueCode } from "@/lib/format";
import { recordActivity } from "@/lib/activity";
import {
  generateParticipantSlug,
  uploadMetadataSchema,
} from "@/lib/validations";

const MAX_FILE_SIZE_BYTES = Math.floor(4.5 * 1024 * 1024); // 4.5 MB (batas serverless Vercel)
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png"]);
const FORBIDDEN_EXT_REGEX =
  /\.(php|phtml|phar|svg|svgz|html|htm|js|mjs|exe|sh|bat)(\.|$)/i;

function validateStrictImageUpload(file: File, buffer: Buffer): string | null {
  if (FORBIDDEN_EXT_REGEX.test(file.name)) {
    return "Nama atau ekstensi file tidak diizinkan.";
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return "Format file tidak didukung. Hanya JPEG atau PNG yang diizinkan.";
  }

  if (buffer.byteLength === 0) {
    return "File gambar kosong.";
  }

  if (buffer.byteLength > MAX_FILE_SIZE_BYTES) {
    return "Ukuran file melebihi batas maksimal 4.5 MB.";
  }

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (file.type === "image/jpeg" && !isJpeg) {
    return "Konten file bukan gambar JPEG asli.";
  }

  if (file.type === "image/png" && !isPng) {
    return "Konten file bukan gambar PNG asli.";
  }

  // Tolak file PHP / SVG / HTML yang disamarkan (polyglot payload)
  const sampleText = buffer.subarray(0, 4096).toString("latin1").toLowerCase();
  if (
    sampleText.includes("<?php") ||
    sampleText.includes("<svg") ||
    sampleText.includes("<script") ||
    sampleText.includes("<!doctype html")
  ) {
    return "File ditolak karena mengandung konten berbahaya.";
  }

  return null;
}

export async function POST(request: NextRequest) {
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
        {
          error:
            staff.panitiaJob === "NONE"
              ? "Akun Anda saat ini berstatus Nonaktif (Tanpa Tugas). Hubungi Admin."
              : "Akun Anda ditugaskan untuk Pengambilan Foto, bukan Foto Outdoor.",
        },
        { status: 403 }
      );
    }

    await ensureBootstrapData();

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File foto (JPEG/PNG) wajib disertakan." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const fileValidationError = validateStrictImageUpload(file, buffer);
    if (fileValidationError) {
      return NextResponse.json({ error: fileValidationError }, { status: 400 });
    }

    const metaParsed = uploadMetadataSchema.safeParse({
      participantName: String(formData.get("participantName") ?? ""),
      parentWhatsapp: String(formData.get("parentWhatsapp") ?? ""),
      sessionId: formData.get("sessionId")
        ? String(formData.get("sessionId"))
        : undefined,
      deviceLabel: formData.get("deviceLabel")
        ? String(formData.get("deviceLabel"))
        : undefined,
    });

    if (!metaParsed.success) {
      return NextResponse.json(
        {
          error:
            metaParsed.error.issues[0]?.message || "Data peserta tidak valid.",
        },
        { status: 400 }
      );
    }

    const { participantName, parentWhatsapp, sessionId, deviceLabel } =
      metaParsed.data;

    let session = sessionId
      ? await prisma.twibbonSession.findUnique({ where: { id: sessionId } })
      : null;

    if (!session) {
      session =
        (await prisma.twibbonSession.findFirst({
          where: { isActive: true },
          orderBy: { sortOrder: "asc" },
        })) ??
        (await prisma.twibbonSession.findFirst({
          orderBy: { sortOrder: "asc" },
        }));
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
    let slug = generateParticipantSlug(participantName, queueNumber);
    const existingSlug = await prisma.photo.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existingSlug) {
      slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    }
    const timestamp = Date.now();

    const uploadResult = await uploadJpgToCloudinary(buffer, {
      subfolder: "raw",
      publicId: `${queueCode}_${timestamp}`,
    });

    const photo = await prisma.photo.create({
      data: {
        slug,
        queueCode,
        queueNumber,
        rawUrl: uploadResult.url,
        rawPublicId: uploadResult.publicId,
        status: "MENUNGGU_TWIBBON",
        isPublished: false,
        participantName: participantName || null,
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
      } [${slug}] diunggah dari ${deviceLabel}`,
      request,
    });

    return NextResponse.json({ photo }, { status: 201 });
  } catch (error) {
    console.error("[PHOTO_UPLOAD_ERROR]", error);
    return NextResponse.json(
      { error: "Gagal mengunggah foto. Silakan coba lagi." },
      { status: 500 }
    );
  }
}
