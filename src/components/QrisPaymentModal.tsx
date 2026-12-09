"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
  AlertCircle,
} from "lucide-react";
import { formatRupiah } from "@/lib/format";

declare global {
  interface Window {
    snap?: {
      embed: (
        snapToken: string,
        options: {
          embedId: string;
          onSuccess?: (result: unknown) => void;
          onPending?: (result: unknown) => void;
          onError?: (result: unknown) => void;
          onClose?: () => void;
        }
      ) => void;
      hide?: () => void;
    };
  }
}

const PAID_STORAGE_KEY = "lensa26_paid_photo_tokens_v1";

export function getSavedPaidToken(photoId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PAID_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return typeof map?.[photoId] === "string" ? map[photoId] : null;
  } catch {
    return null;
  }
}

export function savePaidToken(photoId: string, token: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(PAID_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[photoId] = token;
    localStorage.setItem(PAID_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getPublicPhotoPrice(): number {
  const raw = process.env.NEXT_PUBLIC_PHOTO_PRICE || "10000";
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 10000;
}

function loadMidtransSnapScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("SSR"));
      return;
    }
    if (window.snap) {
      resolve();
      return;
    }
    const existing = document.getElementById(
      "midtrans-snap-script"
    ) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("snap load failed")), {
        once: true,
      });
      return;
    }

    const clientKey = (
      process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || ""
    ).trim();
    const script = document.createElement("script");
    script.id = "midtrans-snap-script";
    script.src = "https://app.midtrans.com/snap/snap.js";
    if (clientKey) {
      script.setAttribute("data-client-key", clientKey);
    }
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("snap load failed"));
    document.head.appendChild(script);
  });
}

export interface QrisTargetPhoto {
  id: string;
  queueCode: string;
  participantName?: string | null;
}

interface QrisPaymentModalProps {
  photo: QrisTargetPhoto | null;
  initialPrice?: number;
  onClose: () => void;
  onPaidSuccess?: (photoId: string, downloadToken: string) => void;
}

interface QrisOrderState {
  mode: "core" | "snap";
  orderId: string;
  amount: number;
  qrString: string | null;
  qrUrl: string | null;
  snapToken: string | null;
  redirectUrl: string | null;
  expiresAt: string | null;
}

