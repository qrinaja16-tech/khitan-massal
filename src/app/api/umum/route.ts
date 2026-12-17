import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { verifySessionToken } from "@/lib/jwt";
import { getAppSettings, updateAppSettings } from "@/lib/settings";
import { recordActivity } from "@/lib/activity";
import { containsHtmlOrPhpPayload } from "@/lib/validations";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store",
};

function normalizeWaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
}

const patchUmumSchema = z.object({
  umumIsOpen: z.boolean().optional(),
  umumRegisteredCount: z
    .number()
    .int("Jumlah terdaftar harus bilangan bulat.")
    .min(0, "Jumlah terdaftar tidak boleh negatif.")
    .max(10000, "Jumlah terdaftar terlalu besar.")
    .optional(),
  umumQuota: z
    .number()
    .int("Kuota harus bilangan bulat.")
    .min(1, "Kuota minimal 1 peserta.")
    .max(10000, "Kuota terlalu besar.")
    .optional(),
  umumAdmin1Name: z
    .string()
    .trim()
    .min(2, "Nama Admin 1 minimal 2 karakter.")
    .max(40, "Nama Admin 1 maksimal 40 karakter.")
    .refine((v) => !containsHtmlOrPhpPayload(v), {
      message: "Nama Admin 1 tidak boleh mengandung kode HTML/PHP.",
    })
    .optional(),
  umumAdmin1Phone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => !containsHtmlOrPhpPayload(v), {
      message: "Nomor Admin 1 tidak valid.",
    })
    .transform(normalizeWaPhone)
    .refine((v) => v.length >= 8 && v.length <= 15, {
      message: "Nomor WhatsApp Admin 1 harus 8–15 angka.",
    })
    .optional(),
  umumAdmin2Name: z
    .string()
    .trim()
    .min(2, "Nama Admin 2 minimal 2 karakter.")
    .max(40, "Nama Admin 2 maksimal 40 karakter.")
    .refine((v) => !containsHtmlOrPhpPayload(v), {
      message: "Nama Admin 2 tidak boleh mengandung kode HTML/PHP.",
    })
    .optional(),
  umumAdmin2Phone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => !containsHtmlOrPhpPayload(v), {
      message: "Nomor Admin 2 tidak valid.",
    })
    .transform(normalizeWaPhone)
    .refine((v) => v.length >= 8 && v.length <= 15, {
      message: "Nomor WhatsApp Admin 2 harus 8–15 angka.",
    })
    .optional(),
  umumClosedMessage: z
    .string()
    .trim()
    .min(5, "Pesan penutupan minimal 5 karakter.")
    .max(240, "Pesan penutupan maksimal 240 karakter.")
    .refine((v) => !containsHtmlOrPhpPayload(v), {
      message: "Pesan penutupan tidak boleh mengandung kode HTML/PHP.",
    })
    .optional(),
});

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  try {
    const umumVisitWhere = {
      OR: [
        { category: "UMUM_VISIT" },
        { category: "VISIT", targetCode: "UMUM" },
      ],
    };

    const [settings, umumVisits, umumVisitIps] = await Promise.all([
      getAppSettings(),
      prisma.activityLog.count({
        where: umumVisitWhere,
      }),
      prisma.activityLog.findMany({
        where: umumVisitWhere,
        select: { ipAddress: true },
        distinct: ["ipAddress"],
      }),
    ]);

    const quota = Math.max(1, settings.umumQuota);
    const registeredCount = Math.max(0, settings.umumRegisteredCount);
    const remainingQuota = Math.max(0, quota - registeredCount);
    const isFull = registeredCount >= quota;
    const effectiveOpen = settings.umumIsOpen && !isFull;
    const percent = Math.min(100, Math.round((registeredCount / quota) * 100));

    return NextResponse.json(
      {
        umum: {
          isOpen: settings.umumIsOpen,
          effectiveOpen,
          isFull,
          registeredCount,
          quota,
          remainingQuota,
          percent,
          admin1: {
            name: settings.umumAdmin1Name,
            phone: settings.umumAdmin1Phone,
          },
          admin2: {
            name: settings.umumAdmin2Name,
            phone: settings.umumAdmin2Phone,
          },
          closedMessage: settings.umumClosedMessage,
          visits: umumVisits,
          uniqueVisitors: umumVisitIps.length,
        },
      },
      { headers: CORS_HEADERS }
    );
  } catch (error) {
    console.error("GET /api/umum error:", error);
    return NextResponse.json(
      { error: "Gagal memuat status pendaftaran umum." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    // Admin via cookie dashboard, ATAU Penyelenggara via Bearer token (halaman penyelenggara.html)
    let admin = await requireRole(["ADMIN"]);
    let isOrganizer = false;
    if (!admin) {
      const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
      const session = bearer ? await verifySessionToken(bearer) : null;
      if (session && (session.role === "ADMIN" || session.role === "PANITIA")) {
        admin = session;
        isOrganizer = session.role === "PANITIA";
      }
    }
    if (!admin) {
      return NextResponse.json(
        { error: "Sesi berakhir atau akses ditolak. Silakan login ulang." },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = patchUmumSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input pengaturan umum tidak valid." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    // Penyelenggara hanya boleh: buka/tutup, jumlah terdaftar, kuota, pesan penutupan
    const data = isOrganizer
      ? {
          umumIsOpen: parsed.data.umumIsOpen,
          umumRegisteredCount: parsed.data.umumRegisteredCount,
          umumQuota: parsed.data.umumQuota,
          umumClosedMessage: parsed.data.umumClosedMessage,
        }
      : parsed.data;

    const updated = await updateAppSettings(data);
    const quota = Math.max(1, updated.umumQuota);
    const registeredCount = Math.max(0, updated.umumRegisteredCount);
    const remainingQuota = Math.max(0, quota - registeredCount);
    const isFull = registeredCount >= quota;
    const effectiveOpen = updated.umumIsOpen && !isFull;
    const percent = Math.min(100, Math.round((registeredCount / quota) * 100));

    void recordActivity({
      action: "Update Pendaftaran Umum",
      category: "SESSION",
      actor: admin.name,
      role: admin.role,
      targetCode: "UMUM",
      detail: `Status: ${updated.umumIsOpen ? "DIBUKA" : "DITUTUP"} • Terdaftar: ${registeredCount}/${quota} (Sisa ${remainingQuota})`,
      request,
    });

    return NextResponse.json({
      umum: {
        isOpen: updated.umumIsOpen,
        effectiveOpen,
        isFull,
        registeredCount,
        quota,
        remainingQuota,
        percent,
        admin1: {
          name: updated.umumAdmin1Name,
          phone: updated.umumAdmin1Phone,
        },
        admin2: {
          name: updated.umumAdmin2Name,
          phone: updated.umumAdmin2Phone,
        },
        closedMessage: updated.umumClosedMessage,
      },
    }, { headers: CORS_HEADERS });
  } catch (error) {
    console.error("PATCH /api/umum error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan pendaftaran umum." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
