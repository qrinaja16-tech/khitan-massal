import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { deleteFromCloudinary } from "@/lib/cloudinary";
import { recordActivity } from "@/lib/activity";

const patchPhotoSchema = z.object({
  status: z
    .enum(["MENUNGGU_TWIBBON", "SIAP_CETAK", "SELESAI_CETAK"])
    .optional(),
  isPublished: z.boolean().optional(),
  isPickedUp: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await requireRole(["ADMIN", "PANITIA"]);
    if (!staff) {
      return NextResponse.json(
        { error: "Akses ditolak. Login sebagai Panitia atau Admin." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchPhotoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data pembaruan tidak valid." },
        { status: 400 }
      );
    }

    const { status, isPublished, isPickedUp } = parsed.data;
    if (
      staff.role !== "ADMIN" &&
      (status !== undefined || isPublished !== undefined)
    ) {
      return NextResponse.json(
        { error: "Hanya Admin yang dapat mengubah status cetak atau publikasi." },
        { status: 403 }
      );
    }
    if (
      staff.role === "PANITIA" &&
      isPickedUp !== undefined &&
      staff.panitiaJob !== "PICKUP" &&
      staff.panitiaJob !== "ALL"
    ) {
      return NextResponse.json(
        {
          error:
            staff.panitiaJob === "NONE"
              ? "Akun Anda saat ini berstatus Nonaktif (Tanpa Tugas). Hubungi Admin."
              : "Akun Anda ditugaskan untuk Foto Outdoor, bukan Pengambilan Foto.",
        },
        { status: 403 }
      );
    }

    const updated = await prisma.photo.update({
      where: { id },
      data: {
        ...(status !== undefined ? { status } : {}),
        ...(status === "SELESAI_CETAK"
          ? { printedAt: new Date() }
          : status !== undefined
          ? { printedAt: null }
          : {}),
        ...(isPublished !== undefined ? { isPublished } : {}),
        ...(isPickedUp !== undefined
          ? {
              isPickedUp,
              pickedUpAt: isPickedUp ? new Date() : null,
            }
          : {}),
      },
      include: { session: true },
    });

    const changes: string[] = [];
    if (status !== undefined) changes.push(`Status: ${status}`);
    if (isPublished !== undefined)
      changes.push(isPublished ? "Publikasi: Tampil" : "Publikasi: Privat");
    if (isPickedUp !== undefined)
      changes.push(
        isPickedUp ? "Pengambilan: Sudah Diambil" : "Pengambilan: Belum Diambil"
      );

    void recordActivity({
      action: isPickedUp !== undefined ? "Status Pengambilan" : "Update Status Foto",
      category: "PRINT",
      actor: staff.name,
      role: staff.role,
      targetCode: updated.queueCode,
      detail: `#${updated.queueCode}.JPG — ${changes.join(", ")}`,
      request,
    });

    return NextResponse.json({ photo: updated });
  } catch (error) {
    console.error("PATCH /api/photos/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui status foto." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat menghapus foto." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await prisma.photo.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Foto tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.photo.delete({ where: { id } });

    void recordActivity({
      action: "Hapus Foto",
      category: "PHOTO",
      actor: admin.name,
      role: admin.role,
      targetCode: existing.queueCode,
      detail: `Menghapus foto #${existing.queueCode}.JPG${
        existing.participantName ? ` (${existing.participantName})` : ""
      }`,
      request,
    });

    // Clean up Cloudinary assets in background so delete response is instant
    void Promise.all([
      deleteFromCloudinary(existing.rawPublicId),
      existing.twibbonPublicId
        ? deleteFromCloudinary(existing.twibbonPublicId)
        : Promise.resolve(),
    ]);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/photos/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus foto." },
      { status: 500 }
    );
  }
}