export function QrisPaymentModal({
  photo,
  initialPrice,
  onClose,
  onPaidSuccess,
}: QrisPaymentModalProps) {
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [snapFallback, setSnapFallback] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<QrisOrderState | null>(null);
  const [status, setStatus] = useState<
    "IDLE" | "PENDING" | "PAID" | "EXPIRED" | "FAILED"
  >("IDLE");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number>(900);
  const embeddedTokenRef = useRef<string | null>(null);

  const createQris = useCallback(async (target: QrisTargetPhoto) => {
    setLoading(true);
    setError(null);
    setSnapFallback(false);
    setOrder(null);
    setDownloadUrl(null);
    setStatus("IDLE");
    embeddedTokenRef.current = null;

    try {
      const res = await fetch("/api/payments/qris", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoId: target.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal membuat QRIS Midtrans.");
        setStatus("FAILED");
        return;
      }

      if (data.free && data.downloadUrl) {
        setOrder({
          mode: "core",
          orderId: "GRATIS",
          amount: 0,
          qrString: null,
          qrUrl: null,
          snapToken: null,
          redirectUrl: null,
          expiresAt: null,
        });
        setDownloadUrl(data.downloadUrl);
        setStatus("PAID");
        return;
      }

      setOrder({
        mode: data.mode === "core" ? "core" : "snap",
        orderId: data.orderId,
        amount: data.amount,
        qrString: data.qrString || null,
        qrUrl: data.qrUrl || null,
        snapToken: data.snapToken || null,
        redirectUrl: data.redirectUrl || null,
        expiresAt: data.expiresAt || null,
      });
      setStatus("PENDING");
      if (data.expiresAt) {
        const diff = Math.max(
          0,
          Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000)
        );
        setRemainingSec(diff || 900);
      } else {
        setRemainingSec(900);
      }
    } catch {
      setError("Koneksi gagal saat membuat kode QRIS.");
      setStatus("FAILED");
    } finally {
      setLoading(false);
    }
  }, []);

  // Inisialisasi saat modal dibuka
  useEffect(() => {
    if (!photo) {
      embeddedTokenRef.current = null;
      return;
    }

    const timer = setTimeout(() => {
      const existingToken = getSavedPaidToken(photo.id);
      if (existingToken) {
        setStatus("PAID");
        setOrder({
          mode: "core",
          orderId: "LUNAS",
          amount: getPublicPhotoPrice(),
          qrString: null,
          qrUrl: null,
          snapToken: null,
          redirectUrl: null,
          expiresAt: null,
        });
        setDownloadUrl(
          `/api/photos/${photo.id}/download?token=${encodeURIComponent(existingToken)}`
        );
        return;
      }
      void createQris(photo);
    }, 0);

    return () => clearTimeout(timer);
  }, [photo, createQris]);

  const checkPaymentStatus = useCallback(
    async (orderId: string, photoId: string, manual = false) => {
      if (manual) setChecking(true);
      try {
        const res = await fetch(
          `/api/payments/${encodeURIComponent(orderId)}/status`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();

        if (data.status === "PAID" && data.downloadToken) {
          savePaidToken(photoId, data.downloadToken);
          const url =
            data.downloadUrl ||
            `/api/photos/${photoId}/download?token=${encodeURIComponent(
              data.downloadToken
            )}`;
          setStatus("PAID");
          setDownloadUrl(url);
          onPaidSuccess?.(photoId, data.downloadToken);

          const link = document.createElement("a");
          link.href = url;
          link.download = "";
          document.body.appendChild(link);
          link.click();
          link.remove();
        } else if (data.status === "EXPIRED") {
          setStatus("EXPIRED");
        } else if (data.status === "FAILED") {
          setStatus("FAILED");
          setError("Transaksi QRIS dibatalkan atau gagal.");
        }
      } catch {
        // Abaikan error jaringan sesaat saat polling
      } finally {
        if (manual) setChecking(false);
      }
    },
    [onPaidSuccess]
  );

  // Embed Midtrans Snap QRIS langsung di dalam modal
  useEffect(() => {
    if (
      !photo ||
      status !== "PENDING" ||
      !order ||
      order.mode !== "snap" ||
      !order.snapToken
    ) {
      return;
    }

    if (embeddedTokenRef.current === order.snapToken) return;
    let cancelled = false;

    loadMidtransSnapScript()
      .then(() => {
        if (cancelled || !window.snap || !order.snapToken) return;
        const container = document.getElementById("midtrans-qris-embed");
        if (!container) return;
        container.innerHTML = "";
        embeddedTokenRef.current = order.snapToken;

        window.snap.embed(order.snapToken, {
          embedId: "midtrans-qris-embed",
          onSuccess: () => {
            void checkPaymentStatus(order.orderId, photo.id, true);
          },
          onPending: () => {
            void checkPaymentStatus(order.orderId, photo.id, false);
          },
          onError: () => {
            if (!cancelled) {
              setSnapFallback(true);
            }
          },
        });
      })
      .catch(() => {
        if (!cancelled) setSnapFallback(true);
      });

    return () => {
      cancelled = true;
    };
  }, [photo, order, status, checkPaymentStatus]);

  // Auto-polling status pembayaran tiap 3 detik saat PENDING
  useEffect(() => {
    if (!photo || !order || status !== "PENDING") return;
    const poll = setInterval(() => {
      void checkPaymentStatus(order.orderId, photo.id, false);
    }, 3000);
    return () => clearInterval(poll);
  }, [photo, order, status, checkPaymentStatus]);

  // Countdown timer sisa waktu QRIS
  useEffect(() => {
    if (status !== "PENDING") return;
    const tick = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setStatus("EXPIRED");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [status]);

  if (!photo) return null;

  const mins = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const secs = String(remainingSec % 60).padStart(2, "0");
  const displayAmount = order?.amount ?? initialPrice ?? getPublicPhotoPrice();

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[94vh] overflow-y-auto bg-white rounded-3xl border border-slate-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 px-5 py-4 bg-gradient-to-r from-[#047857] to-[#065F46] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold leading-tight">
                Pembayaran QRIS Instan
              </h2>
              <p className="text-[11px] text-emerald-100">
                #{photo.queueCode}
                {photo.participantName ? ` • ${photo.participantName}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pembayaran QRIS"
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Kotak Total Pembayaran */}
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide">
                Total Pembayaran
              </p>
              <p className="text-2xl font-extrabold text-emerald-950 tabular-nums">
                {formatRupiah(displayAmount)}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-emerald-200 text-[11px] font-bold text-emerald-800">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Midtrans QRIS
              </span>
              {status === "PENDING" && (
                <p className="mt-1 text-[11px] font-mono font-bold text-amber-700 flex items-center justify-end gap-1">
                  <Clock className="w-3 h-3" />
                  {mins}:{secs}
                </p>
              )}
            </div>
          </div>

          {/* State: Loading */}
          {loading && (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-[#047857]" />
              <p className="text-xs font-semibold">
                Menyiapkan QRIS Midtrans...
              </p>
            </div>
          )}

          {/* State: PENDING -> Langsung Tampilkan QRIS di Layar */}
          {!loading && status === "PENDING" && order && (
            <div className="space-y-3.5 text-center">
              {order.mode === "snap" ? (
                <div className="space-y-2.5">
                  <div
                    id="midtrans-qris-embed"
                    className="w-full min-h-[430px] rounded-2xl overflow-hidden border border-slate-200 bg-white flex items-center justify-center"
                  >
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <Loader2 className="w-6 h-6 animate-spin text-[#047857]" />
                      <span className="text-xs font-medium">
                        Memuat tampilan QRIS...
                      </span>
                    </div>
                  </div>

                  {(snapFallback || order.redirectUrl) && order.redirectUrl && (
                    <a
                      href={order.redirectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-blue-800 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      QRIS tidak tampil? Buka langsung di halaman Midtrans
                    </a>
                  )}
                </div>
              ) : (
                <div className="inline-flex flex-col items-center bg-slate-50 border border-slate-200 rounded-2xl p-4">
                  <span className="text-[11px] font-extrabold tracking-widest text-slate-700 mb-2">
                    QRIS • SCAN UNTUK BAYAR
                  </span>
                  <div className="bg-white p-3 rounded-xl border-2 border-slate-200 shadow-xs">
                    {order.qrString ? (
                      <QRCodeSVG
                        value={order.qrString}
                        size={216}
                        level="M"
                        bgColor="#FFFFFF"
                        fgColor="#0F172A"
                        includeMargin={false}
                      />
                    ) : order.qrUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={order.qrUrl}
                        alt="Kode QRIS Pembayaran"
                        className="w-56 h-56 object-contain"
                      />
                    ) : null}
                  </div>
                </div>
              )}

              <p className="text-[10px] font-mono text-slate-500">
                Order: {order.orderId}
              </p>

              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-amber-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Menunggu konfirmasi pembayaran otomatis...
              </div>

              <button
                type="button"
                disabled={checking}
                onClick={() =>
                  void checkPaymentStatus(order.orderId, photo.id, true)
                }
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`}
                />
                {checking ? "Memeriksa Status..." : "Sudah Bayar? Cek Status"}
              </button>
            </div>
          )}

          {/* State: PAID -> Foto HD Langsung Terbuka */}
          {!loading && status === "PAID" && downloadUrl && (
            <div className="py-4 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-slate-900">
                  Pembayaran Berhasil!
                </h3>
                <p className="text-xs text-slate-600">
                  Foto HD bersih tanpa watermark untuk{" "}
                  <span className="font-bold">#{photo.queueCode}</span> sudah
                  terbuka dan siap diunduh.
                </p>
              </div>
              <div className="space-y-2.5">
                <a
                  href={downloadUrl}
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-[#047857] hover:bg-[#065F46] text-white text-sm font-extrabold shadow-sm transition"
                >
                  <Download className="w-4 h-4" />
                  Unduh Foto HD Asli (.JPG)
                </a>

                <button
                  type="button"
                  onClick={async () => {
                    const fullUrl =
                      typeof window !== "undefined"
                        ? `${window.location.origin}${downloadUrl}`
                        : downloadUrl;
                    try {
                      await navigator.clipboard.writeText(fullUrl);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2500);
                    } catch {
                      // Ignore clipboard permission failure
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      Link Unduh Pribadi Tersalin ✓
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Salin Link Unduh Pribadi (Simpan untuk Unduh Ulang)
                    </>
                  )}
                </button>
                <p className="text-[10px] text-slate-400">
                  Simpan link pribadi ini jika ingin mengunduh ulang foto HD dari
                  browser/HP lain tanpa membayar lagi.
                </p>
              </div>
            </div>
          )}

          {/* State: EXPIRED / FAILED */}
          {!loading && (status === "EXPIRED" || status === "FAILED") && (
            <div className="py-4 text-center space-y-3.5">
              <div className="w-12 h-12 mx-auto rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-rose-700">
                {error ||
                  "Waktu pembayaran QRIS telah habis. Silakan buat kode QRIS baru."}
              </p>
              <button
                type="button"
                onClick={() => void createQris(photo)}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-xs font-bold transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Buat Kode QRIS Baru
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
