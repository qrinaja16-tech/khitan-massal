import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireRole } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";
import {
  containsHtmlOrPhpPayload,
  staffPasswordSchema,
} from "@/lib/validations";

const patchUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .refine((val) => !containsHtmlOrPhpPayload(val), {
      message: "Nama tidak boleh mengandung kode atau file HTML/PHP.",
    })
    .optional(),
  panitiaJob: z.enum(["CAPTURE", "PICKUP", "ALL", "NONE"]).optional(),
  password: staffPasswordSchema.optional(),
});

export async function PATCH(
  request: Request,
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
    const body = await request.json();
    const parsed = patchUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data tidak valid." },
        { status: 400 }
      );
    }

    const { name, panitiaJob, password } = parsed.data;
    const passwordHash = password ? await hashPassword(password) : undefined;

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(panitiaJob !== undefined ? { panitiaJob } : {}),
        ...(passwordHash !== undefined ? { passwordHash } : {}),
      },
      select: {
        id: true,
        username: true,
        phone: true,
        name: true,
        role: true,
        panitiaJob: true,
        createdAt: true,
      },
    });

    void recordActivity({
      action: password ? "Reset Password Anggota" : "Update Anggota",
      category: "AUTH",
      actor: admin.name,
      role: admin.role,
      detail: password
        ? `Mengisi ulang password akun ${updated.name} (${updated.phone || updated.username})`
        : `Memperbarui data ${updated.name} (Tugas: ${updated.panitiaJob})`,
      request,
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    console.error("PATCH /api/users/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui anggota." },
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
        { error: "Akses ditolak." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    if (id === admin.userId) {
      return NextResponse.json(
        { error: "Tidak dapat menghapus akun Anda sendiri yang sedang aktif." },
        { status: 400 }
      );
    }

    const target = await prisma.user.delete({
      where: { id },
      select: { name: true, username: true, phone: true },
    });

    void recordActivity({
      action: "Hapus Anggota",
      category: "AUTH",
      actor: admin.name,
      role: admin.role,
      detail: `Menghapus akun ${target.name} (${target.phone || target.username})`,
      request,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/users/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus anggota." },
      { status: 500 }
    );
  }
}
