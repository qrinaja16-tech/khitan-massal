"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Heart,
  Images,
  LayoutDashboard,
  LogIn,
  MapPin,
  Maximize2,
  MessageCircle,
  Phone,
  Printer,
  QrCode,
  ScanLine,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import type {
  PhotoCommentDto,
  PhotoDto,
  TwibbonSessionDto,
  VisitorDto,
} from "@/types/photobooth";
import type { SessionPayload } from "@/lib/auth";
import {
  formatRupiah,
  formatWibDateTimeShort,
  formatWibTime,
  toCloudinaryProtectedPreviewUrl,
} from "@/lib/format";
import {
  formatRemainingFreeWindow,
  formatWibDateTime,
  getEffectivePhotoPrice,
  isFreeWindowActive,
} from "@/lib/pricing";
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
import { PhotoSocialSection } from "@/components/PhotoSocialSection";
import { getPublicAppBaseUrl } from "@/lib/participant-url";

interface PublicGalleryClientProps {
  initialPhotos: PhotoDto[];
  initialSessions: TwibbonSessionDto[];
  initialActiveSession: TwibbonSessionDto | null;
  currentUser: SessionPayload | null;
  initialVisitor?: VisitorDto | null;
  initialPhotoPrice: number;
  initialFreeUntilEnabled: boolean;
  initialFreeUntilAt: string | null;
  initialCommentDeleteWindowMinutes?: number;
}

type GalleryFilter = "ALL" | "PRINTED" | "PENDING";
type GallerySort = "LATEST" | "POPULAR";

