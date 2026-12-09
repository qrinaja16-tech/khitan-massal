import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

const updateSessionSchema = z.object({
  name: z.string().trim().min(3).max(100).optional(),
  shortLabel: z.string().trim().min(2).max(40).optional(),
  timeRange: z.string().trim().min(3).max(50).optional(),
  framePreset: z.string().trim().optional(),
  frameUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("https://"), "URL frame harus menggunakan HTTPS.")
    .nullable()
    .optional()
    .or(z.literal("")),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat mengubah sesi." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data pembaruan tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const session = await prisma.$transaction(async (tx) => {
      if (data.isActive === true) {
        await tx.twibbonSession.updateMany({
          where: { id: { not: id } },
          data: { isActive: false },
        });
      }

      return tx.twibbonSession.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.shortLabel !== undefined
            ? { shortLabel: data.shortLabel }
            : {}),
          ...(data.timeRange !== undefined
            ? { timeRange: data.timeRange }
            : {}),
          ...(data.framePreset !== undefined
            ? { framePreset: data.framePreset }
            : {}),
          ...(data.frameUrl !== undefined
            ? { frameUrl: data.frameUrl || null }
            : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });
    });

    return NextResponse.json({ session });
  } catch (error) {
    console.error("PATCH /api/sessions/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui sesi twibbon." },
      { status: 500 }
    );
  }
}
