import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import {
  uploadPngToCloudinary,
  validatePngBuffer,
} from "@/lib/cloudinary";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat mengunggah twibbon." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await prisma.twibbonSession.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Sesi twibbon tidak ditemukan." },
        { status: 404 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File PNG twibbon wajib disertakan." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    try {
      validatePngBuffer(buffer, file.type);
    } catch (validationError) {
      return NextResponse.json(
        {
          error:
            validationError instanceof Error
              ? validationError.message
              : "File bukan format PNG yang valid.",
        },
        { status: 400 }
      );
    }

    const uploadResult = await uploadPngToCloudinary(buffer, {
      publicId: `${existing.code}_frame_${Date.now()}`,
    });

    const session = await prisma.twibbonSession.update({
      where: { id },
      data: {
        frameUrl: uploadResult.url,
      },
    });

    return NextResponse.json({ session });
  } catch (error) {
    console.error("POST /api/sessions/[id]/frame error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal mengunggah frame PNG twibbon.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const session = await prisma.twibbonSession.update({
      where: { id },
      data: { frameUrl: null },
    });

    return NextResponse.json({ session });
  } catch (error) {
    console.error("DELETE /api/sessions/[id]/frame error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus frame custom twibbon." },
      { status: 500 }
    );
  }
}
