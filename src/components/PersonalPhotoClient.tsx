"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  QrCode,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type { PhotoCommentDto, VisitorDto } from "@/types/photobooth";
import {
  buildWatermarkDataUri,
  useAntiCaptureShield,
} from "@/components/ProtectedImageBox";
import {
  getSavedPaidToken,
  QrisPaymentModal,
} from "@/components/QrisPaymentModal";
import { PhotoSocialSection } from "@/components/PhotoSocialSection";
import { formatRupiah } from "@/lib/format";
import {
  formatRemainingFreeWindow,
  formatWibDateTime,
  getEffectivePhotoPrice,
  isFreeWindowActive,
} from "@/lib/pricing";

interface PersonalPhotoClientProps {
  photoId: string;
  slug?: string | null;
  queueCode: string;
  participantLabel: string;
  participantName: string | null;
  sessionName: string;
  sessionTimeRange: string;
  previewUrl: string;
  albumPhotos?: Array<{ id: string; queueCode: string; previewUrl: string }>;
  photoPrice: number;
  freeUntilEnabled: boolean;
  freeUntilAt: string | null;
  initialVisitor?: VisitorDto | null;
  initialLikeCount?: number;
  initialLikedByMe?: boolean;
  initialComments?: PhotoCommentDto[];
  initialCommentDeleteWindowMinutes?: number;
}

