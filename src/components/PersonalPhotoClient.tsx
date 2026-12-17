"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Download, QrCode, ShieldAlert } from "lucide-react";
import type { PhotoCommentDto, VisitorDto } from "@/types/photobooth";
import {
  ProtectedImageBox,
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
          <ProtectedImageBox
            src={previewUrl}
            alt={`Pratinjau ${participantLabel}`}
            watermarkLabel="Adverta Media"
            className="aspect-[639/1011] w-full rounded-2xl bg-white border border-slate-200 overflow-hidden"
            imgClassName="w-full h-full object-cover"
            loading="eager"
            fetchPriority="high"
            obscured={privacyBlur}
            showLockBadge={price > 0 && !paidToken}
          />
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
            <a
              href={paidDownloadUrl}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-[#047857] hover:bg-[#065F46] active:scale-[0.99] text-white text-sm font-extrabold shadow-sm transition"
            >
              <Download className="w-4 h-4" />
              Unduh Kualitas Asli (HD JPG) ✓
            </a>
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
