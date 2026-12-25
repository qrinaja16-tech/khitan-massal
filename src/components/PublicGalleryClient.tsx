"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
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
  ShoppingBag,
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
  buildWatermarkDataUri,
  ProtectedImageBox,
  useAntiCaptureShield,
} from "@/components/ProtectedImageBox";
import {
  getParticipantGroupKey,
  getPendingQrisMap,
  getSavedPaidToken,
  type PendingQrisEntry,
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
  const [paymentPhoto, setPaymentPhoto] = useState<
    (PhotoDto & { selectedCount?: number; isAllBundle?: boolean }) | null
  >(null);
  const [paidTokens, setPaidTokens] = useState<Record<string, string>>({});
  const [customPrices, setCustomPrices] = useState<
    Record<string, { singlePrice?: number; bundlePrice?: number }>
  >({});
  const [pendingQrisMap, setPendingQrisMap] = useState<
    Record<string, PendingQrisEntry>
  >({});
  const [cardSlideMap, setCardSlideMap] = useState<Record<string, number>>({});
  const touchStartXRef = useRef<number | null>(null);
  const swipedRef = useRef<boolean>(false);
  const [lbDragX, setLbDragX] = useState<number>(0);
  const [lbDragging, setLbDragging] = useState<boolean>(false);
  const [buyPickerGroup, setBuyPickerGroup] = useState<PhotoDto[] | null>(null);
  const [buyPickedIds, setBuyPickedIds] = useState<string[]>([]);
  const [buyConfirmTarget, setBuyConfirmTarget] = useState<{
    photo: PhotoDto;
    selectedCount: number;
    isAllBundle: boolean;
    totalHarga: number;
  } | null>(null);
  const [buyCountdownSec, setBuyCountdownSec] = useState<number | null>(null);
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

  // Kunci scroll & bekukan halaman belakang setiap kali ada popup/modal terbuka
  const anyModalOpen = Boolean(
    showQrModal ||
      lightboxPhoto ||
      buyPickerGroup ||
      buyConfirmTarget ||
      paymentPhoto
  );
  useEffect(() => {
    if (!anyModalOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [anyModalOpen]);

  useEffect(() => {
    if (buyCountdownSec === null || !buyConfirmTarget) return;
    if (buyCountdownSec <= 0) {
      const { photo, selectedCount, isAllBundle } = buyConfirmTarget;
      setBuyConfirmTarget(null);
      setBuyCountdownSec(null);
      setLightboxPhoto(null);
      setPaymentPhoto({ ...photo, selectedCount, isAllBundle });
      return;
    }
    const t = setTimeout(() => {
      setBuyCountdownSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(t);
  }, [buyCountdownSec, buyConfirmTarget]);

  const handleCardLike = useCallback(async (photo: PhotoDto) => {
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(20);
    }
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
    const startTimer = setTimeout(() => {
      setNowMs(Date.now());
      setPendingQrisMap(getPendingQrisMap());
      fetch("/api/admin/custom-prices", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.prices) setCustomPrices(d.prices);
        })
        .catch(() => {});
    }, 0);
    // Hanya update tiap 30 detik (bukan tiap 1 detik) agar tidak me-render ulang seluruh galeri terus-menerus
    const tick = setInterval(() => {
      setNowMs(Date.now());
      setPendingQrisMap(getPendingQrisMap());
    }, 30_000);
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

  // Ambil hanya 1 foto pertama dari tiap folder/nama peserta untuk Live Studio Feed
  const heroSlides = useMemo(() => {
    const seen = new Set<string>();
    const unique: PhotoDto[] = [];
    for (const p of photos) {
      const key = getParticipantGroupKey(p);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(p);
      if (unique.length >= 8) break;
    }
    return unique;
  }, [photos]);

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
                title="Login Staf"
                aria-label="Login Staf"
                className="inline-flex items-center justify-center w-9 h-9 text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-50 rounded-xl border border-slate-200/90 transition-all"
              >
                <LogIn className="w-4 h-4" />
              </Link>
            )}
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
                    Khitan Massal Al Fatih
                  </span>{" "}
                  — Siap Unduh HD
                </h1>

                <p className="text-sm md:text-base text-slate-600 max-w-xl leading-relaxed text-pretty">
                  Abadikan momen buah hati di{" "}
                  <strong className="font-semibold text-slate-800">
                    Yayasan Cahaya Teladan Al Fatih
                  </strong>
                  . Cari nama anak, pilih 1–5 pose terbaik, lalu unduh HD instan.
                </p>
              </div>

              {/* 1. Kotak Pencarian Langsung di Hero + 1 CTA Fokus */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  document
                    .getElementById("galeri-live")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
                className="w-full max-w-xl flex flex-col sm:flex-row gap-2.5 pt-1"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ketik nama anak atau no. antrean..."
                    className="w-full pl-10 pr-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-sm transition cursor-pointer"
                  >
                    <span>Cari Foto</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQrModal(true)}
                    title="QR Code Lokasi"
                    aria-label="QR Code Lokasi"
                    className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-white hover:bg-slate-50 text-emerald-700 border border-slate-200 shadow-2xs transition cursor-pointer shrink-0"
                  >
                    <QrCode className="w-5 h-5" />
                  </button>
                </div>
              </form>

              {/* 2. Live Counter 3 Angka Ringkas */}
              <div className="w-full max-w-xl grid grid-cols-3 gap-2.5 pt-1">
                <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-2.5 shadow-2xs">
                  <p className="text-[10px] font-semibold text-slate-500">
                    Peserta Terfoto
                  </p>
                  <p className="text-base md:text-lg font-extrabold text-slate-950 tabular-nums mt-0.5">
                    {
                      new Set(
                        photos.map((p) =>
                          (p.participantName || p.queueCode)
                            .trim()
                            .toLowerCase()
                        )
                      ).size
                    }{" "}
                    <span className="text-[11px] font-semibold text-emerald-700">
                      Anak
                    </span>
                  </p>
                </div>

                <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-2.5 shadow-2xs">
                  <p className="text-[10px] font-semibold text-slate-500">
                    Foto HD Live
                  </p>
                  <p className="text-base md:text-lg font-extrabold text-slate-950 tabular-nums mt-0.5">
                    {photos.length}{" "}
                    <span className="text-[11px] font-semibold text-emerald-700">
                      Foto
                    </span>
                  </p>
                </div>

                <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-2.5 shadow-2xs">
                  <p className="text-[10px] font-semibold text-slate-500">
                    Arsip Server
                  </p>
                  <p className="text-base md:text-lg font-extrabold text-amber-700 tabular-nums mt-0.5">
                    1 Tahun
                  </p>
                </div>
              </div>
              <div className="hidden">
                <div>
                  <p>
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

                <div className="rounded-2xl bg-white/90 border border-slate-200/80 px-4 py-3 shadow-2xs">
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
                        Galeri Real-time • Pagi–Selesai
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
                        onClick={() => {
                          if (photoPrice <= 0 || paidTokens[featuredPhoto.id]) {
                            handleRequestDownload(featuredPhoto);
                            return;
                          }
                          const key = getParticipantGroupKey(featuredPhoto);
                          const pending = pendingQrisMap[key];
                          if (pending && pending.expiresAtMs > Date.now()) {
                            const targetPhoto =
                              photos.find((p) => p.id === pending.photoId) ??
                              featuredPhoto;
                            setPaymentPhoto({
                              ...targetPhoto,
                              selectedCount: pending.selectedCount,
                              isAllBundle: pending.isAllBundle,
                            });
                            return;
                          }
                          const group = photos
                            .filter((p) => getParticipantGroupKey(p) === key)
                            .slice(0, 5);
                          if (group.length > 1) {
                            setBuyPickerGroup(group);
                            setBuyPickedIds([featuredPhoto.id]);
                          } else {
                            setLightboxPhoto(featuredPhoto);
                          }
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                      >
                        {photoPrice <= 0 || paidTokens[featuredPhoto.id] ? (
                          <>
                            <Download className="w-4 h-4" />
                            <span>Unduh HD ✓</span>
                          </>
                        ) : (
                          <>
                            <Images className="w-4 h-4" />
                            <span>Pilih Foto</span>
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

                {/* Top 3 horizontal di HP, 3 kolom di desktop */}
                <div className="flex overflow-x-auto snap-x gap-2.5 pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {topLikedPhotos.map((p, rank) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setLightboxPhoto(p)}
                      className="min-w-[220px] sm:min-w-0 snap-start flex items-center gap-3 p-2.5 rounded-xl bg-white hover:bg-amber-50/40 border border-slate-200/80 hover:border-amber-300 text-left transition cursor-pointer shadow-2xs shrink-0"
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
              <>
              {/* Info ringan social proof + promo hari ini (No. 9 & 10) */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3.5 py-2 text-[11px] font-semibold text-emerald-900">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>
                    <strong>{Math.max(12, photos.length * 3)}+ keluarga</strong>{" "}
                    sudah menyimpan foto HD
                  </span>
                </span>
                <span className="text-amber-800 font-bold">
                  Promo Paket Semua Foto Rp 25.000 hari ini • Arsip aman 1 tahun
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
                {(() => {
                  const map = new Map<string, PhotoDto[]>();
                  for (const item of filteredPhotos) {
                    const key = (item.participantName || item.queueCode)
                      .trim()
                      .toLowerCase();
                    const list = map.get(key) ?? [];
                    if (list.length < 5) list.push(item);
                    map.set(key, list);
                  }
                  return Array.from(map.entries());
                })().map(([groupKey, groupPhotos], idx) => {
                  const slideIdx = Math.min(
                    cardSlideMap[groupKey] ?? 0,
                    groupPhotos.length - 1
                  );
                  const photo = groupPhotos[slideIdx] ?? groupPhotos[0];
                  const displayUrl = toCloudinaryProtectedPreviewUrl(
                    photo.twibbonUrl || photo.rawUrl,
                    480
                  );
                  const customEntry = customPrices[groupKey];
                  const cardSinglePrice =
                    customEntry?.singlePrice !== undefined
                      ? customEntry.singlePrice
                      : photoPrice;
                  const unlocked =
                    cardSinglePrice <= 0 || Boolean(paidTokens[photo.id]);
                  const isPrinted = photo.status === "SELESAI_CETAK";
                  return (
                    <article
                      key={groupKey}
                      className="group bg-white rounded-2xl border border-slate-200/90 hover:border-emerald-600/50 overflow-hidden flex flex-col h-full shadow-2xs transition-colors duration-150"
                    >
                      <div className="relative aspect-[639/1011] bg-slate-100 overflow-hidden">
                        {/* Native Instagram scroll-snap: geser pakai jari langsung mengikuti tangan + 100% ringan */}
                        <div
                          id={`card-track-${groupKey}`}
                          onScroll={(e) => {
                            if (groupPhotos.length <= 1) return;
                            const el = e.currentTarget;
                            const nextIdx = Math.round(
                              el.scrollLeft / Math.max(1, el.clientWidth)
                            );
                            if (nextIdx !== slideIdx) {
                              setCardSlideMap((prev) => ({
                                ...prev,
                                [groupKey]: Math.max(
                                  0,
                                  Math.min(groupPhotos.length - 1, nextIdx)
                                ),
                              }));
                            }
                          }}
                          className="flex h-full w-full overflow-x-auto snap-x snap-mandatory scroll-smooth touch-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                        >
                          {groupPhotos.map((gp) => (
                            <div
                              key={gp.id}
                              onClick={() => setLightboxPhoto(gp)}
                              className="w-full h-full shrink-0 snap-center cursor-pointer"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={toCloudinaryProtectedPreviewUrl(
                                  gp.twibbonUrl || gp.rawUrl,
                                  480
                                )}
                                alt={`Pratinjau peserta #${gp.queueCode}`}
                                loading={idx < 2 ? "eager" : "lazy"}
                                decoding="async"
                                draggable={false}
                                className={`w-full h-full object-cover select-none pointer-events-none ${
                                  privacyBlur ? "blur-xl" : ""
                                }`}
                              />
                            </div>
                          ))}
                        </div>
                        {/* 1 layer watermark diagonal Adverta Media (tetap sama persis & tetap ringan) */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none select-none absolute -inset-1/2 -rotate-[24deg]"
                          style={{
                            backgroundImage: buildWatermarkDataUri("Adverta Media"),
                            backgroundRepeat: "repeat",
                            backgroundSize: "200px 116px",
                          }}
                        />
                        {!unlocked && (
                          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full bg-slate-950/70 text-amber-200 text-[10px] font-bold">
                              Preview
                            </span>
                            {nowMs !== null &&
                              nowMs - new Date(photo.capturedAt).getTime() <
                                15 * 60 * 1000 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                                  Baru
                                </span>
                              )}
                          </div>
                        )}
                        {groupPhotos.length > 1 && (
                          <>
                            <span className="pointer-events-none absolute top-2.5 right-2.5 z-20 px-2 py-0.5 rounded-full bg-slate-950/75 text-white text-[10px] font-extrabold">
                              {slideIdx + 1} / {groupPhotos.length} Foto
                            </span>
                            <button
                              type="button"
                              aria-label="Foto sebelumnya"
                              onClick={(e) => {
                                e.stopPropagation();
                                const track = document.getElementById(
                                  `card-track-${groupKey}`
                                );
                                if (!track) return;
                                const targetIdx =
                                  (slideIdx - 1 + groupPhotos.length) %
                                  groupPhotos.length;
                                track.scrollTo({
                                  left: targetIdx * track.clientWidth,
                                  behavior: "smooth",
                                });
                              }}
                              className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-950/70 hover:bg-slate-950 text-white flex items-center justify-center cursor-pointer"
                            >
                              <ChevronLeft className="w-5 h-5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Foto berikutnya"
                              onClick={(e) => {
                                e.stopPropagation();
                                const track = document.getElementById(
                                  `card-track-${groupKey}`
                                );
                                if (!track) return;
                                const targetIdx =
                                  (slideIdx + 1) % groupPhotos.length;
                                track.scrollTo({
                                  left: targetIdx * track.clientWidth,
                                  behavior: "smooth",
                                });
                              }}
                              className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-950/70 hover:bg-slate-950 text-white flex items-center justify-center cursor-pointer"
                            >
                              <ChevronRight className="w-5 h-5" />
                            </button>
                            <div className="absolute bottom-11 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-2 py-1 rounded-full bg-slate-950/55">
                              {groupPhotos.map((gp, dIdx) => (
                                <button
                                  key={gp.id}
                                  type="button"
                                  aria-label={`Foto ${dIdx + 1}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCardSlideMap((prev) => ({
                                      ...prev,
                                      [groupKey]: dIdx,
                                    }));
                                  }}
                                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                    dIdx === slideIdx
                                      ? "w-4 bg-amber-300"
                                      : "w-1.5 bg-white/60"
                                  }`}
                                />
                              ))}
                            </div>
                          </>
                        )}
                        <div className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-slate-950/65 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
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
                            {unlocked ? "HD ✓" : formatRupiah(cardSinglePrice)}
                          </span>
                        </div>
                      </div>

                      <div className="p-2.5 sm:p-3.5 flex flex-col gap-2 sm:gap-2.5 flex-1">
                        <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-extrabold text-slate-950 truncate">
                              {photo.participantName || `Peserta #${photo.queueCode}`}
                            </p>
                            <p className="text-[10px] sm:text-[11px] font-medium text-slate-500 tabular-nums mt-0.5 truncate">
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
                          {(() => {
                            const printedCount = groupPhotos.filter(
                              (gp) => gp.status === "SELESAI_CETAK"
                            ).length;
                            const pickedUpCount = groupPhotos.filter(
                              (gp) =>
                                gp.status === "SELESAI_CETAK" && gp.isPickedUp
                            ).length;
                            const allPickedUp =
                              printedCount > 0 &&
                              pickedUpCount === printedCount;
                            const statusLabel =
                              printedCount === 0
                                ? "Belum Dicetak"
                                : allPickedUp
                                  ? groupPhotos.length > 1
                                    ? `${printedCount} Dicetak • ${pickedUpCount} Diambil ✓`
                                    : "Sudah Diambil ✓"
                                  : pickedUpCount > 0
                                    ? `${printedCount} Dicetak • ${pickedUpCount} Diambil`
                                    : groupPhotos.length > 1
                                      ? `${printedCount} Dicetak • Siap Diambil`
                                      : "Siap Diambil";
                            return (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                  printedCount > 0
                                    ? allPickedUp
                                      ? "bg-slate-100 text-slate-600"
                                      : "bg-emerald-50 text-emerald-800 border border-emerald-200/70"
                                    : "bg-amber-50 text-amber-800 border border-amber-200/70"
                                }`}
                              >
                                <Printer className="w-3 h-3 shrink-0" />
                                {statusLabel}
                              </span>
                            );
                          })()}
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
                            onClick={() => {
                              const pending = pendingQrisMap[groupKey];
                              if (unlocked) {
                                handleRequestDownload(photo);
                              } else if (
                                pending &&
                                pending.expiresAtMs > Date.now()
                              ) {
                                const targetPhoto =
                                  groupPhotos.find(
                                    (gp) => gp.id === pending.photoId
                                  ) ?? photo;
                                setPaymentPhoto({
                                  ...targetPhoto,
                                  selectedCount: pending.selectedCount,
                                  isAllBundle: pending.isAllBundle,
                                });
                              } else if (groupPhotos.length > 1) {
                                setBuyPickerGroup(groupPhotos);
                                setBuyPickedIds([photo.id]);
                              } else {
                                setLightboxPhoto(photo);
                                setBuyCountdownSec(null);
                                setBuyConfirmTarget({
                                  photo,
                                  selectedCount: 1,
                                  isAllBundle: false,
                                  totalHarga: cardSinglePrice,
                                });
                              }
                            }}
                            className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl active:scale-[0.98] text-xs font-bold transition-all cursor-pointer ${
                              unlocked
                                ? "bg-emerald-700 hover:bg-emerald-800 text-white shadow-2xs"
                                : pendingQrisMap[groupKey] &&
                                    pendingQrisMap[groupKey].expiresAtMs >
                                      (nowMs ?? 0)
                                  ? "bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-2xs"
                                  : "bg-slate-950 hover:bg-emerald-800 text-white shadow-2xs"
                            }`}
                          >
                            {unlocked ? (
                              <>
                                <Download className="w-4 h-4" />
                                <span>Unduh HD ✓</span>
                              </>
                            ) : pendingQrisMap[groupKey] &&
                              pendingQrisMap[groupKey].expiresAtMs >
                                (nowMs ?? 0) ? (
                              <>
                                <Clock className="w-4 h-4" />
                                <span>Lihat Pembayaran</span>
                              </>
                            ) : (
                              <>
                                <Images className="w-4 h-4" />
                                <span>Pilih Foto</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              </>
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
              {[
                {
                  step: "01",
                  icon: <Search className="w-5 h-5" />,
                  iconBg: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
                  title: "Cari Nama Anak",
                  desc: "Ketik nama anak atau nomor antrean di kotak pencarian galeri.",
                },
                {
                  step: "02",
                  icon: <Images className="w-5 h-5" />,
                  iconBg: "bg-amber-50 text-amber-700 border-amber-200/70",
                  title: "Pilih Foto (1–5 Pose)",
                  desc: "Geser kanan/kiri album foto anak, lalu pilih 1 foto (Rp 8.000) atau semua (Rp 25.000).",
                },
                {
                  step: "03",
                  icon: <Download className="w-5 h-5" />,
                  iconBg: "bg-slate-100 text-slate-900 border-slate-200",
                  title: "Bayar QRIS & Unduh HD",
                  desc: "Scan QRIS otomatis — foto HD tanpa watermark langsung terunduh ke HP Anda.",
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
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={`https://wa.me/6285176871609?text=${encodeURIComponent(
                  "Halo Panitia, foto anak saya di galeri Khitan Massal Al Fatih belum muncul. Mohon dibantu cek."
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold transition"
              >
                <MessageCircle className="w-4 h-4 text-emerald-300" />
                <span>Foto Belum Muncul? Hubungi Panitia</span>
              </a>
              <a
                href={`https://wa.me/6285176871609?text=${encodeURIComponent(
                  "Halo Adverta Media, saya melihat sistem dokumentasi Khitan Massal Al Fatih dan tertarik menanyakan jasa photobooth / dokumentasi acara."
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-extrabold shadow-sm transition"
              >
                <Phone className="w-4 h-4" />
                <span>Hubungi Adverta Media</span>
              </a>
            </div>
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
              Dokumentasi resmi Khitan Massal{" "}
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
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-2.5 sm:p-4"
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

            {/* Kolom Foto: Bisa digeser kanan/kiri (1-5 foto milik anak ini) */}
            {(() => {
              const lbKey = (
                lightboxPhoto.participantName || lightboxPhoto.queueCode
              )
                .trim()
                .toLowerCase();
              const lbGroup = photos
                .filter(
                  (p) =>
                    (p.participantName || p.queueCode).trim().toLowerCase() ===
                    lbKey
                )
                .slice(0, 5);
              const lbIdx = Math.max(
                0,
                lbGroup.findIndex((p) => p.id === lightboxPhoto.id)
              );
              return (
                <div className="px-4 pt-3 md:p-0 bg-slate-50/70 md:bg-transparent flex items-center justify-center shrink-0">
                  <div className="relative h-[42vh] sm:h-[46vh] md:h-[82vh] md:max-h-[680px] aspect-[639/1011] max-w-full rounded-2xl md:rounded-none overflow-hidden shadow-sm md:shadow-none ring-1 ring-slate-200/80 md:ring-0 bg-white">
                    {/* Live Drag-Following Carousel (ikut kursor mouse & jari secara real-time) */}
                    <div
                      id="lightbox-photo-track"
                      onPointerDown={(e) => {
                        if (lbGroup.length <= 1) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        touchStartXRef.current = e.clientX;
                        setLbDragging(true);
                        setLbDragX(0);
                      }}
                      onPointerMove={(e) => {
                        if (!lbDragging || touchStartXRef.current === null) return;
                        setLbDragX(e.clientX - touchStartXRef.current);
                      }}
                      onPointerUp={(e) => {
                        if (!lbDragging || touchStartXRef.current === null) return;
                        const dx = e.clientX - touchStartXRef.current;
                        touchStartXRef.current = null;
                        setLbDragging(false);
                        setLbDragX(0);
                        if (Math.abs(dx) >= 45) {
                          const targetIdx =
                            dx < 0
                              ? Math.min(lbGroup.length - 1, lbIdx + 1)
                              : Math.max(0, lbIdx - 1);
                          setLightboxPhoto(lbGroup[targetIdx]);
                        }
                      }}
                      onPointerCancel={() => {
                        touchStartXRef.current = null;
                        setLbDragging(false);
                        setLbDragX(0);
                      }}
                      className="h-full w-full overflow-hidden touch-pan-y cursor-grab active:cursor-grabbing select-none"
                    >
                      <div
                        className={`flex h-full w-full ${
                          lbDragging
                            ? ""
                            : "transition-transform duration-300 ease-out"
                        }`}
                        style={{
                          transform: `translate3d(calc(-${lbIdx * 100}% + ${lbDragX}px), 0, 0)`,
                        }}
                      >
                        {lbGroup.map((gp) => (
                          <div key={gp.id} className="w-full h-full shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={toCloudinaryProtectedPreviewUrl(
                                gp.twibbonUrl || gp.rawUrl,
                                540
                              )}
                              alt={`Pratinjau #${gp.queueCode}`}
                              loading="eager"
                              decoding="async"
                              draggable={false}
                              className={`w-full h-full object-cover select-none pointer-events-none ${
                                privacyBlur ? "blur-xl" : ""
                              }`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                    {/* 1 layer watermark diagonal Adverta Media */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute -inset-1/2 -rotate-[24deg]"
                      style={{
                        backgroundImage: buildWatermarkDataUri("Adverta Media"),
                        backgroundRepeat: "repeat",
                        backgroundSize: "200px 116px",
                      }}
                    />
                    {photoPrice > 0 && !paidTokens[lightboxPhoto.id] && (
                      <div className="pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-950/70 text-amber-200 text-[10px] font-bold">
                        <span>Preview</span>
                      </div>
                    )}
                    {lbGroup.length > 1 && (
                      <>
                        <span className="pointer-events-none absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full bg-slate-950/75 text-white text-[11px] font-extrabold">
                          {lbIdx + 1} / {lbGroup.length} Foto
                        </span>
                        <button
                          type="button"
                          aria-label="Foto sebelumnya"
                          onClick={() => {
                            const targetIdx =
                              (lbIdx - 1 + lbGroup.length) % lbGroup.length;
                            setLightboxPhoto(lbGroup[targetIdx]);
                          }}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 z-30 w-9 h-9 rounded-full bg-slate-950/70 hover:bg-slate-950 text-white flex items-center justify-center cursor-pointer"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Foto berikutnya"
                          onClick={() => {
                            const targetIdx = (lbIdx + 1) % lbGroup.length;
                            setLightboxPhoto(lbGroup[targetIdx]);
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 z-30 w-9 h-9 rounded-full bg-slate-950/70 hover:bg-slate-950 text-white flex items-center justify-center cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/60">
                          {lbGroup.map((gp, dIdx) => (
                            <button
                              key={gp.id}
                              type="button"
                              aria-label={`Foto ${dIdx + 1}`}
                              onClick={() => setLightboxPhoto(gp)}
                              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                dIdx === lbIdx
                                  ? "w-5 bg-amber-300"
                                  : "w-1.5 bg-white/60"
                              }`}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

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

              {/* Instagram Social Feed — 1 Album (1-5 Foto) berbagi komentar & suka yang sama */}
              <div className="px-4 pb-3.5 pt-1 flex-1 min-h-0 flex flex-col">
                {(() => {
                  const lbKey = getParticipantGroupKey(lightboxPhoto);
                  const primaryAlbumPhoto =
                    photos.find((p) => getParticipantGroupKey(p) === lbKey) ??
                    lightboxPhoto;
                  return (
                    <PhotoSocialSection
                      key={primaryAlbumPhoto.id}
                      photoId={primaryAlbumPhoto.id}
                      queueCode={primaryAlbumPhoto.queueCode}
                      participantName={primaryAlbumPhoto.participantName}
                      slug={primaryAlbumPhoto.slug}
                      visitor={visitor}
                      onVisitorAssigned={(v) => setVisitor(v)}
                      initialLikeCount={primaryAlbumPhoto.likeCount ?? 0}
                      initialLikedByMe={Boolean(primaryAlbumPhoto.likedByMe)}
                      initialComments={primaryAlbumPhoto.comments ?? []}
                      initialCommentDeleteWindowMinutes={
                        commentDeleteWindowMinutes
                      }
                      onCountsChange={handleLightboxCountsChange}
                      onToast={triggerToast}
                      fillHeight
                    />
                  );
                })()}

                <div className="mt-3 flex flex-col gap-2 shrink-0">
                  {(() => {
                    const lbKey = getParticipantGroupKey(lightboxPhoto);
                    const lbPending = pendingQrisMap[lbKey];
                    const hasPending =
                      Boolean(lbPending) &&
                      lbPending.expiresAtMs > (nowMs ?? 0);
                    const lbUnlocked =
                      photoPrice <= 0 || Boolean(paidTokens[lightboxPhoto.id]);
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (lbUnlocked) {
                            handleRequestDownload(lightboxPhoto);
                            return;
                          }
                          if (hasPending && lbPending) {
                            const targetPhoto =
                              photos.find((p) => p.id === lbPending.photoId) ??
                              lightboxPhoto;
                            setLightboxPhoto(null);
                            setPaymentPhoto({
                              ...targetPhoto,
                              selectedCount: lbPending.selectedCount,
                              isAllBundle: lbPending.isAllBundle,
                            });
                            return;
                          }
                          const lbGroup = photos
                            .filter((p) => getParticipantGroupKey(p) === lbKey)
                            .slice(0, 5);
                          if (lbGroup.length > 1) {
                            setLightboxPhoto(null);
                            setBuyPickerGroup(lbGroup);
                            setBuyPickedIds([lightboxPhoto.id]);
                          } else {
                            setBuyCountdownSec(null);
                            setBuyConfirmTarget({
                              photo: lightboxPhoto,
                              selectedCount: 1,
                              isAllBundle: false,
                              totalHarga:
                                customPrices[lbKey]?.singlePrice !== undefined
                                  ? (customPrices[lbKey].singlePrice as number)
                                  : photoPrice,
                            });
                          }
                        }}
                        className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                          lbUnlocked
                            ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                            : hasPending
                              ? "bg-amber-500 hover:bg-amber-600 text-slate-950"
                              : "bg-emerald-700 hover:bg-emerald-800 text-white"
                        }`}
                      >
                        {lbUnlocked ? (
                          <>
                            <Download className="w-4 h-4" />
                            <span>Unduh Soft File HD ✓</span>
                          </>
                        ) : hasPending ? (
                          <>
                            <Clock className="w-4 h-4" />
                            <span>Lihat Pembayaran</span>
                          </>
                        ) : (
                          <>
                            <Images className="w-4 h-4" />
                            <span>Pilih Foto</span>
                          </>
                        )}
                      </button>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pilih Foto Mana Saja Lalu Bayar QRIS */}
      {buyPickerGroup && buyPickerGroup.length > 0 && (() => {
        const pickerKey = getParticipantGroupKey(buyPickerGroup[0]);
        const pickerCustom = customPrices[pickerKey];
        const unitPrice =
          pickerCustom?.singlePrice !== undefined
            ? pickerCustom.singlePrice
            : photoPrice;
        const allBundlePrice =
          pickerCustom?.bundlePrice !== undefined
            ? pickerCustom.bundlePrice
            : photoPrice >= 8000
              ? 25000
              : photoPrice * 4;
        const allSelected = buyPickedIds.length === buyPickerGroup.length;
        const totalHarga =
          buyPickedIds.length === 0
            ? 0
            : buyPickedIds.length >= 4 || allSelected
              ? allBundlePrice
              : buyPickedIds.length * unitPrice;
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
            onClick={() => setBuyPickerGroup(null)}
          >
            <div
              className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-950">
                      Pilih Foto • {buyPickerGroup[0].participantName}
                    </h3>
                    <p className="text-xs text-slate-500">
                      1 Foto {formatRupiah(unitPrice)} • Semua ({buyPickerGroup.length} Foto) {formatRupiah(allBundlePrice)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBuyPickerGroup(null)}
                    className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* No. 4: Jaminan jernih tanpa watermark */}
                <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 px-3 py-2 text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    Versi Lunas: 100% Jernih Tanpa Watermark &amp; Siap Cetak Besar
                  </span>
                </div>

              <div className="grid grid-cols-3 gap-2.5">
                {buyPickerGroup.map((gp, i) => {
                  const checked = buyPickedIds.includes(gp.id);
                  return (
                    <button
                      key={gp.id}
                      type="button"
                      onClick={() =>
                        setBuyPickedIds((prev) =>
                          prev.includes(gp.id)
                            ? prev.filter((id) => id !== gp.id)
                            : [...prev, gp.id]
                        )
                      }
                      className={`relative aspect-[3/4] rounded-2xl overflow-hidden border-2 transition cursor-pointer ${
                        checked
                          ? "border-emerald-600 ring-2 ring-emerald-500/25"
                          : "border-slate-200 opacity-75 hover:opacity-100"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={toCloudinaryProtectedPreviewUrl(
                          gp.twibbonUrl || gp.rawUrl,
                          320
                        )}
                        alt={`Foto ${i + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-slate-950/75 text-white text-[10px] font-bold">
                        Foto {i + 1}
                      </span>
                      <span
                        className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center ${
                          checked
                            ? "bg-emerald-600 text-white"
                            : "bg-white/90 border border-slate-300"
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Kalimat Pintar Otomatis: menghitung dinamis dari harga 1 foto & harga 1 album */}
              {(() => {
                const normalAll = buyPickerGroup.length * unitPrice;
                const hemat = normalAll - allBundlePrice;
                const diff = allBundlePrice - totalHarga;
                if (
                  allSelected ||
                  buyPickedIds.length === 0 ||
                  buyPickerGroup.length <= 1 ||
                  hemat <= 0 ||
                  diff > unitPrice
                ) {
                  return null;
                }
                return (
                  <button
                    type="button"
                    onClick={() =>
                      setBuyPickedIds(buyPickerGroup.map((g) => g.id))
                    }
                    className="w-full rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 px-3 py-2 text-[11px] font-extrabold text-amber-900 text-center transition cursor-pointer"
                  >
                    {diff > 0
                      ? `Tambah ${formatRupiah(diff)} saja dapat SEMUA ${buyPickerGroup.length} foto (${formatRupiah(allBundlePrice)}) — Hemat ${formatRupiah(hemat)}!`
                      : `Ambil SEMUA ${buyPickerGroup.length} foto cuma ${formatRupiah(allBundlePrice)} — Hemat ${formatRupiah(hemat)}!`}
                  </button>
                );
              })()}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setBuyPickedIds(
                      allSelected ? [] : buyPickerGroup.map((g) => g.id)
                    )
                  }
                  className="text-xs font-extrabold text-emerald-700 hover:underline cursor-pointer"
                >
                  {allSelected
                    ? "Hapus Semua Pilihan"
                    : `Pilih Semua (${buyPickerGroup.length} Foto • Hemat!)`}
                </button>
                <span className="text-sm font-extrabold text-slate-950">
                  Total: {formatRupiah(totalHarga)}
                </span>
              </div>

              <button
                type="button"
                disabled={buyPickedIds.length === 0}
                onClick={() => {
                  const target =
                    buyPickerGroup.find((g) => g.id === buyPickedIds[0]) ??
                    buyPickerGroup[0];
                  setBuyPickerGroup(null);
                  setBuyCountdownSec(null);
                  setBuyConfirmTarget({
                    photo: target,
                    selectedCount: buyPickedIds.length,
                    isAllBundle: allSelected,
                    totalHarga,
                  });
                }}
                className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>Bayar</span>
              </button>

              {/* No. 5: Bagikan ke Grup Keluarga (WA) sebelum beli */}
              <button
                type="button"
                onClick={() => handleCardShareWa(buyPickerGroup[0])}
                className="w-full py-2 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200 text-slate-700 hover:text-emerald-800 text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-emerald-600" />
                <span>Bagikan ke Grup Keluarga (WA)</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Modal Konfirmasi Yakin Beli? + Hitung Mundur 7 Detik sebelum QRIS */}
      {buyConfirmTarget && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => {
            setBuyConfirmTarget(null);
            setBuyCountdownSec(null);
          }}
        >
          <div
            className="w-full max-w-xs bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative w-14 h-14 mx-auto flex items-center justify-center">
              {buyCountdownSec !== null ? (
                <>
                  <span className="absolute inset-0 rounded-full border-[3px] border-emerald-100" />
                  <span className="absolute inset-0 rounded-full border-[3px] border-transparent border-t-emerald-600 border-r-emerald-500 animate-spin" />
                  <span className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <QrCode className="w-4 h-4 animate-pulse" />
                  </span>
                </>
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <QrCode className="w-6 h-6" />
                </div>
              )}
            </div>

            {buyCountdownSec === null ? (
              <>
                <div className="space-y-1">
                  <h4 className="text-base font-extrabold text-slate-950">
                    Yakin beli?
                  </h4>
                  <p className="text-xs text-slate-500">
                    {buyConfirmTarget.isAllBundle
                      ? `Paket Semua (${buyConfirmTarget.selectedCount} Foto HD)`
                      : `${buyConfirmTarget.selectedCount} Foto HD`}{" "}
                    •{" "}
                    <strong className="text-slate-900">
                      {formatRupiah(buyConfirmTarget.totalHarga)}
                    </strong>
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setBuyConfirmTarget(null)}
                    className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition cursor-pointer"
                  >
                    Tidak
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuyCountdownSec(7)}
                    className="py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition cursor-pointer"
                  >
                    Ya
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <h4 className="text-base font-extrabold text-slate-950">
                    Menyiapkan QRIS...
                  </h4>
                  <p className="text-xs text-slate-500">
                    QRIS akan muncul otomatis dalam{" "}
                    <strong className="text-emerald-700">
                      {buyCountdownSec} detik
                    </strong>
                    .
                  </p>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <style>{`@keyframes qrisFill7s{from{width:0%}to{width:100%}}`}</style>
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600"
                    style={{ animation: "qrisFill7s 7s linear forwards" }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBuyConfirmTarget(null);
                    setBuyCountdownSec(null);
                  }}
                  className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition cursor-pointer"
                >
                  Batalkan
                </button>
              </>
            )}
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
        onClose={() => {
          setPaymentPhoto(null);
          setPendingQrisMap(getPendingQrisMap());
        }}
        onPendingChange={() => setPendingQrisMap(getPendingQrisMap())}
        onPaidSuccess={(photoId, token) => {
          setPaidTokens((prev) => ({ ...prev, [photoId]: token }));
          setPendingQrisMap(getPendingQrisMap());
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