export function PublicGalleryClient({
  initialPhotos,
  initialActiveSession,
  currentUser,
  initialVisitor = null,
  initialPhotoPrice,
  initialFreeUntilEnabled,
  initialFreeUntilAt,
  initialCommentDeleteWindowMinutes = 10,
}: PublicGalleryClientProps) {
  const [photos, setPhotos] = useState<PhotoDto[]>(initialPhotos);
  const [commentDeleteWindowMinutes, setCommentDeleteWindowMinutes] =
    useState<number>(initialCommentDeleteWindowMinutes);
  const [visitor, setVisitor] = useState<VisitorDto | null>(initialVisitor);
  const [activeSession, setActiveSession] =
    useState<TwibbonSessionDto | null>(initialActiveSession);
  const [basePhotoPrice, setBasePhotoPrice] =
    useState<number>(initialPhotoPrice);
  const [freeUntilEnabled, setFreeUntilEnabled] = useState<boolean>(
    initialFreeUntilEnabled
  );
  const [freeUntilAt, setFreeUntilAt] = useState<string | null>(
    initialFreeUntilAt
  );
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>("ALL");
  const [gallerySort, setGallerySort] = useState<GallerySort>("LATEST");
  const [showQrModal, setShowQrModal] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoDto | null>(null);
  const [paymentPhoto, setPaymentPhoto] = useState<PhotoDto | null>(null);
  const [paidTokens, setPaidTokens] = useState<Record<string, string>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // Otomatis siapkan ID HP unik `user-{3kode}` di background bila belum ada cookie
  useEffect(() => {
    if (visitor) return;
    let active = true;
    fetch("/api/visitor/auth", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.visitor) {
          setVisitor(data.visitor as VisitorDto);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visitor]);

  const handleCardLike = useCallback(async (photo: PhotoDto) => {
    const photoId = photo.id;
    // Optimistic 0ms update on card — langsung tanpa login!
    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== photoId) return p;
        const nextLiked = !p.likedByMe;
        return {
          ...p,
          likedByMe: nextLiked,
          likeCount: Math.max(0, (p.likeCount ?? 0) + (nextLiked ? 1 : -1)),
        };
      })
    );

    try {
      const res = await fetch(`/api/photos/${photoId}/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "like" }),
      });
      const data = await res.json();
      if (!res.ok) return;
      if (data.visitor) {
        setVisitor(data.visitor as VisitorDto);
      }
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? {
                ...p,
                likeCount: Number(data.likeCount ?? p.likeCount ?? 0),
                likedByMe: Boolean(data.likedByMe),
              }
            : p
        )
      );
    } catch {
      // Ignore transient failure
    }
  }, []);

  const handleCardShare = useCallback(async (photo: PhotoDto) => {
    const shareUrl = photo.slug
      ? `${getPublicAppBaseUrl()}/${photo.slug}`
      : `${getPublicAppBaseUrl()}/#galeri-live`;

    void fetch(`/api/photos/${photo.id}/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "share" }),
    }).catch(() => {});

    if (navigator.share) {
      await navigator
        .share({
          title: `Foto ${photo.participantName || `#${photo.queueCode}`} — Adverta Media × Al Fatih`,
          url: shareUrl,
        })
        .catch(() => {});
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl).catch(() => {});
      setToastMessage("Link foto disalin ke clipboard!");
      setTimeout(() => setToastMessage(null), 2600);
    }
  }, []);

  const handleCardShareWa = useCallback((photo: PhotoDto) => {
    const shareUrl = photo.slug
      ? `${getPublicAppBaseUrl()}/${photo.slug}`
      : `${getPublicAppBaseUrl()}/#galeri-live`;
    const label = photo.participantName
      ? `${photo.participantName} (#${photo.queueCode})`
      : `#${photo.queueCode}`;
    const msg = `Alhamdulillah, foto Khitan Massal ${label} sudah tayang! Lihat, suka & berikan doa di sini:\n${shareUrl}`;

    void fetch(`/api/photos/${photo.id}/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "share" }),
    }).catch(() => {});

    window.open(
      `https://wa.me/?text=${encodeURIComponent(msg)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }, []);

  const handleLightboxCountsChange = useCallback(
    (counts: {
      likeCount: number;
      commentCount: number;
      likedByMe: boolean;
      comments?: PhotoCommentDto[];
    }) => {
      if (!lightboxPhoto) return;
      const targetId = lightboxPhoto.id;
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === targetId
            ? {
                ...p,
                likeCount: counts.likeCount,
                commentCount: counts.commentCount,
                likedByMe: counts.likedByMe,
                ...(counts.comments ? { comments: counts.comments } : {}),
              }
            : p
        )
      );
    },
    [lightboxPhoto]
  );

  const didRecordVisitRef = useRef(false);
  const { privacyBlur, shieldNotice } = useAntiCaptureShield();

  const referenceNow = nowMs ?? 0;
  const freeWindowActive =
    nowMs !== null
      ? isFreeWindowActive({ freeUntilEnabled, freeUntilAt }, nowMs)
      : isFreeWindowActive({ freeUntilEnabled, freeUntilAt });
  const photoPrice =
    nowMs !== null
      ? getEffectivePhotoPrice(
          { photoPrice: basePhotoPrice, freeUntilEnabled, freeUntilAt },
          nowMs
        )
      : getEffectivePhotoPrice({
          photoPrice: basePhotoPrice,
          freeUntilEnabled,
          freeUntilAt,
        });
  const remainingFreeLabel =
    nowMs !== null && freeWindowActive
      ? formatRemainingFreeWindow(freeUntilAt, referenceNow)
      : null;

  useEffect(() => {
    const startTimer = setTimeout(() => setNowMs(Date.now()), 0);
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearTimeout(startTimer);
      clearInterval(tick);
    };
  }, []);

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
      const photosRes = await fetch("/api/photos?scope=public", {
        cache: "no-store",
      });
      if (photosRes.ok) {
        const data = await photosRes.json();
        if (Array.isArray(data.photos)) setPhotos(data.photos);
        if (data.activeSession !== undefined)
          setActiveSession(data.activeSession);
        if (typeof data.photoPrice === "number") {
          setBasePhotoPrice(data.photoPrice);
        }
        if (typeof data.freeUntilEnabled === "boolean") {
          setFreeUntilEnabled(data.freeUntilEnabled);
        }
        if (data.freeUntilAt !== undefined) {
          setFreeUntilAt(data.freeUntilAt);
        }
        if (typeof data.commentDeleteWindowMinutes === "number") {
          setCommentDeleteWindowMinutes(data.commentDeleteWindowMinutes);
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
    }, 15000);
    return () => clearInterval(timer);
  }, [fetchLatest]);

  const printedCount = useMemo(
    () => photos.filter((p) => p.status === "SELESAI_CETAK").length,
    [photos]
  );

  const topLikedPhotos = useMemo(() => {
    return [...photos]
      .filter((p) => (p.likeCount ?? 0) > 0)
      .sort(
        (a, b) =>
          (b.likeCount ?? 0) - (a.likeCount ?? 0) ||
          (b.commentCount ?? 0) - (a.commentCount ?? 0) ||
          new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
      )
      .slice(0, 3);
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = photos.filter((photo) => {
      if (galleryFilter === "PRINTED" && photo.status !== "SELESAI_CETAK") {
        return false;
      }
      if (galleryFilter === "PENDING" && photo.status === "SELESAI_CETAK") {
        return false;
      }
      if (!q) return true;
      const timeStr = formatWibTime(photo.capturedAt).toLowerCase();
      return (
        photo.queueCode.toLowerCase().includes(q) ||
        (photo.participantName?.toLowerCase().includes(q) ?? false) ||
        timeStr.includes(q) ||
        photo.session.shortLabel.toLowerCase().includes(q)
      );
    });
    if (gallerySort === "POPULAR") {
      return [...list].sort(
        (a, b) =>
          (b.likeCount ?? 0) - (a.likeCount ?? 0) ||
          (b.commentCount ?? 0) - (a.commentCount ?? 0) ||
          new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime() ||
          b.queueNumber - a.queueNumber
      );
    }
    return [...list].sort(
      (a, b) =>
        new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime() ||
        b.queueNumber - a.queueNumber
    );
  }, [photos, searchQuery, galleryFilter, gallerySort]);

  const heroSlides = useMemo(() => photos.slice(0, 8), [photos]);

  // Preload only the next hero slide to avoid saturating network bandwidth
  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const nextSlide = heroSlides[(heroIndex + 1) % heroSlides.length];
    if (!nextSlide) return;
    const img = new window.Image();
    img.src = toCloudinaryProtectedPreviewUrl(
      nextSlide.twibbonUrl || nextSlide.rawUrl,
      480
    );
  }, [heroSlides, heroIndex]);

  useEffect(() => {
    if (heroSlides.length <= 1 || paymentPhoto) return;
    const slideTimer = setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroSlides.length);
    }, 3800);
    return () => clearInterval(slideTimer);
  }, [heroSlides.length, paymentPhoto]);

  const activeSlideIdx =
    heroSlides.length > 0 ? heroIndex % heroSlides.length : 0;
  const featuredPhoto =
    heroSlides.length > 0 ? heroSlides[activeSlideIdx] : null;

  const dashboardHref =
    currentUser?.role === "ADMIN" ? "/admin" : "/panitia";
  const dashboardLabel =
    currentUser?.role === "ADMIN" ? "Dashboard Admin" : "Dashboard Panitia";

  return (
    <div
      className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900 select-none antialiased"
      onContextMenu={(e) => e.preventDefault()}
    >
      {shieldNotice && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[80] max-w-md w-[92%] px-4 py-2.5 rounded-2xl bg-slate-950 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 border border-amber-400/40">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{shieldNotice}</span>
        </div>
      )}

      {/* 1. NAVBAR WITH ADVERTA MEDIA LOGO */}
      <header className="sticky top-0 z-30 bg-white/95 border-b border-slate-200/90 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 md:px-8 h-16 md:h-[72px] flex items-center justify-between gap-3">
          <a
            href="#top"
            className="flex items-center gap-3 min-w-0 group focus:outline-none"
          >
            <div className="w-10 h-10 rounded-xl bg-slate-950 text-white p-2 flex items-center justify-center shrink-0 shadow-sm ring-1 ring-slate-900/10 group-hover:bg-emerald-950 transition-colors">
              <AdvertaLogoMark className="w-full h-full" />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm md:text-[15px] font-extrabold tracking-tight text-slate-950 shrink-0">
                  Adverta Media
                </span>
                <span className="hidden sm:inline text-slate-300 font-light">
                  ×
                </span>
                <span className="hidden sm:inline text-xs md:text-sm font-bold text-emerald-700 truncate">
                  Khitan Massal Al Fatih
                </span>
              </div>
              <span className="text-[11px] font-medium text-slate-500 truncate">
                Yayasan Cahaya Teladan Al Fatih • Paiton, Probolinggo
              </span>
            </div>
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden lg:flex items-center gap-1 bg-slate-100/80 p-1 rounded-full border border-slate-200/70 shrink-0"
          >
            <a
              href="#galeri-live"
              className="px-4 py-1.5 rounded-full text-xs font-bold text-slate-700 hover:text-slate-950 hover:bg-white hover:shadow-xs transition-all"
            >
              Galeri Live
            </a>
            <a
              href="#alur-foto"
              className="px-4 py-1.5 rounded-full text-xs font-bold text-slate-700 hover:text-slate-950 hover:bg-white hover:shadow-xs transition-all"
            >
              Alur Foto
            </a>
            <a
              href="#info-acara"
              className="px-4 py-1.5 rounded-full text-xs font-bold text-slate-700 hover:text-slate-950 hover:bg-white hover:shadow-xs transition-all"
            >
              Info Acara
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {currentUser ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 px-3.5 py-2 rounded-xl transition-colors"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>{dashboardLabel}</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/90 transition-all"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Staf</span>
              </Link>
            )}

            <a
              href="#galeri-live"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-950 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <span>Buka Galeri</span>
              <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* 2. EDITORIAL HERO SECTION */}
        <section className="relative overflow-hidden bg-white border-b border-slate-200/80">
          {/* Ambient studio backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(16,185,129,0.11),transparent_52%),radial-gradient(ellipse_at_bottom_left,rgba(15,23,42,0.04),transparent_55%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.35]"
            style={{
              backgroundImage:
                "radial-gradient(#cbd5e1 1px, transparent 1px)",
              backgroundSize: "24px 24px",
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 md:px-8 py-10 md:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy & Metrics */}
            <div className="lg:col-span-7 flex flex-col items-start gap-6">
              <div className="inline-flex flex-wrap items-center gap-2">
                <span
                  role="status"
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50/90 text-emerald-800 border border-emerald-200/80 shadow-2xs"
                >
                  <span
                    className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[11px] font-extrabold tracking-wider uppercase">
                    Live Photobooth • 26 Des 2026
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950 text-white text-[11px] font-bold">
                  <AdvertaLogoMark className="w-3.5 h-3.5" />
                  <span>Official by Adverta Media</span>
                </span>
              </div>

              <div className="space-y-4">
                <h1 className="text-3xl sm:text-4xl lg:text-[2.85rem] font-extrabold tracking-tight text-slate-950 leading-[1.12] text-balance">
                  Galeri Foto Real-time{" "}
                  <span className="bg-gradient-to-r from-emerald-700 via-teal-600 to-emerald-800 bg-clip-text text-transparent">
                    Khitan Massal Gratis
                  </span>{" "}
                  — Siap Unduh HD
                </h1>

                <p className="text-base md:text-[17px] text-slate-600 max-w-xl leading-relaxed text-pretty">
                  Abadikan momen penuh kebanggaan buah hati di{" "}
                  <strong className="font-semibold text-slate-800">
                    Yayasan Cahaya Teladan Al Fatih
                  </strong>
                  . Foto langsung tayang real-time, mudah dicari lewat nomor
                  antrean atau nama anak, dan siap diunduh dalam kualitas HD.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#galeri-live"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] text-white text-sm font-bold shadow-lg shadow-emerald-900/15 transition-all"
                >
                  <Images className="w-4 h-4" />
                  <span>Lihat Galeri Real-time</span>
                  <ArrowRight className="w-4 h-4" />
                </a>

                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-white hover:bg-slate-50 text-slate-900 border border-slate-200 hover:border-slate-300 shadow-xs text-sm font-bold transition-all cursor-pointer"
                >
                  <QrCode className="w-4 h-4 text-emerald-700" />
                  <span>QR Code Lokasi</span>
                </button>
              </div>

              {/* Live Metrics Strip */}
              <div className="w-full max-w-xl grid grid-cols-3 gap-3 pt-2">
                <div className="rounded-2xl bg-white/90 backdrop-blur-xs border border-slate-200/80 px-4 py-3 shadow-2xs">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Foto Tayang
                  </p>
                  <p className="text-lg md:text-xl font-extrabold text-slate-950 tabular-nums mt-0.5">
                    {photos.length}{" "}
                    <span className="text-xs font-semibold text-emerald-700">
                      Live
                    </span>
                  </p>
                </div>

                <div className="rounded-2xl bg-white/90 backdrop-blur-xs border border-slate-200/80 px-4 py-3 shadow-2xs">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Unduh HD
                  </p>
                  <p className="text-lg md:text-xl font-extrabold text-slate-950 tabular-nums mt-0.5 truncate">
                    {photoPrice <= 0 ? (
                      <span className="text-emerald-700">Gratis</span>
                    ) : (
                      formatRupiah(photoPrice)
                    )}
                  </p>
                  {freeWindowActive && basePhotoPrice > 0 && (
                    <p className="text-[10px] font-semibold text-emerald-700 truncate mt-0.5">
                      s.d. {formatWibDateTime(freeUntilAt)}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl bg-white/90 backdrop-blur-xs border border-slate-200/80 px-4 py-3 shadow-2xs">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Kuota Acara
                  </p>
                  <p className="text-lg md:text-xl font-extrabold text-slate-950 tabular-nums mt-0.5">
                    150{" "}
                    <span className="text-xs font-semibold text-slate-500">
                      Anak
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {/* Right Studio Live Preview Card */}
            <div className="lg:col-span-5">
              <div className="relative rounded-3xl bg-white border border-slate-200/90 shadow-2xl shadow-slate-900/8 p-4 md:p-5 flex flex-col gap-4">
                {/* Studio Header Bar */}
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-slate-950 text-white p-1.5 flex items-center justify-center shrink-0">
                      <AdvertaLogoMark className="w-full h-full" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        Live Studio Feed
                      </p>
                      <p className="text-[10px] font-medium text-slate-500 truncate">
                        {activeSession?.name || "Sesi Utama • Twibbon Resmi"}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 font-mono text-[11px] text-emerald-800 font-bold tabular-nums truncate max-w-[165px]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                    {featuredPhoto
                      ? featuredPhoto.participantName
                        ? `#${featuredPhoto.queueCode} • ${featuredPhoto.participantName}`
                        : `#${featuredPhoto.queueCode}`
                      : "SIAP LIVE"}
                  </span>
                </div>

                {/* Preview Frame + Side Controls */}
                <div className="grid grid-cols-12 gap-3.5 items-stretch">
                  <div
                    onClick={() => featuredPhoto && setLightboxPhoto(featuredPhoto)}
                    className={`col-span-7 relative aspect-[639/1011] rounded-2xl overflow-hidden ring-2 ring-emerald-700/90 bg-slate-100 shadow-md ${featuredPhoto ? "cursor-pointer group" : ""}`}
                  >
                    {featuredPhoto ? (
                      <ProtectedImageBox
                        key={featuredPhoto.id}
                        src={toCloudinaryProtectedPreviewUrl(
                          featuredPhoto.twibbonUrl || featuredPhoto.rawUrl,
                          480
                        )}
                        alt={`Pratinjau peserta #${featuredPhoto.queueCode}`}
                        watermarkLabel="Adverta Media"
                        className="w-full h-full"
                        imgClassName="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                        loading="eager"
                        fetchPriority="high"
                        obscured={privacyBlur}
                        showLockBadge={
                          photoPrice > 0 && !paidTokens[featuredPhoto.id]
                        }
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-slate-400 bg-slate-100">
                        <Camera className="w-8 h-8 mb-2 text-emerald-700/60" />
                        <span className="text-xs font-medium text-slate-600">
                          Menunggu foto pertama masuk dari Panitia Outdoor
                        </span>
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/65 to-transparent px-3 pt-6 pb-2.5 flex items-center justify-between z-10">
                      <span className="text-[10px] font-bold tracking-wider uppercase text-white/95">
                        AL FATIH • 26 DES
                      </span>
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 border border-emerald-400/30">
                        {photoPrice <= 0 ? "FREE HD" : "QRIS HD"}
                      </span>
                    </div>
                  </div>

                  <div className="col-span-5 flex flex-col justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowQrModal(true)}
                      className="flex-1 rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 hover:from-emerald-950 hover:to-slate-900 text-white p-3.5 flex flex-col items-center justify-center text-center gap-2 transition-all shadow-md cursor-pointer group"
                    >
                      <div className="w-12 h-12 rounded-xl bg-white text-slate-950 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                        <QrCode className="w-8 h-8 text-emerald-800" />
                      </div>
                      <span className="text-xs font-extrabold tracking-tight">
                        Scan QR Lokasi
                      </span>
                      <span className="text-[10px] text-slate-300 leading-snug">
                        Akses cepat dari HP keluarga
                      </span>
                    </button>

                    {featuredPhoto ? (
                      <button
                        type="button"
                        onClick={() => handleRequestDownload(featuredPhoto)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                      >
                        {photoPrice <= 0 || paidTokens[featuredPhoto.id] ? (
                          <>
                            <Download className="w-4 h-4" />
                            <span>Unduh HD ✓</span>
                          </>
                        ) : (
                          <>
                            <QrCode className="w-4 h-4" />
                            <span>Bayar {formatRupiah(photoPrice)}</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <a
                        href="#galeri-live"
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors"
                      >
                        <Images className="w-4 h-4" />
                        <span>Cek Galeri</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Slide Indicator Dots */}
                {heroSlides.length > 1 && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] font-medium text-slate-500">
                      Foto terbaru otomatis berganti
                    </span>
                    <div className="flex items-center gap-1.5">
                      {heroSlides.map((slide, idx) => (
                        <button
                          key={slide.id}
                          type="button"
                          onClick={() => setHeroIndex(idx)}
                          aria-label={`Lihat slide ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === activeSlideIdx
                              ? "w-5 bg-emerald-700"
                              : "w-1.5 bg-slate-300 hover:bg-slate-400"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 3. GALERI FOTO REAL-TIME (PRIORITAS UTAMA PENGUNJUNG) */}
        <section
          id="galeri-live"
          className="max-w-7xl mx-auto px-4 md:px-8 pt-10 pb-12 scroll-mt-20"
        >
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 md:p-7 flex flex-col gap-6">
            {freeWindowActive && basePhotoPrice > 0 && (
              <div className="rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-emerald-50 border border-emerald-200/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="text-xs">
                    <p className="font-extrabold text-emerald-950">
                      Masa Unduh Foto HD Gratis Aktif hingga{" "}
                      <span className="underline decoration-emerald-400 underline-offset-2">
                        {formatWibDateTime(freeUntilAt)}
                      </span>
                    </p>
                    <p className="text-emerald-800/90 mt-0.5">
                      Segera simpan foto buah hati Anda gratis! Setelah batas
                      waktu tersebut, unduh foto HD berlaku tarif{" "}
                      <span className="font-bold">
                        {formatRupiah(basePhotoPrice)}
                      </span>{" "}
                      via QRIS.
                    </p>
                  </div>
                </div>
                {remainingFreeLabel && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-900 font-mono text-xs font-extrabold tabular-nums shrink-0 self-start sm:self-center shadow-2xs">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{remainingFreeLabel}</span>
                  </span>
                )}
              </div>
            )}
            {/* Header + Search + Filter Chips */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-100">
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl md:text-2xl font-extrabold tracking-tight text-slate-950">
                    Galeri Foto Real-time
                  </h2>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-800 text-xs font-bold tabular-nums">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {filteredPhotos.length} foto
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  Ketik nama anak atau nomor antrean (misal{" "}
                  <span className="font-mono font-semibold text-slate-800">
                    A-001
                  </span>
                  ) untuk langsung menemukan foto HD Anda.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
                {/* Filter Pills */}
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/70 shrink-0">
                  <button
                    type="button"
                    aria-pressed={galleryFilter === "ALL"}
                    onClick={() => setGalleryFilter("ALL")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      galleryFilter === "ALL"
                        ? "bg-white text-slate-950 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Semua ({photos.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={galleryFilter === "PRINTED"}
                    onClick={() => setGalleryFilter("PRINTED")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      galleryFilter === "PRINTED"
                        ? "bg-white text-emerald-800 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Siap Ambil ({printedCount})
                  </button>
                  <button
                    type="button"
                    aria-pressed={galleryFilter === "PENDING"}
                    onClick={() => setGalleryFilter("PENDING")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      galleryFilter === "PENDING"
                        ? "bg-white text-amber-800 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Proses
                  </button>
                </div>

                {/* Sortir Cepat: Terbaru / Terpopuler */}
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/70 shrink-0">
                  <button
                    type="button"
                    aria-pressed={gallerySort === "LATEST"}
                    onClick={() => {
                      setGallerySort("LATEST");
                      triggerToast("Diurutkan dari foto terbaru");
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      gallerySort === "LATEST"
                        ? "bg-white text-slate-950 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Terbaru
                  </button>
                  <button
                    type="button"
                    aria-pressed={gallerySort === "POPULAR"}
                    onClick={() => {
                      // Jika filter aktif (mis. Siap Ambil) belum ada foto yang di-like, otomatis buka Semua agar hasil Terpopuler langsung terlihat
                      if (galleryFilter !== "ALL") {
                        const currentHasEngagement = filteredPhotos.some(
                          (p) => (p.likeCount ?? 0) > 0 || (p.commentCount ?? 0) > 0
                        );
                        const anyHasEngagement = photos.some(
                          (p) => (p.likeCount ?? 0) > 0 || (p.commentCount ?? 0) > 0
                        );
                        if (!currentHasEngagement && anyHasEngagement) {
                          setGalleryFilter("ALL");
                        }
                      }
                      setGallerySort("POPULAR");
                      triggerToast("Diurutkan dari foto terpopuler ♥");
                    }}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      gallerySort === "POPULAR"
                        ? "bg-white text-rose-600 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Heart className="w-3 h-3 fill-current" />
                    Terpopuler
                  </button>
                </div>

                {/* Search Input */}
                <label className="relative flex items-center flex-1 sm:flex-initial min-w-[200px]">
                  <span className="sr-only">Cari nama anak atau nomor antrean</span>
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama anak / no. antrean..."
                    className="w-full sm:w-60 rounded-xl border border-slate-300/90 bg-slate-50/70 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10 focus:outline-none transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 p-1 rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </label>
              </div>
            </div>

            {gallerySort === "POPULAR" && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-rose-50/80 border border-rose-200/80 text-xs text-rose-900">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                  Urutan Terpopuler aktif — foto dengan Like &amp; Komentar terbanyak tampil paling atas.
                </span>
                <button
                  type="button"
                  onClick={() => setGallerySort("LATEST")}
                  className="text-[11px] font-extrabold text-rose-700 hover:text-rose-950 underline underline-offset-2 cursor-pointer"
                >
                  Kembali ke Terbaru
                </button>
              </div>
            )}

            {/* Leaderboard Mini: Top 3 Paling Disukai */}
            {topLikedPhotos.length > 0 && !searchQuery && (
              <div className="rounded-2xl bg-gradient-to-r from-amber-50/80 via-white to-rose-50/70 border border-amber-200/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-2xs">
                      <Trophy className="w-4 h-4" />
                    </span>
                    <div>
                      <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
                        Foto Paling Disukai
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Top {topLikedPhotos.length} dokumentasi dengan dukungan terbanyak
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {topLikedPhotos.map((p, rank) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setLightboxPhoto(p)}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white hover:bg-amber-50/40 border border-slate-200/80 hover:border-amber-300 text-left transition cursor-pointer shadow-2xs"
                    >
                      <div className="relative w-11 h-14 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={toCloudinaryProtectedPreviewUrl(
                            p.twibbonUrl || p.rawUrl,
                            180
                          )}
                          alt={`#${p.queueCode}`}
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-md text-[9px] font-extrabold flex items-center justify-center text-white ${
                            rank === 0
                              ? "bg-amber-500"
                              : rank === 1
                                ? "bg-slate-500"
                                : "bg-amber-700"
                          }`}
                        >
                          {rank + 1}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-extrabold text-slate-900 truncate">
                          {p.participantName || `Peserta #${p.queueCode}`}
                        </p>
                        <p className="text-[10px] font-mono text-slate-500">
                          #{p.queueCode}
                        </p>
                        <div className="mt-1 inline-flex items-center gap-2 text-[11px] font-bold">
                          <span className="inline-flex items-center gap-0.5 text-rose-600">
                            <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                            {p.likeCount ?? 0}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-slate-500">
                            <MessageCircle className="w-3 h-3" />
                            {p.commentCount ?? 0}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredPhotos.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-12 text-center">
                <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 text-emerald-700 flex items-center justify-center mx-auto mb-3 shadow-2xs">
                  <Camera className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {searchQuery || galleryFilter !== "ALL"
                    ? "Foto tidak ditemukan"
                    : "Belum ada foto yang dipublikasikan"}
                </h3>
                <p className="text-xs text-slate-500 mt-1.5 max-w-sm mx-auto leading-relaxed">
                  {searchQuery || galleryFilter !== "ALL"
                    ? "Coba periksa kembali ejaan nama anak, nomor antrean, atau ubah filter status di atas."
                    : "Foto peserta Khitan Massal akan muncul otomatis di sini segera setelah panitia outdoor mengambil gambar."}
                </p>
                {(searchQuery || galleryFilter !== "ALL") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setGalleryFilter("ALL");
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition cursor-pointer"
                  >
                    Reset Pencarian
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
                {filteredPhotos.map((photo, idx) => {
                  const displayUrl = toCloudinaryProtectedPreviewUrl(
                    photo.twibbonUrl || photo.rawUrl,
                    480
                  );
                  const unlocked =
                    photoPrice <= 0 || Boolean(paidTokens[photo.id]);
                  const isPrinted = photo.status === "SELESAI_CETAK";
                  return (
                    <article
                      key={photo.id}
                      className="group bg-white rounded-2xl border border-slate-200/90 overflow-hidden flex flex-col h-full shadow-2xs hover:shadow-xl hover:shadow-slate-900/8 hover:border-emerald-600/40 hover:-translate-y-0.5 transition-all duration-300"
                    >
                      <div
                        onClick={() => setLightboxPhoto(photo)}
                        className="relative aspect-[639/1011] bg-slate-100 overflow-hidden cursor-pointer"
                      >
                        <ProtectedImageBox
                          src={displayUrl}
                          alt={`Pratinjau peserta #${photo.queueCode}`}
                          watermarkLabel="Adverta Media"
                          className="w-full h-full"
                          imgClassName="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
                          loading={idx < 8 ? "eager" : "lazy"}
                          obscured={privacyBlur}
                          showLockBadge={!unlocked}
                        />
                        {gallerySort === "POPULAR" &&
                          idx < 3 &&
                          ((photo.likeCount ?? 0) > 0 ||
                            (photo.commentCount ?? 0) > 0) && (
                            <span
                              className={`absolute ${
                                unlocked ? "top-2.5" : "top-11"
                              } left-2.5 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold text-white shadow-md ${
                                idx === 0
                                  ? "bg-amber-500"
                                  : idx === 1
                                    ? "bg-rose-600"
                                    : "bg-slate-800"
                              }`}
                            >
                              <Trophy className="w-3 h-3" />
                              #{idx + 1} Terpopuler
                            </span>
                          )}
                        <div className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-slate-950/65 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-xs">
                          <Maximize2 className="w-4 h-4" />
                        </div>
                        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-transparent px-3.5 pt-7 pb-2.5 flex items-center justify-between">
                          <span className="font-mono text-xs font-extrabold text-white tracking-tight">
                            #{photo.queueCode}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              unlocked
                                ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/30"
                                : "bg-amber-400/25 text-amber-200 border border-amber-300/35"
                            }`}
                          >
                            {unlocked ? "HD ✓" : formatRupiah(photoPrice)}
                          </span>
                        </div>
                      </div>

                      <div className="p-3.5 flex flex-col gap-2.5 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-slate-950 truncate">
                              {photo.participantName || `Peserta #${photo.queueCode}`}
                            </p>
                            <p className="text-[11px] font-medium text-slate-500 tabular-nums mt-0.5">
                              {formatWibDateTimeShort(photo.capturedAt)} WIB
                            </p>
                          </div>
                          {photo.slug && (
                            <Link
                              href={`/${photo.slug}`}
                              title="Buka halaman personal peserta"
                              className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                            >
                              <QrCode className="w-4 h-4" />
                            </Link>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              isPrinted
                                ? photo.isPickedUp
                                  ? "bg-slate-100 text-slate-600"
                                  : "bg-emerald-50 text-emerald-800 border border-emerald-200/70"
                                : "bg-amber-50 text-amber-800 border border-amber-200/70"
                            }`}
                          >
                            <Printer className="w-3 h-3 shrink-0" />
                            {isPrinted
                              ? photo.isPickedUp
                                ? "Sudah Diambil ✓"
                                : "Siap Diambil"
                              : "Belum Dicetak"}
                          </span>
                        </div>

                        {/* Bar Interaksi ala Instagram: Like, Komen, Share */}
                        <div className="pt-1.5 border-t border-slate-100">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => void handleCardLike(photo)}
                                className="inline-flex items-center gap-1 text-slate-800 hover:text-rose-600 transition cursor-pointer"
                                title="Suka foto ini"
                              >
                                <Heart
                                  className={`w-[18px] h-[18px] ${
                                    photo.likedByMe
                                      ? "fill-rose-500 text-rose-500"
                                      : ""
                                  }`}
                                />
                                <span className="text-xs font-extrabold tabular-nums">
                                  {photo.likeCount ?? 0}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setLightboxPhoto(photo)}
                                className="inline-flex items-center gap-1 text-slate-800 hover:text-emerald-700 transition cursor-pointer"
                                title="Lihat & tulis komentar"
                              >
                                <MessageCircle className="w-[18px] h-[18px]" />
                                <span className="text-xs font-extrabold tabular-nums">
                                  {photo.commentCount ?? 0}
                                </span>
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCardShareWa(photo)}
                                className="px-2 py-0.5 rounded-full bg-[#25D366]/12 hover:bg-[#25D366]/20 border border-[#25D366]/30 text-[#128C7E] text-[10px] font-extrabold transition cursor-pointer"
                                title="Bagikan foto ke WhatsApp"
                              >
                                WA
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCardShare(photo)}
                                className="inline-flex items-center gap-1 text-slate-700 hover:text-emerald-700 transition cursor-pointer"
                                title="Salin link / bagikan foto"
                              >
                                <Send className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="pt-1 mt-auto">
                          <button
                            type="button"
                            onClick={() => handleRequestDownload(photo)}
                            className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl active:scale-[0.98] text-xs font-bold transition-all cursor-pointer ${
                              unlocked
                                ? "bg-emerald-700 hover:bg-emerald-800 text-white shadow-2xs"
                                : "bg-slate-950 hover:bg-emerald-800 text-white shadow-2xs"
                            }`}
                          >
                            {unlocked ? (
                              <>
                                <Download className="w-4 h-4" />
                                <span>Unduh HD ✓</span>
                              </>
                            ) : (
                              <>
                                <QrCode className="w-4 h-4" />
                                <span>Bayar QRIS ({formatRupiah(photoPrice)})</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 4. ALUR FOTO 4 LANGKAH */}
        <section
          id="alur-foto"
          className="max-w-7xl mx-auto px-4 md:px-8 pb-12 scroll-mt-20"
        >
          <div className="flex flex-col gap-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                  <Sparkles className="w-3.5 h-3.5" />
                  Mudah &amp; Cepat
                </span>
                <h2 className="text-xl md:text-2xl font-extrabold tracking-tight text-slate-950">
                  Cara Mendapatkan Foto Peserta
                </h2>
              </div>
              <p className="text-sm text-slate-600 max-w-md">
                Alur singkat dari sesi pemotretan di booth outdoor hingga unduh
                file HD dan pengambilan hasil cetak bertwibbon.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
              {[
                {
                  step: "01",
                  icon: <Camera className="w-5 h-5" />,
                  iconBg: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
                  title: "Foto di Area Booth",
                  desc: "Peserta dan keluarga berfoto di area photo booth resmi acara bersama petugas dokumentasi Adverta Media.",
                },
                {
                  step: "02",
                  icon: <ScanLine className="w-5 h-5" />,
                  iconBg: "bg-teal-50 text-teal-700 border-teal-200/70",
                  title: "Scan QR di Lokasi",
                  desc: "Pindai QR Code di sekitar area acara atau pada hasil cetak untuk langsung membuka galeri dari HP Anda.",
                },
                {
                  step: "03",
                  icon: <Search className="w-5 h-5" />,
                  iconBg: "bg-amber-50 text-amber-700 border-amber-200/70",
                  title: "Cari Nama / Antrean",
                  desc: "Ketik nama anak atau nomor antrean pada kolom pencarian galeri real-time untuk menemukan foto Anda.",
                },
                {
                  step: "04",
                  icon: <Download className="w-5 h-5" />,
                  iconBg: "bg-slate-100 text-slate-900 border-slate-200",
                  title: "Unduh HD & Ambil Cetak",
                  desc:
                    photoPrice <= 0
                      ? "Klik Unduh HD untuk menyimpan soft file JPG ke HP gratis, dan ambil hasil cetak bertwibbon di meja indoor."
                      : "Bayar mudah via QRIS untuk membuka soft file HD tanpa watermark, dan ambil cetak bertwibbon di meja indoor.",
                },
              ].map((item) => (
                <article
                  key={item.step}
                  className="relative bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col gap-3.5 h-full hover:border-emerald-600/40 hover:shadow-md transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center ${item.iconBg}`}
                    >
                      {item.icon}
                    </div>
                    <span className="font-mono text-2xl font-extrabold text-slate-200 select-none">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-slate-950">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {item.desc}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5. INFORMASI PELAKSANAAN ACARA + QR BANNER */}
        <section
          id="info-acara"
          className="max-w-7xl mx-auto px-4 md:px-8 pb-16 flex flex-col gap-6 scroll-mt-20"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Event Info Bento */}
            <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/90 p-6 md:p-7 flex flex-col gap-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl md:text-2xl font-extrabold tracking-tight text-slate-950">
                    Informasi Pelaksanaan Acara
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Jadwal resmi, lokasi pelaksanaan, kuota peserta, dan kontak
                    panitia.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-800 text-xs font-bold">
                  {activeSession ? activeSession.name : "Sesi Tunggal Aktif"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-emerald-700">
                      Pelaksanaan
                    </span>
                    <span className="text-sm font-extrabold text-slate-950">
                      Sabtu, 26 Desember 2026
                    </span>
                    <span className="text-xs text-slate-600">
                      1 Sesi Tunggal Pagi – Selesai
                    </span>
                  </div>
                </div>

                <a
                  href="https://maps.app.goo.gl/9w5aLQwH9CA8tmaY6"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 rounded-2xl bg-slate-50/90 hover:bg-emerald-50/60 border border-slate-200/80 hover:border-emerald-300 flex items-start gap-3.5 transition-colors group"
                >
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-emerald-700">
                      Tempat Acara
                    </span>
                    <span className="text-sm font-extrabold text-slate-950">
                      Yayasan Cahaya Teladan Al Fatih
                    </span>
                    <span className="text-xs text-slate-600 leading-relaxed">
                      Jl. SMU depan Perum Mega Sakinah, Ds. Sukodadi, Paiton,
                      Probolinggo
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 group-hover:underline mt-1">
                      Buka Google Maps →
                    </span>
                  </div>
                </a>

                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-emerald-700">
                      Kuota Peserta
                    </span>
                    <span className="text-sm font-extrabold text-slate-950 tabular-nums">
                      150 Peserta Khitan Massal
                    </span>
                    <span className="text-xs text-slate-600">
                      Program Sosial Khitan Massal Gratis
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <Phone className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-emerald-700">
                      Kontak Panitia Resmi
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      0831-1165-9962 (Bu Tia)
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      0813-3694-6176 (Bu Laila)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Dark Studio QR CTA Card */}
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="lg:col-span-4 rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 hover:from-emerald-950 hover:to-slate-950 text-white p-7 flex flex-col justify-between gap-6 text-left shadow-xl shadow-slate-900/10 transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between w-full">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15">
                  <AdvertaLogoMark className="w-3.5 h-3.5 text-white" />
                  <span className="text-[11px] font-bold tracking-wide text-white">
                    Adverta Media Booth
                  </span>
                </div>
                <ArrowRight className="w-5 h-5 text-emerald-400 group-hover:translate-x-1 transition-transform" />
              </div>

              <div className="flex items-center gap-4">
                <div className="w-20 h-20 shrink-0 rounded-2xl bg-white text-slate-950 flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                  <QrCode className="w-13 h-13 text-emerald-800" />
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="text-lg font-extrabold text-white">
                    Scan QR di Lokasi
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Tampilkan kode QR galeri untuk dipindai langsung oleh
                    keluarga peserta.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs font-bold text-emerald-300">
                <span>Klik untuk perbesar QR Code</span>
                <ScanLine className="w-4 h-4" />
              </div>
            </button>
          </div>
        </section>
      </main>

      {/* 6. PREMIUM DARK STUDIO FOOTER + PROMO ADVERTA MEDIA */}
      <footer
        id="akses-staf"
        className="bg-slate-950 text-slate-300 border-t border-slate-800"
      >
        <div className="max-w-7xl mx-auto px-4 md:px-8 pt-8">
          <div className="rounded-2xl bg-gradient-to-r from-emerald-950/90 via-slate-900 to-slate-900 border border-emerald-500/25 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-white text-slate-950 p-2 flex items-center justify-center shrink-0 shadow-sm">
                <AdvertaLogoMark className="w-full h-full" />
              </div>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-400">
                  Jasa Dokumentasi &amp; Photobooth Real-time
                </p>
                <h3 className="text-sm sm:text-base font-extrabold text-white mt-0.5">
                  Butuh Dokumentasi, Photobooth Cetak Instan, atau Website Acara?
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Hubungi tim <strong className="text-slate-200">Adverta Media</strong> untuk acara sekolah, yayasan, pernikahan, maupun instansi Anda.
                </p>
              </div>
            </div>
            <a
              href={`https://wa.me/6285176871609?text=${encodeURIComponent(
                "Halo Adverta Media, saya melihat sistem dokumentasi Khitan Massal Al Fatih dan tertarik menanyakan jasa photobooth / dokumentasi acara."
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-extrabold shadow-sm transition shrink-0"
            >
              <Phone className="w-4 h-4" />
              <span>Hubungi Adverta Media</span>
            </a>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="flex flex-col gap-3 max-w-lg">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white text-slate-950 p-2 flex items-center justify-center shrink-0">
                <AdvertaLogoMark className="w-full h-full" />
              </div>
              <div>
                <p className="text-base font-extrabold tracking-tight text-white">
                  Adverta Media
                </p>
                <p className="text-xs text-emerald-400 font-semibold">
                  Official Real-time Photobooth &amp; Digital Gallery
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Dokumentasi resmi Khitan Massal Gratis{" "}
              <span className="text-slate-200 font-semibold">
                Yayasan Cahaya Teladan Al Fatih
              </span>{" "}
              (KB • TK • SDT • PAUD), Desa Sukodadi, Paiton, Probolinggo — 26
              Desember 2026.
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-300">
              <a
                href="#galeri-live"
                className="hover:text-white transition-colors"
              >
                Galeri Live
              </a>
              <a
                href="#alur-foto"
                className="hover:text-white transition-colors"
              >
                Alur Foto
              </a>
              <a
                href="#info-acara"
                className="hover:text-white transition-colors"
              >
                Info Acara
              </a>
              <Link
                href={currentUser ? dashboardHref : "/login"}
                className="text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                {currentUser ? dashboardLabel : "Login Panitia & Admin"}
              </Link>
            </div>
            <span className="text-xs text-slate-500">
              © 2026 Adverta Media × Yayasan Cahaya Teladan Al Fatih
            </span>
          </div>
        </div>
      </footer>

      {/* Modal Lightbox Foto ala Instagram — Pinggiran Pas dengan Foto (Tanpa Ruang Hitam) */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="w-full max-w-[390px] md:max-w-[820px] max-h-[94vh] bg-white rounded-3xl overflow-hidden shadow-2xl border border-slate-200 flex flex-col md:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile Header */}
            <div className="md:hidden flex items-center justify-between px-4 py-3 border-b border-slate-100 shrink-0">
              <div className="min-w-0">
                <p className="font-mono text-sm font-extrabold text-slate-950 truncate">
                  #{lightboxPhoto.queueCode}
                  {lightboxPhoto.participantName
                    ? ` • ${lightboxPhoto.participantName}`
                    : ""}
                </p>
                <p className="text-[11px] text-slate-500">
                  {formatWibDateTimeShort(lightboxPhoto.capturedAt)} WIB •{" "}
                  {lightboxPhoto.status === "SELESAI_CETAK"
                    ? lightboxPhoto.isPickedUp
                      ? "Sudah Diambil ✓"
                      : "Siap Diambil"
                    : "Belum Dicetak"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Tutup pratinjau foto"
                className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Kolom Foto: Pinggiran pas 100% sesuai rasio foto 639:1011 tanpa ruang hitam */}
            <div className="px-4 pt-3 md:p-0 bg-slate-50/70 md:bg-transparent flex items-center justify-center shrink-0">
              <div className="h-[42vh] sm:h-[46vh] md:h-[82vh] md:max-h-[680px] aspect-[639/1011] max-w-full rounded-2xl md:rounded-none overflow-hidden shadow-sm md:shadow-none ring-1 ring-slate-200/80 md:ring-0 bg-white">
                <ProtectedImageBox
                  src={toCloudinaryProtectedPreviewUrl(
                    lightboxPhoto.twibbonUrl || lightboxPhoto.rawUrl,
                    540
                  )}
                  alt={`Pratinjau #${lightboxPhoto.queueCode}`}
                  watermarkLabel="Adverta Media"
                  className="w-full h-full"
                  imgClassName="w-full h-full object-cover"
                  loading="eager"
                  obscured={privacyBlur}
                  showLockBadge={photoPrice > 0 && !paidTokens[lightboxPhoto.id]}
                />
              </div>
            </div>

            {/* Kolom Kanan (Desktop) / Bawah (Mobile): Header + Komentar Scrollable + Like/Share + Unduh */}
            <div className="flex-1 min-w-0 flex flex-col bg-white md:border-l md:border-slate-100 md:h-[82vh] md:max-h-[680px] overflow-hidden">
              {/* Desktop Header */}
              <div className="hidden md:flex items-center justify-between px-4 py-3.5 border-b border-slate-100 shrink-0">
                <div className="min-w-0">
                  <p className="font-mono text-sm font-extrabold text-slate-950 truncate">
                    #{lightboxPhoto.queueCode}
                    {lightboxPhoto.participantName
                      ? ` • ${lightboxPhoto.participantName}`
                      : ""}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatWibDateTimeShort(lightboxPhoto.capturedAt)} WIB •{" "}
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
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Instagram Social Feed + Scrollable Comments + Input */}
              <div className="px-4 pb-3.5 pt-1 flex-1 min-h-0 flex flex-col">
                <PhotoSocialSection
                  key={lightboxPhoto.id}
                  photoId={lightboxPhoto.id}
                  queueCode={lightboxPhoto.queueCode}
                  participantName={lightboxPhoto.participantName}
                  slug={lightboxPhoto.slug}
                  visitor={visitor}
                  onVisitorAssigned={(v) => setVisitor(v)}
                  initialLikeCount={
                    photos.find((p) => p.id === lightboxPhoto.id)?.likeCount ??
                    lightboxPhoto.likeCount ??
                    0
                  }
                  initialLikedByMe={Boolean(
                    photos.find((p) => p.id === lightboxPhoto.id)?.likedByMe ??
                      lightboxPhoto.likedByMe
                  )}
                  initialComments={
                    photos.find((p) => p.id === lightboxPhoto.id)?.comments ??
                    lightboxPhoto.comments ??
                    []
                  }
                  initialCommentDeleteWindowMinutes={commentDeleteWindowMinutes}
                  onCountsChange={handleLightboxCountsChange}
                  onToast={triggerToast}
                  fillHeight
                />

                <button
                  type="button"
                  onClick={() => handleRequestDownload(lightboxPhoto)}
                  className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition cursor-pointer shrink-0"
                >
                  {photoPrice <= 0 || paidTokens[lightboxPhoto.id] ? (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Unduh Soft File HD ✓</span>
                    </>
                  ) : (
                    <>
                      <QrCode className="w-4 h-4" />
                      <span>Bayar QRIS &amp; Unduh ({formatRupiah(photoPrice)})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-950 text-white text-xs font-semibold shadow-xl flex items-center gap-2 border border-white/10">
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
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto"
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
