"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Camera,
  CheckCircle2,
  Download,
  Images,
  LayoutDashboard,
  LogIn,
  Maximize2,
  QrCode,
  ScanLine,
  Search,
  Share2,
  ShieldAlert,
  X,
} from "lucide-react";
import type { PhotoDto, TwibbonSessionDto } from "@/types/photobooth";
import type { SessionPayload } from "@/lib/auth";
import {
  formatRupiah,
  formatWibTime,
  toCloudinaryProtectedPreviewUrl,
} from "@/lib/format";
import { QrCodeCard } from "@/components/QrCodeCard";
import {
  ProtectedImageBox,
  useAntiCaptureShield,
} from "@/components/ProtectedImageBox";
import {
  getSavedPaidToken,
  QrisPaymentModal,
} from "@/components/QrisPaymentModal";
import { AdvertaLogoMark } from "@/components/AdvertaLogoMark";

interface PublicGalleryClientProps {
  initialPhotos: PhotoDto[];
  initialSessions: TwibbonSessionDto[];
  initialActiveSession: TwibbonSessionDto | null;
  currentUser: SessionPayload | null;
  initialPhotoPrice: number;
}

export function PublicGalleryClient({
  initialPhotos,
  initialActiveSession,
  currentUser,
  initialPhotoPrice,
}: PublicGalleryClientProps) {
  const [photos, setPhotos] = useState<PhotoDto[]>(initialPhotos);
  const [activeSession, setActiveSession] =
    useState<TwibbonSessionDto | null>(initialActiveSession);
  const [photoPrice, setPhotoPrice] = useState<number>(initialPhotoPrice);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showQrModal, setShowQrModal] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoDto | null>(null);
  const [paymentPhoto, setPaymentPhoto] = useState<PhotoDto | null>(null);
  const [paidTokens, setPaidTokens] = useState<Record<string, string>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const didRecordVisitRef = useRef(false);
  const { privacyBlur, shieldNotice } = useAntiCaptureShield();

  useEffect(() => {
    const timer = setTimeout(() => {
      const next: Record<string, string> = {};
      for (const p of photos) {
        const t = getSavedPaidToken(p.id);
        if (t) next[p.id] = t;
      }
      setPaidTokens(next);
    }, 0);
    return () => clearTimeout(timer);
  }, [photos]);

  const triggerToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2600);
  }, []);

  const triggerFileDownload = useCallback((url: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, []);

  const handleRequestDownload = useCallback(
    (photo: PhotoDto) => {
      if (photoPrice <= 0) {
        triggerToast(
          `Mengunduh HD #${photo.queueCode}${photo.participantName ? ` (${photo.participantName})` : ""}.JPG...`
        );
        triggerFileDownload(`/api/photos/${photo.id}/download`);
        return;
      }
      const savedToken = paidTokens[photo.id] || getSavedPaidToken(photo.id);
      if (savedToken) {
        triggerToast(
          `Mengunduh HD #${photo.queueCode}${photo.participantName ? ` (${photo.participantName})` : ""}.JPG...`
        );
        triggerFileDownload(
          `/api/photos/${photo.id}/download?token=${encodeURIComponent(savedToken)}`
        );
        return;
      }
      setPaymentPhoto(photo);
    },
    [photoPrice, paidTokens, triggerToast, triggerFileDownload]
  );

  const fetchLatest = useCallback(async () => {
    try {
      const [photosRes, settingsRes] = await Promise.all([
        fetch("/api/photos?scope=public", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);
      if (photosRes.ok) {
        const data = await photosRes.json();
        if (Array.isArray(data.photos)) setPhotos(data.photos);
        if (data.activeSession !== undefined)
          setActiveSession(data.activeSession);
      }
      if (settingsRes.ok) {
        const sData = await settingsRes.json();
        if (typeof sData.settings?.photoPrice === "number") {
          setPhotoPrice(sData.settings.photoPrice);
        }
      }
    } catch {
      // Keep current state if offline briefly
    }
  }, []);

  useEffect(() => {
    if (didRecordVisitRef.current) return;
    didRecordVisitRef.current = true;
    void fetch("/api/activity/visit", { method: "POST" });
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden) {
        fetchLatest();
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [fetchLatest]);

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return photos;
    return photos.filter((photo) => {
      const timeStr = formatWibTime(photo.capturedAt).toLowerCase();
      return (
        photo.queueCode.toLowerCase().includes(q) ||
        (photo.participantName?.toLowerCase().includes(q) ?? false) ||
        timeStr.includes(q) ||
        photo.session.shortLabel.toLowerCase().includes(q)
      );
    });
  }, [photos, searchQuery]);

  const heroSlides = useMemo(() => photos.slice(0, 10), [photos]);

  // Preload hero slide watermarked previews
  useEffect(() => {
    for (const slide of heroSlides) {
      const url = toCloudinaryProtectedPreviewUrl(
        slide.twibbonUrl || slide.rawUrl,
        480
      );
      const img = new window.Image();
      img.src = url;
    }
  }, [heroSlides]);

  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const slideTimer = setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroSlides.length);
    }, 3500);
    return () => clearInterval(slideTimer);
  }, [heroSlides.length]);

  const featuredPhoto =
    heroSlides.length > 0 ? heroSlides[heroIndex % heroSlides.length] : null;

  const dashboardHref =
    currentUser?.role === "ADMIN" ? "/admin" : "/panitia";
  const dashboardLabel =
    currentUser?.role === "ADMIN" ? "Dashboard Admin" : "Dashboard Panitia";

  return (
    <div
      className="min-h-screen flex flex-col bg-slate-50 text-slate-900 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {shieldNotice && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[80] max-w-md w-[92%] px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-semibold shadow-xl flex items-center gap-2 border border-amber-400/40">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{shieldNotice}</span>
        </div>
      )}
      {/* 1. NAVBAR */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-3">
          <a href="#top" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#047857] text-white flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-sm font-bold text-slate-900 truncate">
                Yayasan Cahaya Teladan Al Fatih • Khitan Massal
              </span>
              <span className="font-mono text-[11px] font-medium text-[#065F46] truncate">
                TK - TK - SDT - PAUD • Paiton, Probolinggo
              </span>
            </div>
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden lg:flex items-center gap-6 shrink-0"
          >
            <a
              href="#galeri-live"
              className="text-sm font-semibold text-slate-600 hover:text-[#047857] transition-colors"
            >
              Galeri Live
            </a>
            <a
              href="#info-acara"
              className="text-sm font-semibold text-slate-600 hover:text-[#047857] transition-colors"
            >
              Info Acara
            </a>
            <a
              href="#alur-foto"
              className="text-sm font-semibold text-slate-600 hover:text-[#047857] transition-colors"
            >
              Alur Foto
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {currentUser ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#047857]/25 hover:bg-emerald-100 px-3 py-2 rounded-lg transition-colors"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                {dashboardLabel}
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#047857] px-2.5 py-2 rounded-lg border border-slate-200 hover:border-[#047857]/40 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Panitia &amp; Admin</span>
                <span className="sm:hidden">Login</span>
              </Link>
            )}

            <a
              href="#galeri-live"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold transition-colors"
            >
              Buka Galeri JPG
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* 2. HERO SECTION */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-10 md:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Kiri: Konten Utama */}
            <div className="lg:col-span-7 flex flex-col items-start gap-5">
              <span
                role="status"
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ECFDF5] text-[#065F46] border border-[#047857]/20"
              >
                <span
                  className="w-2 h-2 rounded-full bg-[#0D9488] animate-pulse shrink-0"
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold tracking-wide">
                  1 SESI LIVE • SABTU, 26 DESEMBER 2026 • KUOTA 150 PESERTA
                </span>
              </span>

              <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 leading-tight text-balance">
                Galeri &amp; Dokumentasi Foto Khitan Massal Gratis — Langsung
                Siap Unduh JPG
              </h1>

              <p className="text-base text-slate-600 max-w-prose leading-relaxed text-pretty">
                Sesi foto outdoor bersama panitia, pantau galeri real-time via
                scan QR code di lokasi Yayasan Cahaya Teladan Al Fatih, unduh
                soft file JPG, dan ambil foto cetak bertwibbon di area indoor.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#galeri-live"
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#047857] hover:bg-[#065F46] text-white text-sm font-semibold transition-colors"
                >
                  <Images className="w-4 h-4" />
                  Lihat Galeri Real-time
                </a>

                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#FEF3C7] text-[#78350F] border border-[#D97706]/30 hover:bg-amber-100 text-sm font-semibold transition-colors cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  QR Code Lokasi
                </button>
              </div>
            </div>

            {/* Kanan: Mockup Galeri Foto Sesi Khitan Massal + Kartu QR */}
            <div className="lg:col-span-5">
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 md:p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full bg-[#047857]"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-slate-900">
                      Sesi Khitan Massal • Frame Twibbon
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[#047857] font-medium tabular-nums truncate max-w-[160px]">
                    {featuredPhoto
                      ? featuredPhoto.participantName
                        ? `#${featuredPhoto.queueCode} • ${featuredPhoto.participantName}`
                        : `#${featuredPhoto.queueCode}.JPG`
                      : "SIAP LIVE"}
                  </span>
                </div>

                <div className="grid grid-cols-12 gap-3 items-stretch">
                  <div className="col-span-7 relative aspect-[3/4] rounded-xl overflow-hidden border-2 border-[#047857] bg-white">
                    {featuredPhoto ? (
                      <ProtectedImageBox
                        key={featuredPhoto.id}
                        src={toCloudinaryProtectedPreviewUrl(
                          featuredPhoto.twibbonUrl || featuredPhoto.rawUrl,
                          480
                        )}
                        alt={`Pratinjau peserta #${featuredPhoto.queueCode}`}
                        watermarkLabel="ADVERTA MEDIA"
                        className="w-full h-full"
                        loading="eager"
                        fetchPriority="high"
                        obscured={privacyBlur}
                        showLockBadge={photoPrice > 0 && !paidTokens[featuredPhoto.id]}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-slate-400 bg-slate-100">
                        <Camera className="w-8 h-8 mb-2 text-[#047857]/60" />
                        <span className="text-xs font-medium text-slate-600">
                          Menunggu foto pertama masuk dari Panitia Outdoor
                        </span>
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-[#065F46] px-3 py-2 flex items-center justify-between z-10">
                      <span className="text-[11px] font-semibold text-white">
                        AL FATIH • 26 DES
                      </span>
                      <span className="font-mono text-[11px] font-medium text-[#FEF3C7]">
                        QRIS HD
                      </span>
                    </div>
                  </div>

                  <div className="col-span-5 flex flex-col justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowQrModal(true)}
                      className="flex-1 bg-white rounded-xl border border-slate-200 hover:border-[#047857]/50 p-3 flex flex-col items-center justify-center text-center gap-2 transition cursor-pointer"
                    >
                      <QrCode className="w-11 h-11 text-[#047857]" />
                      <span className="text-xs font-semibold text-slate-900">
                        Scan QR Lokasi
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {heroSlides.length > 1
                          ? `Slide ${(heroIndex % heroSlides.length) + 1}/${heroSlides.length}`
                          : "1 Sesi Aktif"}
                      </span>
                    </button>

                    {featuredPhoto ? (
                      <button
                        type="button"
                        onClick={() => handleRequestDownload(featuredPhoto)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {photoPrice <= 0 || paidTokens[featuredPhoto.id] ? (
                          <>
                            <Download className="w-4 h-4" />
                            Unduh HD ✓
                          </>
                        ) : (
                          <>
                            <QrCode className="w-4 h-4" />
                            Bayar {formatRupiah(photoPrice)}
                          </>
                        )}
                      </button>
                    ) : (
                      <a
                        href="#galeri-live"
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold transition-colors"
                      >
                        <Images className="w-4 h-4" />
                        Cek Galeri
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. BANNER SESI AKTIF (1 SESI) & KARTU QR CODE */}
        <section className="max-w-7xl mx-auto px-4 md:px-8 py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Banner 1 Sesi Utama */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-3 py-1 rounded-full bg-[#ECFDF5] text-[#065F46] text-xs font-semibold">
                  Sesi Tunggal Aktif
                </span>
                <span className="font-mono text-xs text-[#047857] font-medium tabular-nums">
                  {activeSession
                    ? `${activeSession.name} • Kuota 150 Peserta`
                    : "Kuota 150 Peserta"}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <h2 className="text-xl font-bold text-slate-900">
                  Sesi Tunggal Khitan Massal — Sabtu, 26 Desember 2026
                </h2>
                <p className="text-sm text-slate-600">
                  Lokasi: Jl. SMU depan Perum Mega Sakinah, Desa Sukodadi,
                  Paiton, Probolinggo.
                </p>
              </div>
            </div>

            {/* Kartu QR Code */}
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="lg:col-span-5 bg-[#065F46] hover:bg-[#047857] text-white rounded-2xl p-6 flex items-center gap-5 text-left transition-colors cursor-pointer"
            >
              <div className="w-24 h-24 shrink-0 rounded-xl bg-white text-slate-900 flex items-center justify-center">
                <QrCode className="w-16 h-16 text-[#047857]" />
              </div>
              <div className="flex flex-col gap-1.5">
                <h3 className="text-lg font-bold text-white">
                  Scan QR di Lokasi
                </h3>
                <p className="text-sm text-[#ECFDF5] leading-relaxed">
                  Scan QR Code di sekitar area Yayasan Cahaya Teladan Al Fatih
                  untuk melihat dan mengunduh soft file JPG secara real-time.
                </p>
              </div>
            </button>
          </div>
        </section>

        {/* 4. RINGKASAN INFO ACARA & ALUR FOTO */}
        <section
          id="info-acara"
          className="max-w-7xl mx-auto px-4 md:px-8 pb-10 flex flex-col gap-8 scroll-mt-20"
        >
          {/* Kartu Ringkasan Acara */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h2 className="text-xl md:text-2xl font-bold text-slate-900">
                Informasi Pelaksanaan Acara
              </h2>
              <p className="text-sm text-slate-600">
                Detail jadwal, alamat lokasi, kuota peserta, dan kontak panitia
                resmi.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1 h-full">
                <span className="text-xs font-semibold text-[#047857]">
                  Pelaksanaan
                </span>
                <span className="text-base font-bold text-slate-900">
                  Sabtu, 26 Desember 2026
                </span>
                <span className="text-sm text-slate-600">
                  1 Sesi Tunggal Pagi–Selesai
                </span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1 h-full">
                <span className="text-xs font-semibold text-[#047857]">
                  Tempat Acara
                </span>
                <span className="text-sm font-bold text-slate-900">
                  Yayasan Cahaya Teladan Al Fatih
                </span>
                <span className="text-sm text-slate-600">
                  Jl. SMU depan Perum Mega Sakinah, Ds. Sukodadi, Paiton,
                  Probolinggo
                </span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1 h-full">
                <span className="text-xs font-semibold text-[#047857]">
                  Kuota Peserta
                </span>
                <span className="text-base font-bold text-slate-900 tabular-nums">
                  150 Peserta
                </span>
                <span className="text-sm text-slate-600">
                  Khitan Massal Gratis
                </span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1 h-full">
                <span className="text-xs font-semibold text-[#047857]">
                  Kontak Informasi
                </span>
                <span className="font-mono text-xs font-medium text-slate-900 tabular-nums mt-0.5">
                  0831-1165-9962 (Bu Tia)
                </span>
                <span className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                  0813-3694-6176 (Bu Laila)
                </span>
              </div>
            </div>
          </div>

          {/* 4 Langkah Alur Foto untuk Pengunjung */}
          <div id="alur-foto" className="flex flex-col gap-5 scroll-mt-20">
            <div className="flex flex-col gap-1">
              <h2 className="text-xl md:text-2xl font-bold text-slate-900">
                Cara Mendapatkan Foto Peserta
              </h2>
              <p className="text-sm text-slate-600">
                Langkah mudah bagi keluarga peserta untuk mengunduh soft file
                JPG dan mengambil hasil cetak bertwibbon.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
              <article className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3 h-full">
                <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#065F46] flex items-center justify-center">
                  <Camera className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  1. Foto di Area Booth
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Peserta dan keluarga berfoto di area photo booth resmi acara
                  bersama petugas dokumentasi.
                </p>
              </article>

              <article className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3 h-full">
                <div className="w-10 h-10 rounded-xl bg-[#E6FAF7] text-[#003732] flex items-center justify-center">
                  <ScanLine className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  2. Scan QR di Lokasi
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Pindai QR Code yang tersedia di area acara untuk langsung
                  membuka galeri foto dari HP Anda.
                </p>
              </article>

              <article className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3 h-full">
                <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#78350F] flex items-center justify-center">
                  <Search className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  3. Cari Nama / Antrean
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Ketik nama anak atau nomor antrean pada kolom pencarian galeri
                  untuk menemukan foto Anda.
                </p>
              </article>

              <article className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3 h-full">
                <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#065F46] flex items-center justify-center">
                  <Download className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  4. Unduh JPG &amp; Ambil Cetak
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Klik Unduh JPG untuk simpan ke HP gratis, dan ambil hasil
                  cetak bertwibbon di meja pengambilan indoor.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 5. GALERI FOTO REAL-TIME (READ-ONLY) */}
        <section
          id="galeri-live"
          className="max-w-7xl mx-auto px-4 md:px-8 pb-14 scroll-mt-20"
        >
          <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 flex flex-col gap-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl md:text-2xl font-bold text-slate-900">
                    Galeri Foto Real-time (Read-Only)
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#065F46] text-xs font-semibold">
                    {filteredPhotos.length} foto
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  Cari nomor antrean peserta dan klik Unduh JPG untuk menyimpan
                  kenangan acara.
                </p>
              </div>

              <label className="relative flex items-center">
                <span className="sr-only">Cari nomor antrean peserta</span>
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama anak atau no. antrean..."
                  className="w-full sm:w-72 rounded-lg border border-slate-300 bg-slate-50 pl-10 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#047857] focus:ring-2 focus:ring-[#047857]/20 focus:outline-none"
                />
              </label>
            </div>

            {filteredPhotos.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-[#047857] flex items-center justify-center mx-auto mb-3">
                  <Camera className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-slate-800">
                  Belum ada foto yang dipublikasikan
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Foto peserta Khitan Massal akan muncul otomatis di sini segera
                  setelah panitia outdoor mengambil gambar dan admin indoor
                  mempublikasikannya.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
                {filteredPhotos.map((photo, idx) => {
                  const displayUrl = toCloudinaryProtectedPreviewUrl(
                    photo.twibbonUrl || photo.rawUrl,
                    480
                  );
                  const unlocked =
                    photoPrice <= 0 || Boolean(paidTokens[photo.id]);
                  return (
                    <article
                      key={photo.id}
                      className="group bg-slate-50 rounded-2xl border border-slate-200 overflow-hidden flex flex-col h-full hover:shadow-lg hover:border-[#047857]/40 transition-all duration-200"
                    >
                      <div
                        onClick={() => setLightboxPhoto(photo)}
                        className="relative aspect-[3/4] bg-slate-100 overflow-hidden cursor-pointer"
                      >
                        <ProtectedImageBox
                          src={displayUrl}
                          alt={`Pratinjau peserta #${photo.queueCode}`}
                          watermarkLabel="ADVERTA MEDIA"
                          className="w-full h-full"
                          imgClassName="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          loading={idx < 8 ? "eager" : "lazy"}
                          obscured={privacyBlur}
                          showLockBadge={!unlocked}
                        />
                        <div className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-slate-900/60 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-xs">
                          <Maximize2 className="w-4 h-4" />
                        </div>
                        <div className="absolute inset-x-0 bottom-0 z-10 bg-[#065F46] px-3 py-2 flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-white">
                            KHITAN MASSAL AL FATIH
                          </span>
                          <span className="font-mono text-[11px] font-medium text-[#FEF3C7]">
                            {unlocked ? "HD ✓" : formatRupiah(photoPrice)}
                          </span>
                        </div>
                      </div>

                      <div className="px-3.5 pt-3 pb-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-sm font-bold text-slate-900 tabular-nums block">
                            #{photo.queueCode}
                          </span>
                          {photo.participantName && (
                            <span className="text-xs font-semibold text-[#047857] truncate block">
                              {photo.participantName}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                          {formatWibTime(photo.capturedAt)} WIB
                        </span>
                      </div>

                      <div className="px-3.5 pb-2.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            photo.status === "SELESAI_CETAK"
                              ? photo.isPickedUp
                                ? "bg-slate-100 border-slate-200 text-slate-700"
                                : "bg-[#ECFDF5] border-[#047857]/25 text-[#065F46]"
                              : "bg-[#FEF3C7] border-[#D97706]/25 text-[#78350F]"
                          }`}
                        >
                          {photo.status === "SELESAI_CETAK"
                            ? photo.isPickedUp
                              ? "Sudah Dicetak • Sudah Diambil ✓"
                              : "Sudah Dicetak • Belum Diambil"
                            : "Belum Dicetak"}
                        </span>
                      </div>

                      <div className="px-3.5 pb-3.5 mt-auto">
                        <button
                          type="button"
                          onClick={() => handleRequestDownload(photo)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#047857] hover:bg-[#065F46] active:scale-[0.98] text-white text-xs font-semibold transition-all cursor-pointer"
                        >
                          {unlocked ? (
                            <>
                              <Download className="w-4 h-4" />
                              Unduh HD ✓
                            </>
                          ) : (
                            <>
                              <QrCode className="w-4 h-4" />
                              Bayar QRIS ({formatRupiah(photoPrice)})
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* 6. FOOTER */}
      <footer id="akses-staf" className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-bold text-slate-900">
              Yayasan Cahaya Teladan Al Fatih (TK - TK - SDT - PAUD)
            </span>
            <p className="text-xs text-slate-600">
              Desa Sukodadi, Paiton, Probolinggo • 26 Desember 2026. Akses
              publik hanya untuk melihat &amp; mengunduh soft file JPG;
              pengelolaan twibbon dan cetak dikelola oleh panitia/admin.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[11px] font-medium text-slate-500">
                Powered by
              </span>
              <span className="w-5 h-5 rounded-md bg-slate-900 text-white p-1 flex items-center justify-center">
                <AdvertaLogoMark className="w-full h-full" />
              </span>
              <span className="text-xs font-extrabold tracking-tight text-slate-900">
                Adverta Media
              </span>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              © 2026 Yayasan Cahaya Teladan Al Fatih
            </span>
          </div>
        </div>
      </footer>

      {/* Modal Lightbox Foto */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <div>
                <p className="font-mono text-sm font-bold text-slate-900">
                  #{lightboxPhoto.queueCode}
                  {lightboxPhoto.participantName
                    ? ` • ${lightboxPhoto.participantName}`
                    : ""}
                </p>
                <p className="text-[11px] text-slate-500">
                  {formatWibTime(lightboxPhoto.capturedAt)} WIB •{" "}
                  {lightboxPhoto.status === "SELESAI_CETAK"
                    ? lightboxPhoto.isPickedUp
                      ? "Sudah Dicetak & Diambil ✓"
                      : "Sudah Dicetak • Siap Diambil"
                    : "Belum Dicetak"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Tutup pratinjau foto"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-950 flex items-center justify-center max-h-[65vh] overflow-hidden">
              <ProtectedImageBox
                src={toCloudinaryProtectedPreviewUrl(
                  lightboxPhoto.twibbonUrl || lightboxPhoto.rawUrl,
                  540
                )}
                alt={`Pratinjau #${lightboxPhoto.queueCode}`}
                watermarkLabel="ADVERTA MEDIA"
                className="w-full max-h-[65vh] aspect-[3/4]"
                imgClassName="w-full h-full object-contain"
                loading="eager"
                obscured={privacyBlur}
                showLockBadge={photoPrice > 0 && !paidTokens[lightboxPhoto.id]}
              />
            </div>

            <div className="p-4 flex items-center gap-2.5 bg-white">
              <button
                type="button"
                onClick={async () => {
                  const shareUrl = `${window.location.origin}/#galeri-live`;
                  if (navigator.share) {
                    await navigator
                      .share({
                        title: `Foto #${lightboxPhoto.queueCode} — Khitan Massal Al Fatih`,
                        url: shareUrl,
                      })
                      .catch(() => {});
                  } else {
                    await navigator.clipboard.writeText(shareUrl);
                    triggerToast("Link galeri disalin ke clipboard!");
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                Bagikan
              </button>

              <button
                type="button"
                onClick={() => handleRequestDownload(lightboxPhoto)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-xs font-bold transition cursor-pointer"
              >
                {photoPrice <= 0 || paidTokens[lightboxPhoto.id] ? (
                  <>
                    <Download className="w-4 h-4" />
                    Unduh Soft File HD ✓
                  </>
                ) : (
                  <>
                    <QrCode className="w-4 h-4" />
                    Bayar QRIS &amp; Unduh ({formatRupiah(photoPrice)})
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Modal Pembayaran QRIS Midtrans */}
      <QrisPaymentModal
        photo={paymentPhoto}
        initialPrice={photoPrice}
        onClose={() => setPaymentPhoto(null)}
        onPaidSuccess={(photoId, token) => {
          setPaidTokens((prev) => ({ ...prev, [photoId]: token }));
          triggerToast("Pembayaran QRIS lunas! Foto HD sedang diunduh.");
        }}
      />

      {/* Modal QR Lokasi */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowQrModal(false)}
        >
          <div
            className="w-full max-w-md max-h-[92vh] overflow-y-auto relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              aria-label="Tutup modal QR"
              className="absolute -top-3 -right-3 z-10 w-8 h-8 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <QrCodeCard compact />
          </div>
        </div>
      )}
    </div>
  );
}
