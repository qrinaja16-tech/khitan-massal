import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ShieldAlert,
  HeartPulse,
  CheckCircle2,
  Ban,
  PhoneCall,
  Sparkles,
  ArrowLeft,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { participantSlugSchema } from "@/lib/validations";
import { toCloudinaryProtectedPreviewUrl } from "@/lib/format";
import { getAppSettings } from "@/lib/settings";
import { PersonalPhotoClient } from "@/components/PersonalPhotoClient";
import { AdvertaLogoMark } from "@/components/AdvertaLogoMark";

export const dynamic = "force-dynamic";

// Privasi Anak: blokir indeksasi mesin pencari (Google, Bing, dll.)
export const metadata: Metadata = {
  title: "Dokumentasi Peserta — Khitan Massal Gratis | Adverta Media",
  description:
    "Halaman dokumentasi foto personal peserta Khitan Massal Gratis — Yayasan Cahaya Teladan Al Fatih by Adverta Media.",
  openGraph: {
    title: "Dokumentasi Peserta — Khitan Massal Gratis | Adverta Media",
    description:
      "Lihat & unduh dokumentasi foto resmi Khitan Massal Gratis — Yayasan Cahaya Teladan Al Fatih.",
    images: [
      {
        url: "/og-preview.jpg",
        width: 1024,
        height: 523,
        type: "image/jpeg",
        alt: "Khitan Massal Gratis — Adverta Media",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og-preview.jpg"],
  },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function PersonalParticipantPage({ params }: PageProps) {
  const { slug } = await params;

  let decodedSlug = "";
  try {
    decodedSlug = decodeURIComponent(slug || "");
  } catch {
    redirect("/galeri");
  }

  // Lapisan 1 Anti-SQL Injection: validasi allowlist ketat sebelum menyentuh DB
  const parsedSlug = participantSlugSchema.safeParse(decodedSlug);
  if (!parsedSlug.success) {
    redirect("/galeri");
  }

  const safeSlug = parsedSlug.data;

  let photo = null;
  try {
    // Lapisan 2 Anti-SQL Injection: query terparameterisasi native Prisma ORM
    photo = await prisma.photo.findFirst({
      where: {
        OR: [{ slug: safeSlug }, { queueCode: safeSlug.toUpperCase() }],
      },
      include: {
        session: {
          select: { name: true, shortLabel: true, timeRange: true },
        },
      },
    });
  } catch (error) {
    console.error("[PERSONAL_PAGE_DB_ERROR]", error);
    redirect("/galeri");
  }

  // Fallback otomatis ke galeri tanpa halaman 404
  if (!photo) {
    redirect("/galeri");
  }

  const appSettings = await getAppSettings();

  // Kirim hanya URL pratinjau resolusi rendah ke browser (URL HD bersih tetap dikunci di server)
  const previewUrl = toCloudinaryProtectedPreviewUrl(
    photo.twibbonUrl || photo.rawUrl,
    540
  );
  const participantLabel =
    photo.participantName || `Peserta #${photo.queueCode}`;

  const medicalWa = appSettings.medicalWhatsapp.replace(/\D/g, "");
  const waMessage = encodeURIComponent(
    `Assalamu'alaikum Tim Medis Khitan Massal, saya orang tua dari ${participantLabel} (No. Antrean #${photo.queueCode}). Saya ingin berkonsultasi mengenai perawatan pasca-khitan.`
  );
  const waHref = `https://wa.me/${medicalWa}?text=${waMessage}`;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-emerald-50/40 text-slate-900 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link
            href="/galeri"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Galeri Acara
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-900 bg-blue-50 px-2.5 py-1 rounded-full">
            <Sparkles className="w-3.5 h-3.5" />
            Antrean #{photo.queueCode}
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-6 space-y-6">
        {/* Kartu Foto Terproteksi + Pembayaran QRIS Inline */}
        <PersonalPhotoClient
          photoId={photo.id}
          queueCode={photo.queueCode}
          participantLabel={participantLabel}
          participantName={photo.participantName}
          sessionName={photo.session.name}
          sessionTimeRange={photo.session.timeRange}
          previewUrl={previewUrl}
          photoPrice={appSettings.photoPrice}
          freeUntilEnabled={appSettings.freeUntilEnabled}
          freeUntilAt={appSettings.freeUntilAt}
        />

        {/* Panduan Perawatan Pasca-Khitan */}
        <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Panduan Perawatan Pasca-Khitan
              </h2>
              <p className="text-xs text-slate-500">
                Langkah praktis agar proses pemulihan anak cepat dan nyaman
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 p-4 space-y-2">
              <h3 className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Yang Dianjurkan (Cara Merawat)
              </h3>
              <ul className="text-xs text-emerald-950/90 space-y-1.5 list-disc pl-4 leading-relaxed">
                <li>
                  Minum obat pereda nyeri dan antibiotik sesuai resep dokter
                  hingga habis.
                </li>
                <li>
                  Gunakan sarung atau celana sunat khusus yang longgar agar luka
                  tidak tergesek.
                </li>
                <li>
                  Jaga area luka tetap bersih &amp; kering; bersihkan lembut
                  setelah buang air kecil.
                </li>
                <li>
                  Konsumsi makanan tinggi protein (telur, ikan, ayam,
                  tahu/tempe) untuk mempercepat penyembuhan.
                </li>
              </ul>
            </div>

            <div className="rounded-2xl bg-amber-50/70 border border-amber-200/70 p-4 space-y-2">
              <h3 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <Ban className="w-4 h-4 text-amber-600" />
                Pantangan Sementara (3–7 Hari)
              </h3>
              <ul className="text-xs text-amber-950/90 space-y-1.5 list-disc pl-4 leading-relaxed">
                <li>
                  Jangan berenang, berendam air hangat, atau membasahi perban
                  sebelum izin dokter.
                </li>
                <li>
                  Hindari aktivitas fisik berat (berlari, bersepeda, melompat)
                  selama masa pemulihan.
                </li>
                <li>
                  Jangan mengoleskan ramuan/salep di luar anjuran tim medis.
                </li>
              </ul>
            </div>
          </div>

          {/* Tombol Darurat WhatsApp Medis */}
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-950 leading-relaxed">
                <p className="font-bold text-rose-900">
                  Butuh Bantuan atau Konsultasi Cepat?
                </p>
                <p>
                  Jika terjadi perdarahan aktif, demam tinggi, bengkak berlebih,
                  atau anak kesulitan buang air kecil, segera hubungi Tim Medis
                  Siaga kami.
                </p>
              </div>
            </div>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition"
            >
              <PhoneCall className="w-4 h-4" />
              Hubungi Darurat WhatsApp Medis
            </a>
          </div>
        </section>
      </main>

      {/* Footer Logo Adverta Media & Ruang Sponsor */}
      <footer className="mt-8 border-t border-slate-200 bg-white">
        <div className="max-w-xl mx-auto px-4 py-6 space-y-5 text-center">
          <div className="inline-flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs p-1.5">
              <AdvertaLogoMark className="w-full h-full" />
            </div>
            <div className="text-left">
              <p className="text-sm font-extrabold text-slate-900 leading-none">
                Adverta Media
              </p>
              <p className="text-[11px] text-slate-500">
                Yayasan Cahaya Teladan Al Fatih
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Didukung Oleh
            </p>
            <div className="grid grid-cols-3 gap-2">
              {["Sponsor Utama", "Mitra Medis", "Donatur Acara"].map((slot) => (
                <div
                  key={slot}
                  className="h-12 rounded-xl border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-[11px] font-semibold text-slate-400"
                >
                  {slot}
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            © 2026 Adverta Media • Khitan Massal Gratis — Paiton, Probolinggo
          </p>
        </div>
      </footer>
    </div>
  );
}
