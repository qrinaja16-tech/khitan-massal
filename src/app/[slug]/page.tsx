import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Sparkles, ArrowLeft, Phone } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { participantSlugSchema } from "@/lib/validations";
import {
  toCloudinaryProtectedPreviewUrl,
  toCloudinaryWatermarkedOgUrl,
} from "@/lib/format";
import { getPublicAppBaseUrl } from "@/lib/participant-url";
import { getAppSettings } from "@/lib/settings";
import { getCurrentSession } from "@/lib/auth";
import {
  getAuthenticatedVisitor,
  mapPhotoCommentsForClient,
} from "@/lib/visitor-auth";
import { PersonalPhotoClient } from "@/components/PersonalPhotoClient";
import { AdvertaLogoMark } from "@/components/AdvertaLogoMark";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

// Privasi Anak: blokir indeksasi mesin pencari, namun tampilkan foto ber-watermark di preview WhatsApp (og:image)
export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const siteUrl = getPublicAppBaseUrl();
  const fallbackImage = `${siteUrl}/og-preview.jpg`;
  const defaultTitle =
    "Dokumentasi Peserta — Khitan Massal Al Fatih | Adverta Media";
  const defaultDesc =
    "Lihat & unduh dokumentasi foto resmi Khitan Massal — Yayasan Cahaya Teladan Al Fatih by Adverta Media.";

  const robotsConfig: Metadata["robots"] = {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  };

  let decodedSlug = "";
  try {
    decodedSlug = decodeURIComponent(slug || "");
  } catch {
    decodedSlug = "";
  }

  const parsedSlug = participantSlugSchema.safeParse(decodedSlug);
  if (!parsedSlug.success) {
    return {
      title: defaultTitle,
      description: defaultDesc,
      robots: robotsConfig,
    };
  }

  const safeSlug = parsedSlug.data;

  try {
    const photo = await prisma.photo.findFirst({
      where: {
        OR: [{ slug: safeSlug }, { queueCode: safeSlug.toUpperCase() }],
      },
      select: {
        slug: true,
        queueCode: true,
        participantName: true,
        twibbonUrl: true,
        rawUrl: true,
      },
    });

    if (!photo) {
      return {
        title: defaultTitle,
        description: defaultDesc,
        robots: robotsConfig,
      };
    }

    const participantLabel =
      photo.participantName || `Peserta #${photo.queueCode}`;
    const pageUrl = `${siteUrl}/${photo.slug || safeSlug}`;
    const sourceUrl = photo.twibbonUrl || photo.rawUrl;
    const ogImageUrl = sourceUrl
      ? toCloudinaryWatermarkedOgUrl(sourceUrl)
      : fallbackImage;
    const title = `Foto ${participantLabel} (#${photo.queueCode}) — Khitan Massal Al Fatih | Adverta Media`;
    const description = `Lihat, suka & unduh foto HD ${participantLabel} (#${photo.queueCode}) — Khitan Massal Gratis Yayasan Cahaya Teladan Al Fatih by Adverta Media.`;

    return {
      title,
      description,
      openGraph: {
        type: "website",
        locale: "id_ID",
        url: pageUrl,
        siteName: "Adverta Media × Khitan Massal Al Fatih",
        title,
        description,
        images: [
          {
            url: ogImageUrl,
            secureUrl: ogImageUrl,
            width: 630,
            height: 996,
            type: "image/jpeg",
            alt: `Foto ${participantLabel} (#${photo.queueCode}) — Adverta Media`,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: [ogImageUrl],
      },
      robots: robotsConfig,
    };
  } catch {
    return {
      title: defaultTitle,
      description: defaultDesc,
      openGraph: {
        title: defaultTitle,
        description: defaultDesc,
        images: [
          {
            url: fallbackImage,
            secureUrl: fallbackImage,
            width: 1024,
            height: 523,
            type: "image/jpeg",
            alt: "Khitan Massal Gratis — Adverta Media",
          },
        ],
      },
      robots: robotsConfig,
    };
  }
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

  const [appSettings, initialVisitor, currentStaff] = await Promise.all([
    getAppSettings(),
    getAuthenticatedVisitor(),
    getCurrentSession(),
  ]);

  const [initialLikeCount, initialLikedRow, rawComments] = await Promise.all([
    prisma.photoLike.count({ where: { photoId: photo.id } }),
    initialVisitor
      ? prisma.photoLike.findUnique({
        where: {
          photoId_visitorId: {
            photoId: photo.id,
            visitorId: initialVisitor.id,
          },
        },
        select: { id: true },
      })
      : Promise.resolve(null),
    prisma.photoComment.findMany({
      where: { photoId: photo.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { visitor: { select: { id: true, name: true } } },
    }),
  ]);

  const isAdmin = currentStaff?.role === "ADMIN";
  const deleteWindowMins = appSettings.commentDeleteWindowMinutes;
  const initialComments = mapPhotoCommentsForClient({
    comments: rawComments,
    visitorId: initialVisitor?.id,
    isAdmin,
    deleteWindowMinutes: deleteWindowMins,
  });

  // Kirim hanya URL pratinjau resolusi rendah ke browser (URL HD bersih tetap dikunci di server)
  const previewUrl = toCloudinaryProtectedPreviewUrl(
    photo.twibbonUrl || photo.rawUrl,
    540
  );
  const participantLabel =
    photo.participantName || `Peserta #${photo.queueCode}`;

  const siblingPhotos = photo.participantName
    ? await prisma.photo.findMany({
        where: {
          participantName: photo.participantName,
          isPublished: true,
        },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          queueCode: true,
          rawUrl: true,
          twibbonUrl: true,
        },
      })
    : [];

  const albumPhotos = (
    siblingPhotos.length > 0
      ? siblingPhotos
      : [
          {
            id: photo.id,
            queueCode: photo.queueCode,
            rawUrl: photo.rawUrl,
            twibbonUrl: photo.twibbonUrl,
          },
        ]
  ).map((sp) => ({
    id: sp.id,
    queueCode: sp.queueCode,
    previewUrl: toCloudinaryProtectedPreviewUrl(sp.twibbonUrl || sp.rawUrl, 540),
  }));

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
          slug={photo.slug || safeSlug}
          queueCode={photo.queueCode}
          participantLabel={participantLabel}
          participantName={photo.participantName}
          sessionName={photo.session.name}
          sessionTimeRange={photo.session.timeRange}
          previewUrl={previewUrl}
          albumPhotos={albumPhotos}
          photoPrice={appSettings.photoPrice}
          freeUntilEnabled={appSettings.freeUntilEnabled}
          freeUntilAt={appSettings.freeUntilAt}
          initialVisitor={initialVisitor}
          initialLikeCount={initialLikeCount}
          initialLikedByMe={Boolean(initialLikedRow)}
          initialComments={initialComments}
          initialCommentDeleteWindowMinutes={deleteWindowMins}
        />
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

          <div className="rounded-2xl bg-slate-950 text-white p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                Adverta Media Partner
              </p>
              <p className="text-xs font-bold text-white mt-0.5">
                Butuh Dokumentasi &amp; Photobooth Real-time untuk Acara Anda?
              </p>
            </div>
            <a
              href={`https://wa.me/6285176871609?text=${encodeURIComponent(
                "Halo Adverta Media, saya tertarik menanyakan jasa photobooth & dokumentasi acara."
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-extrabold transition shrink-0"
            >
              <Phone className="w-3.5 h-3.5" />
              WhatsApp Adverta
            </a>
          </div>

          <p className="text-[11px] text-slate-400">
            © 2026 Adverta Media • Khitan Massal Gratis — Paiton, Probolinggo
          </p>
        </div>
      </footer>
    </div>
  );
}
