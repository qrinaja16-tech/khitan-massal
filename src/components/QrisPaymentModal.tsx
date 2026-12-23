"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  Receipt,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { formatRupiah } from "@/lib/format";
import { downloadDigitalReceiptPng } from "@/lib/receipt-image";
import { AdvertaLogoMark } from "@/components/AdvertaLogoMark";

const PAID_STORAGE_KEY = "lensa26_paid_photo_tokens_v1";
const PAID_RECEIPT_STORAGE_KEY = "lensa26_paid_receipts_v1";
const PENDING_QRIS_STORAGE_KEY = "lensa26_pending_qris_v1";

export interface PendingQrisEntry {
  photoId: string;
  queueCode: string;
  participantName?: string | null;
  selectedCount?: number;
  isAllBundle?: boolean;
  expiresAtMs: number;
  order?: {
    orderId: string;
    amount: number;
    qrUrl: string | null;
    qrString: string | null;
    expiresAt: string | null;
  };
}

export function getParticipantGroupKey(p: {
  participantName?: string | null;
  queueCode: string;
}): string {
  return (p.participantName || p.queueCode).trim().toLowerCase();
}

export function getPendingQrisMap(): Record<string, PendingQrisEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PENDING_QRIS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PendingQrisEntry>;
    const now = Date.now();
    const cleaned: Record<string, PendingQrisEntry> = {};
    let changed = false;
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.expiresAtMs === "number" && v.expiresAtMs > now) {
        cleaned[k] = v;
      } else {
        changed = true;
      }
    }
    if (changed) {
      localStorage.setItem(PENDING_QRIS_STORAGE_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function savePendingQris(groupKey: string, entry: PendingQrisEntry): void {
  if (typeof window === "undefined") return;
  try {
    const map = getPendingQrisMap();
    map[groupKey] = entry;
    localStorage.setItem(PENDING_QRIS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPendingQris(groupKey: string): void {
  if (typeof window === "undefined") return;
  try {
    const map = getPendingQrisMap();
    if (groupKey in map) {
      delete map[groupKey];
      localStorage.setItem(PENDING_QRIS_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore
  }
}
const activeOrderCache = new Map<
  string,
  { order: QrisOrderState; expiresAtMs: number }
>();

interface SavedReceipt {
  orderId: string;
  amount: number;
  paidAt: string;
}

function getSavedReceipt(photoId: string): SavedReceipt | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PAID_RECEIPT_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SavedReceipt>;
    return map?.[photoId] ?? null;
  } catch {
    return null;
  }
}

function saveReceipt(photoId: string, receipt: SavedReceipt): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(PAID_RECEIPT_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, SavedReceipt>) : {};
    map[photoId] = receipt;
    localStorage.setItem(PAID_RECEIPT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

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

export interface QrisTargetPhoto {
  id: string;
  queueCode: string;
  participantName?: string | null;
  selectedCount?: number;
  isAllBundle?: boolean;
}

interface QrisPaymentModalProps {
  photo: QrisTargetPhoto | null;
  initialPrice?: number;
  onClose: () => void;
  onPaidSuccess?: (photoId: string, downloadToken: string) => void;
  onPendingChange?: () => void;
}

interface QrisOrderState {
  orderId: string;
  amount: number;
  qrUrl: string | null;
  qrString: string | null;
  expiresAt: string | null;
}

export function QrisPaymentModal({
  photo,
  initialPrice,
  onClose,
  onPaidSuccess,
  onPendingChange,
}: QrisPaymentModalProps) {
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [qrImgError, setQrImgError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<QrisOrderState | null>(null);
  const [status, setStatus] = useState<
    "IDLE" | "PENDING" | "PAID" | "EXPIRED" | "FAILED"
  >("IDLE");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [paidAtIso, setPaidAtIso] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const [savingReceiptImg, setSavingReceiptImg] = useState(false);
  const [autoDownloadNotice, setAutoDownloadNotice] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number>(900);

  const onPaidSuccessRef = useRef(onPaidSuccess);
  const autoDownloadedRef = useRef<string | null>(null);
  const targetPhotoRef = useRef<QrisTargetPhoto | null>(photo);
  useEffect(() => {
    onPaidSuccessRef.current = onPaidSuccess;
  }, [onPaidSuccess]);
  useEffect(() => {
    targetPhotoRef.current = photo;
  }, [photo]);

  const triggerDualAutoDownload = useCallback(
    (params: {
      photoUrl: string;
      orderId: string;
      queueCode: string;
      participantName?: string | null;
      amount: number;
      paidAtIso: string;
    }) => {
      const dedupeKey = `${params.orderId}:${params.queueCode}`;
      if (autoDownloadedRef.current === dedupeKey) return;
      autoDownloadedRef.current = dedupeKey;
      setAutoDownloadNotice(true);

      // 1) Auto-download Foto HD (.JPG)
      const link = document.createElement("a");
      link.href = params.photoUrl;
      link.download = "";
      document.body.appendChild(link);
      link.click();
      link.remove();

      // 2) Auto-download Struk Digital Resmi (.PNG) setelah jeda singkat agar tidak diblokir browser
      setTimeout(() => {
        void downloadDigitalReceiptPng({
          orderId: params.orderId,
          queueCode: params.queueCode,
          participantName: params.participantName,
          amount: params.amount,
          paidAtIso: params.paidAtIso,
        });
      }, 750);
    },
    []
  );

  const createQris = useCallback(
    async (target: QrisTargetPhoto, forceNew = false) => {
      const cacheKey = `${target.id}:${target.selectedCount ?? 0}:${target.isAllBundle ? 1 : 0}:${initialPrice ?? "default"}`;
      if (!forceNew) {
        const persisted = getPendingQrisMap()[getParticipantGroupKey(target)];
        if (
          persisted?.order &&
          persisted.expiresAtMs - Date.now() > 10_000
        ) {
          setError(null);
          setQrImgError(false);
          setDownloadUrl(null);
          setOrder(persisted.order);
          setStatus("PENDING");
          setRemainingSec(
            Math.max(1, Math.floor((persisted.expiresAtMs - Date.now()) / 1000))
          );
          setLoading(false);
          return;
        }
        const cached = activeOrderCache.get(cacheKey);
        if (cached && cached.expiresAtMs - Date.now() > 45_000) {
          setError(null);
          setQrImgError(false);
          setDownloadUrl(null);
          setOrder(cached.order);
          setStatus("PENDING");
          setRemainingSec(
            Math.max(1, Math.floor((cached.expiresAtMs - Date.now()) / 1000))
          );
          setLoading(false);
          return;
        }
      } else {
        activeOrderCache.delete(cacheKey);
      }

      setLoading(true);
      setError(null);
      setQrImgError(false);
      setOrder(null);
      setDownloadUrl(null);
      setStatus("IDLE");

      try {
        const res = await fetch("/api/payments/qris", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photoId: target.id,
            ...(target.selectedCount ? { selectedCount: target.selectedCount } : {}),
            ...(target.isAllBundle ? { isAllBundle: true } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Gagal membuat kode QRIS Midtrans.");
          setStatus("FAILED");
          return;
        }

        if (data.free && data.downloadUrl) {
          const paidAt = new Date().toISOString();
          setOrder({
            orderId: "GRATIS",
            amount: 0,
            qrUrl: null,
            qrString: null,
            expiresAt: null,
          });
          setPaidAtIso(paidAt);
          setDownloadUrl(data.downloadUrl);
          setStatus("PAID");
          triggerDualAutoDownload({
            photoUrl: data.downloadUrl,
            orderId: "GRATIS",
            queueCode: target.queueCode,
            participantName: target.participantName,
            amount: 0,
            paidAtIso: paidAt,
          });
          return;
        }

        const nextOrder: QrisOrderState = {
          orderId: data.orderId,
          amount: data.amount,
          qrUrl: data.qrUrl || null,
          qrString: data.qrString || null,
          expiresAt: data.expiresAt || null,
        };
        const expiresAtMs = data.expiresAt
          ? new Date(data.expiresAt).getTime()
          : Date.now() + 900_000;

        activeOrderCache.set(`${target.id}:${data.amount}`, {
          order: nextOrder,
          expiresAtMs,
        });
        activeOrderCache.set(cacheKey, {
          order: nextOrder,
          expiresAtMs,
        });
        savePendingQris(getParticipantGroupKey(target), {
          photoId: target.id,
          queueCode: target.queueCode,
          participantName: target.participantName,
          selectedCount: target.selectedCount,
          isAllBundle: target.isAllBundle,
          expiresAtMs,
          order: nextOrder,
        });
        onPendingChange?.();

        setOrder(nextOrder);
        setStatus("PENDING");
        const diff = Math.max(
          0,
          Math.floor((expiresAtMs - Date.now()) / 1000)
        );
        setRemainingSec(diff || 900);
      } catch {
        setError("Koneksi gagal saat membuat kode QRIS.");
        setStatus("FAILED");
      } finally {
        setLoading(false);
      }
    },
    [initialPrice, triggerDualAutoDownload]
  );

  // Inisialisasi saat modal dibuka
  useEffect(() => {
    if (!photo) return;

    const timer = setTimeout(() => {
      const existingToken = getSavedPaidToken(photo.id);
      if (existingToken) {
        const savedReceipt = getSavedReceipt(photo.id);
        setStatus("PAID");
        setOrder({
          mode: "core",
          orderId: savedReceipt?.orderId || "LUNAS",
          amount: savedReceipt?.amount ?? initialPrice ?? getPublicPhotoPrice(),
          qrString: null,
          qrUrl: null,
          expiresAt: null,
        } as QrisOrderState);
        setPaidAtIso(savedReceipt?.paidAt || null);
        setDownloadUrl(
          `/api/photos/${photo.id}/download?token=${encodeURIComponent(existingToken)}`
        );
        return;
      }
      void createQris(photo);
    }, 0);

    return () => clearTimeout(timer);
  }, [photo, initialPrice, createQris]);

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
          const paidAt = data.paidAt || new Date().toISOString();
          const finalOrderId = data.orderId || orderId;
          const finalAmount = Number(data.amount ?? 0);
          saveReceipt(photoId, {
            orderId: finalOrderId,
            amount: finalAmount,
            paidAt,
          });
          setPaidAtIso(paidAt);
          const url =
            data.downloadUrl ||
            `/api/photos/${photoId}/download?token=${encodeURIComponent(
              data.downloadToken
            )}`;
          setStatus("PAID");
          if (typeof navigator !== "undefined" && navigator.vibrate) {
            navigator.vibrate([30, 40, 30]);
          }
          setDownloadUrl(url);
          onPaidSuccessRef.current?.(photoId, data.downloadToken);

          const currentTarget = targetPhotoRef.current;
          if (currentTarget) {
            clearPendingQris(getParticipantGroupKey(currentTarget));
            onPendingChange?.();
          }
          triggerDualAutoDownload({
            photoUrl: url,
            orderId: finalOrderId,
            queueCode: currentTarget?.queueCode || "FOTO",
            participantName: currentTarget?.participantName,
            amount: finalAmount,
            paidAtIso: paidAt,
          });
        } else if (data.status === "EXPIRED") {
          const currentTarget = targetPhotoRef.current;
          if (currentTarget) {
            clearPendingQris(getParticipantGroupKey(currentTarget));
            onPendingChange?.();
          }
          setStatus("EXPIRED");
        } else if (data.status === "FAILED") {
          const currentTarget = targetPhotoRef.current;
          if (currentTarget) {
            clearPendingQris(getParticipantGroupKey(currentTarget));
            onPendingChange?.();
          }
          setStatus("FAILED");
          setError("Transaksi QRIS dibatalkan atau gagal.");
        }
      } catch {
        // Abaikan error jaringan sesaat saat polling
      } finally {
        if (manual) setChecking(false);
      }
    },
    [triggerDualAutoDownload]
  );

  const activePhotoId = photo?.id ?? null;
  const activeOrderId = order?.orderId ?? null;

  // Auto-polling status pembayaran tiap 3 detik saat PENDING
  useEffect(() => {
    if (!activePhotoId || !activeOrderId || status !== "PENDING") return;
    const poll = setInterval(() => {
      void checkPaymentStatus(activeOrderId, activePhotoId, false);
    }, 3000);
    return () => clearInterval(poll);
  }, [activePhotoId, activeOrderId, status, checkPaymentStatus]);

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
  const displayAmount = order?.amount ?? (photo?.selectedCount ? (photo.isAllBundle || photo.selectedCount >= 4 ? 25000 : photo.selectedCount * 8000) : initialPrice ?? getPublicPhotoPrice());

  const statusMeta =
    status === "PAID"
      ? {
          label: "Pembayaran Lunas",
          className: "bg-emerald-100 text-emerald-800 border-emerald-200",
        }
      : status === "EXPIRED"
        ? {
            label: "QR Kedaluwarsa",
            className: "bg-rose-100 text-rose-700 border-rose-200",
          }
        : status === "FAILED"
          ? {
              label: "Gagal / Dibatalkan",
              className: "bg-rose-100 text-rose-700 border-rose-200",
            }
          : {
              label: "Menunggu Pembayaran",
              className: "bg-amber-100 text-amber-800 border-amber-200",
            };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/75 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[390px] sm:max-w-[420px] max-h-[95vh] overflow-y-auto bg-white rounded-3xl border border-slate-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Studio Adverta Media */}
        <div className="sticky top-0 z-20 px-4 sm:px-5 py-3.5 bg-slate-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white text-slate-950 p-1.5 flex items-center justify-center shrink-0">
              <AdvertaLogoMark className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold leading-tight truncate">
                Bayar QRIS • Foto HD
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                #{photo.queueCode}
                {photo.participantName ? ` • ${photo.participantName}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pembayaran QRIS"
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Kotak Total Pembayaran + Status + Timer */}
          <div className="rounded-2xl bg-emerald-50/90 border border-emerald-200/80 px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                  Total Bayar
                </p>
                <p className="text-xl sm:text-2xl font-extrabold text-emerald-950 tabular-nums leading-tight">
                  {loading && !order ? (
                    <span className="inline-block h-7 w-28 rounded-lg bg-slate-200 animate-pulse align-middle" />
                  ) : (
                    formatRupiah(displayAmount)
                  )}
                </p>
                <p className="text-[11px] font-bold text-emerald-800 mt-0.5">
                  {photo.isAllBundle
                    ? `Paket Semua (${photo.selectedCount ?? 5} Foto HD)`
                    : `${photo.selectedCount ?? 1} Foto HD dipilih`}
                </p>
              </div>
              <div className="text-right">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${statusMeta.className}`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  {statusMeta.label}
                </span>
                {status === "PENDING" && (
                  <p className="mt-1 text-[11px] font-mono font-bold text-amber-700 flex items-center justify-end gap-1 tabular-nums">
                    <Clock className="w-3 h-3" />
                    {mins}:{secs}
                  </p>
                )}
              </div>
            </div>

            {order && order.orderId !== "GRATIS" && order.orderId !== "LUNAS" && (
              <div className="pt-1.5 border-t border-emerald-200/70 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-emerald-800/80 font-semibold">Order ID</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(order.orderId);
                      setCopiedOrderId(true);
                      setTimeout(() => setCopiedOrderId(false), 2000);
                    } catch {
                      // Ignore clipboard error
                    }
                  }}
                  className="inline-flex items-center gap-1 font-mono font-bold text-emerald-950 hover:text-emerald-700 cursor-pointer truncate"
                  title="Salin Order ID"
                >
                  <span className="truncate">{order.orderId}</span>
                  {copiedOrderId ? (
                    <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-3 h-3 text-emerald-700/70 shrink-0" />
                  )}
                </button>
              </div>
            )}
          </div>

          {/* State: Loading */}
          {loading && (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-700" />
              <p className="text-xs font-semibold">Menyiapkan gambar QRIS...</p>
            </div>
          )}

          {/* State: PENDING -> Tampilkan Gambar QRIS Murni dari Core API */}
          {!loading && status === "PENDING" && order && (
            <div className="space-y-3 text-center">
              <div className="inline-flex flex-col items-center bg-slate-50 border border-slate-200 rounded-2xl p-4 w-full">
                <span className="text-[11px] font-extrabold tracking-widest text-slate-700 mb-2.5">
                  QRIS • SCAN UNTUK BAYAR
                </span>

                <div className="bg-white p-3 rounded-2xl border-2 border-slate-200 shadow-xs flex items-center justify-center">
                  {order.qrUrl && !qrImgError ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={order.qrUrl}
                      alt={`Kode QRIS ${order.orderId}`}
                      onError={() => setQrImgError(true)}
                      className="w-56 h-56 sm:w-60 sm:h-60 object-contain select-none"
                    />
                  ) : order.qrString ? (
                    <QRCodeSVG
                      value={order.qrString}
                      size={224}
                      level="M"
                      bgColor="#FFFFFF"
                      fgColor="#0F172A"
                      includeMargin={false}
                    />
                  ) : (
                    <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400">
                      Kode QRIS tidak tersedia
                    </div>
                  )}
                </div>

                <p className="mt-3 text-[11px] text-slate-500 leading-snug px-2">
                  Scan menggunakan{" "}
                  <span className="font-semibold text-slate-700">
                    GoPay, DANA, OVO, ShopeePay, atau Mobile Banking (QRIS)
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-amber-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Menunggu konfirmasi pembayaran otomatis...</span>
              </div>

              <button
                type="button"
                disabled={checking}
                onClick={() =>
                  void checkPaymentStatus(order.orderId, photo.id, true)
                }
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`}
                />
                {checking ? "Memeriksa Status..." : "Sudah Bayar? Cek Status"}
              </button>
            </div>
          )}

          {/* State: PAID -> Struk Digital Resmi Adverta Media + Unduh HD */}
          {!loading && status === "PAID" && downloadUrl && (
            <div className="space-y-4">
              {/* Kartu Struk Digital Siap Screenshot */}
              <div className="rounded-2xl border border-emerald-200 bg-gradient-to-b from-emerald-50/80 to-white p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-dashed border-emerald-200">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-slate-950 text-white p-1 flex items-center justify-center shrink-0">
                      <AdvertaLogoMark className="w-full h-full" />
                    </div>
                    <div className="text-left">
                      <p className="text-[11px] font-extrabold text-slate-900 leading-none">
                        STRUK DIGITAL LUNAS
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Adverta Media × Al Fatih
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">
                    <CheckCircle2 className="w-3 h-3" />
                    LUNAS
                  </span>
                </div>

                <dl className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Nomor Order</dt>
                    <dd className="font-mono font-bold text-slate-900 truncate max-w-[200px]">
                      {order?.orderId || "LUNAS"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Item Foto</dt>
                    <dd className="font-bold text-slate-900 truncate max-w-[200px]">
                      #{photo.queueCode}
                      {photo.participantName ? ` • ${photo.participantName}` : ""}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Metode</dt>
                    <dd className="font-semibold text-slate-800">
                      {displayAmount <= 0 ? "Gratis Hari-H" : "QRIS Midtrans"}
                    </dd>
                  </div>
                  {paidAtIso && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500">Waktu Bayar</dt>
                      <dd className="font-mono text-[11px] font-semibold text-slate-800">
                        {new Intl.DateTimeFormat("id-ID", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                          timeZone: "Asia/Jakarta",
                        }).format(new Date(paidAtIso))}{" "}
                        WIB
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-2 mt-1 border-t border-dashed border-slate-200">
                    <dt className="font-extrabold text-slate-800">Total Dibayar</dt>
                    <dd className="text-sm font-extrabold text-emerald-800 tabular-nums">
                      {displayAmount <= 0 ? "Rp 0 (Gratis)" : formatRupiah(displayAmount)}
                    </dd>
                  </div>
                </dl>

                <p className="text-[10px] text-center text-emerald-700 font-semibold pt-1">
                  {autoDownloadNotice
                    ? "Otomatis mengunduh 2 file: Foto HD (.JPG) & Struk Digital (.PNG)."
                    : "Struk digital ini adalah bukti pembayaran resmi Adverta Media."}
                </p>
              </div>

              <div className="space-y-2.5 text-center">
                <a
                  href={downloadUrl}
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-[#047857] hover:bg-[#065F46] text-white text-sm font-extrabold shadow-sm transition"
                >
                  <Download className="w-4 h-4" />
                  Unduh Foto HD Asli (.JPG)
                </a>

                <button
                  type="button"
                  disabled={savingReceiptImg}
                  onClick={async () => {
                    setSavingReceiptImg(true);
                    try {
                      await downloadDigitalReceiptPng({
                        orderId: order?.orderId || "LUNAS",
                        queueCode: photo.queueCode,
                        participantName: photo.participantName,
                        amount: displayAmount,
                        paidAtIso: paidAtIso || new Date().toISOString(),
                      });
                    } finally {
                      setSavingReceiptImg(false);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-extrabold transition cursor-pointer disabled:opacity-50"
                >
                  <Receipt className="w-4 h-4" />
                  {savingReceiptImg
                    ? "Menyiapkan Struk PNG..."
                    : "Unduh Struk Digital Resmi (.PNG)"}
                </button>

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
                      Salin Link Unduh Pribadi (Unduh Ulang Kapan Saja)
                    </>
                  )}
                </button>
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
                onClick={() => void createQris(photo, true)}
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
