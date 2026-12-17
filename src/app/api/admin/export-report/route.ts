import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

function escapeCsv(val: string | number | boolean | null | undefined): string {
  const str = String(val ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatWibDateTimeCsv(date: Date | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export async function GET() {
  const admin = await requireRole(["ADMIN"]);
  if (!admin) {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  try {
    const [photos, landingVisits, umumVisits, paidOrders] = await Promise.all([
      prisma.photo.findMany({
        orderBy: { queueNumber: "asc" },
        include: {
          session: { select: { name: true } },
          _count: { select: { likes: true, comments: true } },
          payments: {
            where: { status: "PAID" },
            select: { orderId: true, amount: true, paidAt: true },
          },
        },
      }),
      prisma.activityLog.count({
        where: {
          category: "VISIT",
          OR: [{ targetCode: null }, { targetCode: { not: "UMUM" } }],
        },
      }),
      prisma.activityLog.count({
        where: {
          OR: [
            { category: "UMUM_VISIT" },
            { category: "VISIT", targetCode: "UMUM" },
          ],
        },
      }),
      prisma.paymentOrder.findMany({
        where: { status: "PAID" },
        select: { amount: true },
      }),
    ]);

    const totalRevenue = paidOrders.reduce((sum, o) => sum + o.amount, 0);
    const totalPrinted = photos.filter((p) => p.status === "SELESAI_CETAK").length;
    const totalPickedUp = photos.filter((p) => p.isPickedUp).length;
    const totalLikes = photos.reduce((sum, p) => sum + p._count.likes, 0);
    const totalComments = photos.reduce((sum, p) => sum + p._count.comments, 0);

    const lines: string[] = [
      "LAPORAN DOKUMENTASI KHITAN MASSAL GRATIS — YAYASAN CAHAYA TELADAN AL FATIH (BY ADVERTA MEDIA)",
      `Diekspor Pada (WIB),${escapeCsv(formatWibDateTimeCsv(new Date()))}`,
      `Total Peserta Difoto,${photos.length}`,
      `Total Selesai Cetak,${totalPrinted}`,
      `Total Sudah Diambil,${totalPickedUp}`,
      `Total Transaksi QRIS Lunas,${paidOrders.length}`,
      `Total Pendapatan QRIS (Rp),${totalRevenue}`,
      `Total Like,${totalLikes}`,
      `Total Komentar,${totalComments}`,
      `Total Kunjungan Galeri Publik,${landingVisits}`,
      `Total Kunjungan Halaman Umum,${umumVisits}`,
      "",
      [
        "No Antrean",
        "Nama Peserta",
        "WhatsApp Orang Tua",
        "Sesi",
        "Status Foto",
        "Sudah Diambil",
        "Publik",
        "Jumlah Like",
        "Jumlah Komentar",
        "QRIS Lunas",
        "Total Bayar (Rp)",
        "Waktu Foto (WIB)",
        "Link Halaman Personal",
        "URL Foto HD",
      ]
        .map(escapeCsv)
        .join(","),
    ];

    for (const p of photos) {
      const paidSum = p.payments.reduce((acc, item) => acc + item.amount, 0);
      const personalUrl = p.slug
        ? `https://adverta-khitan.vercel.app/${p.slug}`
        : "https://adverta-khitan.vercel.app";
      lines.push(
        [
          p.queueCode,
          p.participantName || "-",
          p.parentWhatsapp || "-",
          p.session.name,
          p.status,
          p.isPickedUp ? "Ya" : "Belum",
          p.isPublished ? "Ya" : "Tidak",
          p._count.likes,
          p._count.comments,
          p.payments.length > 0 ? "LUNAS" : "-",
          paidSum,
          formatWibDateTimeCsv(p.capturedAt),
          personalUrl,
          p.twibbonUrl || p.rawUrl,
        ]
          .map(escapeCsv)
          .join(",")
      );
    }

    // UTF-8 BOM agar Excel langsung membaca karakter & pemisah dengan benar
    const csvContent = "\uFEFF" + lines.join("\r\n");
    const dateStamp = new Date().toISOString().slice(0, 10);

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="Laporan-Khitan-Al-Fatih-${dateStamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/admin/export-report error:", error);
    return NextResponse.json(
      { error: "Gagal mengekspor laporan CSV." },
      { status: 500 }
    );
  }
}