export function PersonalPhotoClient({
  photoId,
  slug,
  queueCode,
  participantLabel,
  participantName,
  sessionName,
  sessionTimeRange,
  previewUrl,
  albumPhotos = [],
  photoPrice,
  freeUntilEnabled,
  freeUntilAt,
  initialVisitor = null,
  initialLikeCount = 0,
  initialLikedByMe = false,
  initialComments = [],
  initialCommentDeleteWindowMinutes = 10,
}: PersonalPhotoClientProps) {
  const { privacyBlur, shieldNotice } = useAntiCaptureShield();
  const [paidToken, setPaidToken] = useState<string | null>(null);
  const [showQris, setShowQris] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [visitor, setVisitor] = useState<VisitorDto | null>(initialVisitor);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [albumIdx, setAlbumIdx] = useState(0);
  const slides =
    albumPhotos.length > 0
      ? albumPhotos
      : [{ id: photoId, queueCode, previewUrl }];

  const handleDownloadStoryWa = () => {
    const activeSlide = slides[albumIdx] ?? slides[0];
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 0, 1920);
    grad.addColorStop(0, "#022c22");
    grad.addColorStop(0.5, "#064e3b");
    grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1920);

    ctx.fillStyle = "#fcd34d";
    ctx.font = "bold 42px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("BARAKALLAHU FIIKUM", 540, 170);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 56px sans-serif";
    ctx.fillText("Selamat Khitan", 540, 250);

    ctx.fillStyle = "#6ee7b7";
    ctx.font = "bold 62px sans-serif";
    ctx.fillText(participantName || participantLabel, 540, 340);

    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const boxW = 780;
      const boxH = 1080;
      const x = (1080 - boxW) / 2;
      const y = 420;
      ctx.fillStyle = "#fcd34d";
      ctx.fillRect(x - 10, y - 10, boxW + 20, boxH + 20);
      ctx.drawImage(img, x, y, boxW, boxH);

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 32px sans-serif";
      ctx.fillText("Yayasan Cahaya Teladan Al Fatih • 26 Des 2026", 540, 1620);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 26px sans-serif";
      ctx.fillText("Dokumentasi Resmi by Adverta Media", 540, 1680);

      const link = document.createElement("a");
      link.download = `Story-WA-${(participantName || queueCode).replace(/\s+/g, "-")}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    img.src = activeSlide.previewUrl;
  };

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

  const freeActive =
    nowMs !== null
      ? isFreeWindowActive({ freeUntilEnabled, freeUntilAt }, nowMs)
      : isFreeWindowActive({ freeUntilEnabled, freeUntilAt });
  const price =
    nowMs !== null
      ? getEffectivePhotoPrice(
          { photoPrice, freeUntilEnabled, freeUntilAt },
          nowMs
        )
      : getEffectivePhotoPrice({ photoPrice, freeUntilEnabled, freeUntilAt });
  const remainingFree =
    nowMs !== null && freeActive
      ? formatRemainingFreeWindow(freeUntilAt, nowMs)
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
      setPaidToken(getSavedPaidToken(photoId));
    }, 0);
    return () => clearTimeout(timer);
  }, [photoId]);

  const paidDownloadUrl = paidToken
    ? `/api/photos/${photoId}/download?token=${encodeURIComponent(paidToken)}`
    : null;

  return (
    <>
      {shieldNotice && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[80] max-w-sm w-[92%] px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-semibold shadow-xl flex items-center gap-2 border border-amber-400/40">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{shieldNotice}</span>
        </div>
      )}

      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="p-5 pb-3 text-center space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Kenang-Kenangan Khitan Massal
          </p>
          <h1 className="text-xl font-extrabold text-slate-900">
            {participantLabel}
          </h1>
          <p className="text-xs text-slate-500">
            {sessionName} • {sessionTimeRange}
          </p>
        </div>

        <div className="px-4 pb-4">
          <div className="relative aspect-[639/1011] w-full rounded-2xl bg-white border border-slate-200 overflow-hidden">
            <div
              id="personal-album-track"
              onScroll={(e) => {
                if (slides.length <= 1) return;
                const el = e.currentTarget;
                const next = Math.round(
                  el.scrollLeft / Math.max(1, el.clientWidth)
                );
                if (next !== albumIdx) setAlbumIdx(next);
              }}
              className="flex h-full w-full overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {slides.map((s) => (
                <div key={s.id} className="w-full h-full shrink-0 snap-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={s.previewUrl}
                    alt={`Pratinjau ${participantLabel}`}
                    loading="eager"
                    draggable={false}
                    className={`w-full h-full object-cover select-none pointer-events-none ${
                      privacyBlur ? "blur-xl" : ""
                    }`}
                  />
                </div>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute -inset-1/2 -rotate-[24deg]"
              style={{
                backgroundImage: buildWatermarkDataUri("Adverta Media"),
                backgroundRepeat: "repeat",
                backgroundSize: "200px 116px",
              }}
            />
            {slides.length > 1 && (
              <>
                <span className="pointer-events-none absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full bg-slate-950/75 text-white text-[11px] font-extrabold">
                  {albumIdx + 1} / {slides.length} Foto
                </span>
                <button
                  type="button"
                  aria-label="Foto sebelumnya"
                  onClick={() => {
                    const track = document.getElementById(
                      "personal-album-track"
                    );
                    const targetIdx =
                      (albumIdx - 1 + slides.length) % slides.length;
                    if (track) {
                      track.scrollTo({
                        left: targetIdx * track.clientWidth,
                        behavior: "smooth",
                      });
                    }
                  }}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-950/70 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Foto berikutnya"
                  onClick={() => {
                    const track = document.getElementById(
                      "personal-album-track"
                    );
                    const targetIdx = (albumIdx + 1) % slides.length;
                    if (track) {
                      track.scrollTo({
                        left: targetIdx * track.clientWidth,
                        behavior: "smooth",
                      });
                    }
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-950/70 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="px-5 pb-5 space-y-2.5">
          {freeActive && photoPrice > 0 && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-center space-y-0.5">
              <p className="text-xs font-extrabold text-emerald-900 flex items-center justify-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  Gratis Unduh HD Hari-H s.d. {formatWibDateTime(freeUntilAt)}
                </span>
              </p>
              <p className="text-[11px] text-emerald-700">
                {remainingFree ? `Sisa waktu gratis: ${remainingFree} • ` : ""}
                Setelah batas waktu tarif {formatRupiah(photoPrice)} via QRIS.
              </p>
            </div>
          )}

          {price <= 0 ? (
            <a
              href={`/api/photos/${photoId}/download`}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-[#047857] hover:bg-[#065F46] active:scale-[0.99] text-white text-sm font-extrabold shadow-sm transition"
            >
              <Download className="w-4 h-4" />
              Unduh Kualitas Asli (Gratis HD JPG)
            </a>
          ) : paidDownloadUrl ? (
            <div className="space-y-2">
              <a
                href={paidDownloadUrl}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-[#047857] hover:bg-[#065F46] active:scale-[0.99] text-white text-sm font-extrabold shadow-sm transition"
              >
                <Download className="w-4 h-4" />
                Unduh Kualitas Asli (HD JPG) ✓
              </a>
              <button
                type="button"
                onClick={handleDownloadStoryWa}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold transition cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-600" />
                Bonus: Unduh Story WA (Selamat Khitan)
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowQris(true)}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-blue-900 hover:bg-blue-800 active:scale-[0.99] text-white text-sm font-extrabold shadow-sm transition cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              Bayar QRIS &amp; Unduh HD ({formatRupiah(price)})
            </button>
          )}

          <p className="text-center text-[11px] text-slate-400">
            {price <= 0
              ? "Klik tombol di atas untuk langsung menyimpan file HD asli tanpa watermark ke HP Anda."
              : "Foto pratinjau dilindungi watermark. Selesaikan pembayaran QRIS untuk mendapatkan file HD asli tanpa watermark."}
          </p>

          {/* Like, Komen & Share */}
          <div className="pt-3 border-t border-slate-100">
            <PhotoSocialSection
              photoId={photoId}
              queueCode={queueCode}
              participantName={participantName}
              slug={slug}
              visitor={visitor}
              onVisitorAssigned={(v) => setVisitor(v)}
              initialLikeCount={initialLikeCount}
              initialLikedByMe={initialLikedByMe}
              initialComments={initialComments}
              initialCommentDeleteWindowMinutes={initialCommentDeleteWindowMinutes}
              onToast={(msg) => {
                setToastMsg(msg);
                setTimeout(() => setToastMsg(null), 2500);
              }}
            />
          </div>
        </div>
      </section>

      {toastMsg && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[80] px-4 py-2.5 rounded-full bg-slate-950 text-white text-xs font-semibold shadow-xl flex items-center gap-2 border border-white/10">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      <QrisPaymentModal
        photo={
          showQris
            ? { id: photoId, queueCode, participantName }
            : null
        }
        initialPrice={price}
        onClose={() => setShowQris(false)}
        onPaidSuccess={(_id, token) => {
          setPaidToken(token);
        }}
      />
    </>
  );
}
