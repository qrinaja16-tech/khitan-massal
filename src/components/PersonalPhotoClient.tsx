"use client";

import { useEffect, useState } from "react";
import { Clock, Download, QrCode, ShieldAlert } from "lucide-react";
import {
  ProtectedImageBox,
  useAntiCaptureShield,
} from "@/components/ProtectedImageBox";
import {
  getSavedPaidToken,
  QrisPaymentModal,
} from "@/components/QrisPaymentModal";
import { formatRupiah } from "@/lib/format";
import {
  formatRemainingFreeWindow,
  formatWibDateTime,
  getEffectivePhotoPrice,
  isFreeWindowActive,
} from "@/lib/pricing";

interface PersonalPhotoClientProps {
  photoId: string;
  queueCode: string;
  participantLabel: string;
  participantName: string | null;
  sessionName: string;
  sessionTimeRange: string;
  previewUrl: string;
  photoPrice: number;
  freeUntilEnabled: boolean;
  freeUntilAt: string | null;
}

export function PersonalPhotoClient({
  photoId,
  queueCode,
  participantLabel,
  participantName,
  sessionName,
  sessionTimeRange,
  previewUrl,
  photoPrice,
  freeUntilEnabled,
  freeUntilAt,
}: PersonalPhotoClientProps) {
  const { privacyBlur, shieldNotice } = useAntiCaptureShield();
  const [paidToken, setPaidToken] = useState<string | null>(null);
  const [showQris, setShowQris] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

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
            className="aspect-[639/1011] w-full rounded-2xl bg-slate-100 border border-slate-200"
            imgClassName="w-full h-full object-contain"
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
        </div>
      </section>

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
