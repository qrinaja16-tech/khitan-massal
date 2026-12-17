import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { getAppSettings, updateAppSettings } from "@/lib/settings";
import { formatWibDateTime } from "@/lib/pricing";
import { recordActivity } from "@/lib/activity";

const patchSettingsSchema = z.object({
  photoPrice: z
    .number()
    .int("Harga harus berupa bilangan bulat.")
    .min(0, "Harga tidak boleh negatif.")
    .max(100_000_000, "Nominal harga terlalu besar.")
    .optional(),
  freeUntilEnabled: z.boolean().optional(),
  freeUntilAt: z
    .string()
    .trim()
    .nullable()
    .refine(
      (val) =>
        val === null || val === "" || !Number.isNaN(new Date(val).getTime()),
      "Format tanggal & jam batas gratis tidak valid."
    )
    .optional(),
  medicalWhatsapp: z
    .string()
    .trim()
    .max(25)
    .transform((val) => {
      const digits = val.replace(/\D/g, "");
      if (!digits) return "";
      return digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
    })
    .refine(
      (val) => val === "" || val.length >= 8,
      "Nomor WhatsApp Medis minimal 8 digit."
    )
    .optional(),
  commentDeleteWindowMinutes: z
    .number()
    .int("Batas waktu hapus komentar harus angka bulat (menit).")
    .min(0, "Minimal 0 menit (tidak bisa dihapus).")
    .max(1440, "Maksimal 1440 menit (24 jam).")
    .optional(),
});

export async function GET() {
  try {
    const settings = await getAppSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    console.error("GET /api/settings error:", error);
    return NextResponse.json(
      { error: "Gagal memuat pengaturan aplikasi." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat mengubah pengaturan." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = patchSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input pengaturan tidak valid." },
        { status: 400 }
      );
    }

    const updated = await updateAppSettings({
      photoPrice: parsed.data.photoPrice,
      freeUntilEnabled: parsed.data.freeUntilEnabled,
      freeUntilAt: parsed.data.freeUntilAt,
      medicalWhatsapp:
        parsed.data.medicalWhatsapp && parsed.data.medicalWhatsapp.length >= 8
          ? parsed.data.medicalWhatsapp
          : undefined,
      commentDeleteWindowMinutes: parsed.data.commentDeleteWindowMinutes,
    });

    void recordActivity({
      action: "Update Harga & Aturan Galeri",
      category: "SESSION",
      actor: admin.name,
      role: admin.role,
      detail: `Tarif foto: ${
        updated.photoPrice === 0
          ? "Gratis (Rp 0)"
          : `Rp ${updated.photoPrice.toLocaleString("id-ID")}`
      } • Jadwal gratis: ${
        updated.freeUntilEnabled && updated.freeUntilAt
          ? `Aktif s.d. ${formatWibDateTime(updated.freeUntilAt)}`
          : "Nonaktif"
      } • Batas hapus komen: ${
        updated.commentDeleteWindowMinutes === 0
          ? "Terkunci (0 mnt)"
          : `${updated.commentDeleteWindowMinutes} menit`
      }`,
      request,
    });

    return NextResponse.json({ settings: updated });
  } catch (error) {
    console.error("PATCH /api/settings error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan." },
      { status: 500 }
    );
  }
}
