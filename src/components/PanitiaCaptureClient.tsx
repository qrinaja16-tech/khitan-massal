"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  LogOut,
  Menu,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SwitchCamera,
  Upload,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type { PhotoDto, TwibbonSessionDto } from "@/types/photobooth";
import type { PanitiaJobType } from "@/lib/auth";
import { formatBytes, formatWibDateTimeShort } from "@/lib/format";
import { AdvertaLogoMark } from "@/components/AdvertaLogoMark";
import { PanitiaPwaInstallButton } from "@/components/PanitiaPwaInstallButton";

interface PanitiaCaptureClientProps {
  operatorName: string;
  operatorRole: string;
  operatorJob: PanitiaJobType;
  initialActiveSession: TwibbonSessionDto | null;
  initialRecentPhotos: PhotoDto[];
  initialNextQueueCode: string;
}

const JOB_LABELS: Record<PanitiaJobType, string> = {
  CAPTURE: "Tugas Foto Outdoor",
  PICKUP: "Tugas Pengambilan Foto",
  ALL: "Semua Tugas (Foto & Ambil)",
  NONE: "Tanpa Tugas (Nonaktif)",
};

export function PanitiaCaptureClient({
  operatorName,
  operatorRole,
  operatorJob,
  initialActiveSession,
  initialRecentPhotos,
  initialNextQueueCode,
}: PanitiaCaptureClientProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentJob, setCurrentJob] = useState<PanitiaJobType>(operatorJob);

  const canCapture =
    operatorRole === "ADMIN" ||
    currentJob === "CAPTURE" ||
    currentJob === "ALL";
  const canPickup =
    operatorRole === "ADMIN" ||
    currentJob === "PICKUP" ||
    currentJob === "ALL";

  const [activeTab, setActiveTab] = useState<"capture" | "pickup">(
    canCapture ? "capture" : "pickup"
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [activeSession, setActiveSession] =
    useState<TwibbonSessionDto | null>(initialActiveSession);
  const [recentPhotos, setRecentPhotos] =
    useState<PhotoDto[]>(initialRecentPhotos);
  const [nextQueueCode, setNextQueueCode] = useState(initialNextQueueCode);
  const [deviceLabel, setDeviceLabel] = useState("Outdoor • Tripod & Payung");
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  // Otomatis aktifkan flip horizontal (kiri ↔ kanan) untuk kamera depan HP & webcam laptop
  // (pada laptop yang hanya punya 1 webcam, getUserMedia fallback ke webcam depan meski mode="environment")
  const [flipHorizontal, setFlipHorizontal] = useState(true);
  const shouldFlipHorizontal = flipHorizontal;
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(
    null
  );
  const [participantName, setParticipantName] = useState("");
  const [parentWhatsapp, setParentWhatsapp] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<
    Array<{
      id: string;
      blob: Blob;
      fileName: string;
      participantName: string;
      parentWhatsapp: string;
      deviceLabel: string;
      sessionId: string | null;
      queuedAt: string;
    }>
  >([]);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const flushingRef = useRef(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: "idle" | "success" | "error";
    message?: string;
  }>({ type: "idle" });

  const startCamera = useCallback(async (mode: "environment" | "user") => {
    setCameraError(null);
    setCameraReady(false);

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        "Kamera browser tidak tersedia. Gunakan tombol Pilih File JPG di bawah."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          aspectRatio: { ideal: 0.75 },
          width: { ideal: 1080 },
          height: { ideal: 1440 },
        },
        audio: false,
      });
      streamRef.current = stream;
      const trackSettings = stream.getVideoTracks()[0]?.getSettings?.();
      const actualFacing = trackSettings?.facingMode;
      // Balik kiri ↔ kanan secara otomatis bila kamera depan ("user") atau webcam laptop (undefined)
      setFlipHorizontal(actualFacing !== "environment");
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);
    } catch {
      setCameraError(
        "Izin kamera ditolak atau perangkat tidak memiliki kamera. Anda tetap bisa unggah file JPG."
      );
    }
  }, []);

  useEffect(() => {
    if (activeTab !== "capture" || !canCapture) return;
    const initTimer = setTimeout(() => {
      void startCamera(facingMode);
    }, 0);
    return () => {
      clearTimeout(initTimer);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [facingMode, startCamera, activeTab, canCapture]);

  const refreshQueue = useCallback(async () => {
    try {
      const [photosRes, meRes] = await Promise.all([
        fetch("/api/photos?scope=all", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      if (photosRes.ok) {
        const data = await photosRes.json();
        if (data.activeSession !== undefined)
          setActiveSession(data.activeSession);
        if (Array.isArray(data.photos)) {
          setRecentPhotos(data.photos.slice(0, 50));
        }
        if (data.nextQueueCode) setNextQueueCode(data.nextQueueCode);
      }
      if (meRes.ok) {
        const meData = await meRes.json();
        const nextJob = meData.user?.panitiaJob as PanitiaJobType | undefined;
        if (
          nextJob === "CAPTURE" ||
          nextJob === "PICKUP" ||
          nextJob === "ALL" ||
          nextJob === "NONE"
        ) {
          setCurrentJob((prev) => {
            if (prev !== nextJob) {
              if (nextJob === "CAPTURE") setActiveTab("capture");
              else if (nextJob === "PICKUP") setActiveTab("pickup");
            }
            return nextJob;
          });
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden) {
        void refreshQueue();
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [refreshQueue]);

  useEffect(() => {
    return () => {
      if (capturedPreviewUrl) {
        URL.revokeObjectURL(capturedPreviewUrl);
      }
    };
  }, [capturedPreviewUrl]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;

    const targetW = 1080;
    const targetH = 1440;
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const vw = video.videoWidth || 1080;
    const vh = video.videoHeight || 1440;
    const scale = Math.max(targetW / vw, targetH / vh);
    const drawW = vw * scale;
    const drawH = vh * scale;
    const offsetX = (targetW - drawW) / 2;
    const offsetY = (targetH - drawH) / 2;

    ctx.save();
    if (shouldFlipHorizontal) {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, offsetX, offsetY, drawW, drawH);
    ctx.restore();

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
        setCapturedBlob(blob);
        setCapturedPreviewUrl(URL.createObjectURL(blob));
        setUploadStatus({ type: "idle" });
      },
      "image/jpeg",
      0.92
    );
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "image/jpeg" && file.type !== "image/jpg") {
      setUploadStatus({
        type: "error",
        message: "Hanya file berformat .JPG (image/jpeg) yang diperbolehkan.",
      });
      return;
    }

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const targetW = 1080;
      const targetH = 1440;
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const scale = Math.max(
        targetW / img.naturalWidth,
        targetH / img.naturalHeight
      );
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      ctx.drawImage(
        img,
        (targetW - drawW) / 2,
        (targetH - drawH) / 2,
        drawW,
        drawH
      );
      URL.revokeObjectURL(objectUrl);

      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
          setCapturedBlob(blob);
          setCapturedPreviewUrl(URL.createObjectURL(blob));
          setUploadStatus({ type: "idle" });
        },
        "image/jpeg",
        0.92
      );
    };
    img.src = objectUrl;
    e.target.value = "";
  };

  const handleRetake = () => {
    if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
    setCapturedBlob(null);
    setCapturedPreviewUrl(null);
    setParticipantName("");
    setParentWhatsapp("");
    setUploadStatus({ type: "idle" });
  };

  const handleUpload = async () => {
    if (!capturedBlob) return;
    setUploading(true);
    setUploadStatus({ type: "idle" });

    const safeFilePart = participantName.trim()
      ? `-${participantName
          .trim()
          .replace(/[^a-zA-Z0-9\s-]/g, "")
          .replace(/\s+/g, "-")}`
      : "";
    const fileName = `${nextQueueCode}${safeFilePart}.jpg`;
    const itemSnapshot = {
      id: `off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      blob: capturedBlob,
      fileName,
      participantName: participantName.trim(),
      parentWhatsapp: parentWhatsapp.trim(),
      deviceLabel,
      sessionId: activeSession?.id || null,
      queuedAt: new Date().toISOString(),
    };

    const enqueueOffline = (reasonMsg: string) => {
      setOfflineQueue((prev) => [...prev, itemSnapshot]);
      handleRetake();
      setUploadStatus({
        type: "success",
        message: reasonMsg,
      });
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      enqueueOffline(
        `Mode Offline: ${fileName} masuk antrean otomatis & akan dikirim saat sinyal kembali!`
      );
      setUploading(false);
      return;
    }

    try {
      const formData = new FormData();
      formData.append(
        "file",
        new File([capturedBlob], fileName, { type: "image/jpeg" })
      );
      if (itemSnapshot.sessionId) {
        formData.append("sessionId", itemSnapshot.sessionId);
      }
      formData.append("deviceLabel", itemSnapshot.deviceLabel);
      if (itemSnapshot.participantName) {
        formData.append("participantName", itemSnapshot.participantName);
      }
      if (itemSnapshot.parentWhatsapp) {
        formData.append("parentWhatsapp", itemSnapshot.parentWhatsapp);
      }

      const res = await fetch("/api/photos/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        if (res.status >= 500) {
          enqueueOffline(
            `Server sibuk (${res.status}): ${fileName} disimpan ke antrean kirim otomatis.`
          );
          setUploading(false);
          return;
        }
        setUploadStatus({
          type: "error",
          message: data.error || "Gagal mengunggah foto ke Cloudinary.",
        });
        setUploading(false);
        return;
      }

      setUploadStatus({
        type: "success",
        message: `#${data.photo.queueCode}.JPG berhasil dikirim ke antrean indoor!`,
      });
      handleRetake();
      await refreshQueue();
    } catch {
      enqueueOffline(
        `Sinyal terputus: ${fileName} disimpan ke antrean offline & akan dikirim otomatis!`
      );
    } finally {
      setUploading(false);
    }
  };

  const flushOfflineQueue = useCallback(async () => {
    if (flushingRef.current || offlineQueue.length === 0) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    flushingRef.current = true;
    setFlushingQueue(true);
    let sentCount = 0;

    try {
      for (const item of offlineQueue) {
        try {
          const formData = new FormData();
          formData.append(
            "file",
            new File([item.blob], item.fileName, { type: "image/jpeg" })
          );
          if (item.sessionId) formData.append("sessionId", item.sessionId);
          formData.append("deviceLabel", item.deviceLabel);
          if (item.participantName) {
            formData.append("participantName", item.participantName);
          }
          if (item.parentWhatsapp) {
            formData.append("parentWhatsapp", item.parentWhatsapp);
          }

          const res = await fetch("/api/photos/upload", {
            method: "POST",
            body: formData,
          });
          if (res.ok) {
            sentCount += 1;
            setOfflineQueue((prev) => prev.filter((q) => q.id !== item.id));
          } else if (res.status < 500) {
            setOfflineQueue((prev) => prev.filter((q) => q.id !== item.id));
          } else {
            break;
          }
        } catch {
          break;
        }
      }

      if (sentCount > 0) {
        setUploadStatus({
          type: "success",
          message: `Auto-Sync: ${sentCount} foto dari antrean offline berhasil terkirim!`,
        });
        await refreshQueue();
      }
    } finally {
      flushingRef.current = false;
      setFlushingQueue(false);
    }
  }, [offlineQueue, refreshQueue]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const initTimer = setTimeout(() => setIsOnline(navigator.onLine), 0);
    const onOnline = () => {
      setIsOnline(true);
      void flushOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearTimeout(initTimer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flushOfflineQueue]);

  useEffect(() => {
    if (!isOnline || offlineQueue.length === 0) return;
    const t = setInterval(() => {
      void flushOfflineQueue();
    }, 10_000);
    return () => clearInterval(t);
  }, [isOnline, offlineQueue.length, flushOfflineQueue]);

  const handleTogglePickedUp = async (photo: PhotoDto) => {
    if (!canPickup) return;
    const nextPickedUp = !photo.isPickedUp;
    setRecentPhotos((prev) =>
      prev.map((p) =>
        p.id === photo.id
          ? {
              ...p,
              isPickedUp: nextPickedUp,
              pickedUpAt: nextPickedUp ? new Date().toISOString() : null,
            }
          : p
      )
    );
    try {
      const res = await fetch(`/api/photos/${photo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPickedUp: nextPickedUp }),
      });
      if (!res.ok) {
        await refreshQueue();
      }
    } catch {
      await refreshQueue();
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Buka menu sidebar"
            className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white p-1.5 flex items-center justify-center shadow-xs shrink-0">
              <AdvertaLogoMark className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900 truncate">
                Adverta Media Panitia
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {JOB_LABELS[currentJob]}
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-extrabold border ${
              isOnline
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-amber-50 border-amber-200 text-amber-800"
            }`}
          >
            {isOnline ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
            {isOnline ? "Online" : "Offline"}
          </span>
          <PanitiaPwaInstallButton compact />
        </div>
      </header>

      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs"
        />
      )}

      {/* Sidebar (Slide-in from Left on mobile, sticky Left on desktop) */}
      <aside
        className={`${
          mobileMenuOpen
            ? "fixed inset-y-0 left-0 z-50 flex w-72 shadow-2xl overflow-y-auto"
            : "hidden"
        } lg:flex lg:static lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:w-64 lg:shadow-none flex-col justify-between shrink-0 bg-white border-r border-slate-200 p-4`}
      >
        <div className="space-y-6">
          <div className="hidden lg:flex items-center gap-3 px-2 pt-1">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white p-2 flex items-center justify-center shadow-xs">
              <AdvertaLogoMark className="w-full h-full" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold text-slate-900">
                Adverta Media Panitia
              </h1>
              <p className="text-xs text-slate-500">26 Des 2026</p>
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {operatorRole === "ADMIN"
                ? "Akses Penuh (Admin)"
                : JOB_LABELS[currentJob]}
            </span>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
              isOnline
                ? "bg-slate-50 border-slate-200 text-slate-700"
                : "bg-amber-50 border-amber-200 text-amber-800"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-600" />
              )}
              {isOnline ? "Jaringan Online" : "Offline (Auto-Antre)"}
            </span>
            {offlineQueue.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-extrabold">
                {offlineQueue.length}
              </span>
            )}
          </div>

          <PanitiaPwaInstallButton />

          <nav className="space-y-1">
            {canCapture && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("capture");
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeTab === "capture"
                    ? "bg-blue-50 text-blue-900 border border-blue-100"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Camera className="w-4 h-4" />
                Ambil Foto Outdoor
              </button>
            )}

            {canPickup && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("pickup");
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeTab === "pickup"
                    ? "bg-blue-50 text-blue-900 border border-blue-100"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <PackageCheck className="w-4 h-4" />
                Pengambilan Foto Cetak
              </button>
            )}
          </nav>

          <div className="pt-4 border-t border-slate-100 space-y-1">
            {operatorRole === "ADMIN" && (
              <Link
                href="/admin"
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
              >
                <ShieldCheck className="w-4 h-4" />
                Buka Dashboard Admin
              </Link>
            )}
            <Link
              href="/"
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-blue-900 bg-blue-50/60 hover:bg-blue-100/70 transition"
            >
              <ExternalLink className="w-4 h-4" />
              Lihat Landing Page
            </Link>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/70 rounded-2xl p-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">
              {operatorName}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {operatorRole === "ADMIN" ? "Admin" : JOB_LABELS[operatorJob]}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar"
            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-white transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-4xl w-full mx-auto space-y-5">
        {offlineQueue.length > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <CloudUpload className="w-5 h-5 text-amber-700 shrink-0" />
              <div className="text-xs">
                <p className="font-extrabold text-amber-950">
                  Antrean Upload Offline ({offlineQueue.length} foto menunggu)
                </p>
                <p className="text-amber-800">
                  {isOnline
                    ? "Sinyal kembali online — foto siap dikirim ulang otomatis."
                    : "Sinyal sedang terputus. Foto aman tersimpan dan otomatis terkirim saat online."}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!isOnline || flushingQueue}
              onClick={() => void flushOfflineQueue()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${flushingQueue ? "animate-spin" : ""}`}
              />
              {flushingQueue ? "Mengirim..." : "Kirim Ulang Sekarang"}
            </button>
          </div>
        )}
        {!canCapture && !canPickup && (
          <div className="bg-white border border-amber-200 rounded-2xl p-8 text-center space-y-2 shadow-2xs max-w-lg mx-auto mt-8">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h2 className="text-base font-extrabold text-slate-900">
              Akun Anda Belum Memiliki Tugas (Nonaktif)
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Saat ini Admin mengatur akun Anda ke status{" "}
              <span className="font-bold">Tanpa Tugas</span>. Hubungi Admin
              indoor jika Anda ditugaskan untuk Foto Outdoor atau Pengambilan
              Foto.
            </p>
          </div>
        )}
        {activeTab === "capture" && canCapture && (
          <div className="max-w-xl mx-auto space-y-4">
            {/* Session & Device Cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs">
                <p className="text-[11px] font-semibold text-slate-400">
                  Sesi Twibbon Aktif
                </p>
                <p className="text-xs sm:text-sm font-bold text-blue-900 mt-0.5 truncate">
                  {activeSession ? activeSession.name : "Belum ada sesi"}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs">
                <p className="text-[11px] font-semibold text-slate-400">
                  Area &amp; Perangkat
                </p>
                <input
                  type="text"
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  className="w-full text-xs sm:text-sm font-bold text-slate-800 mt-0.5 bg-transparent focus:outline-none border-b border-transparent focus:border-blue-900"
                />
              </div>
            </div>

            {/* Status Toast */}
            {uploadStatus.type !== "idle" && uploadStatus.message && (
              <div
                className={`px-4 py-3 rounded-2xl text-xs font-semibold flex items-center gap-2 border ${
                  uploadStatus.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-red-50 border-red-200 text-red-800"
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{uploadStatus.message}</span>
              </div>
            )}

            {/* Capture Card */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-slate-900">
                    Antrean #{nextQueueCode}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-bold">
                    {capturedPreviewUrl ? "Pratinjau JPG" : "Siap Jepret"}
                  </span>
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-400">
                  POTRET 3:4 • .JPG
                </span>
              </div>

              <div className="relative aspect-[3/4] w-full bg-slate-950 rounded-2xl overflow-hidden border border-slate-800">
                {capturedPreviewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={capturedPreviewUrl}
                    alt="Preview foto JPG"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      style={{
                        transform: shouldFlipHorizontal ? "scaleX(-1)" : "none",
                      }}
                      className="w-full h-full object-cover"
                    />
                    {!cameraReady && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white/80 bg-slate-900/90">
                        <Camera className="w-10 h-10 mb-3 text-slate-400" />
                        <p className="text-xs font-medium max-w-xs">
                          {cameraError || "Mengaktifkan kamera perangkat..."}
                        </p>
                      </div>
                    )}
                  </>
                )}

                {!capturedPreviewUrl && (
                  <div className="absolute top-3 right-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFlipHorizontal((v) => !v)}
                      title="Balik kiri-kanan kamera (Flip Horizontal)"
                      className="px-2.5 h-9 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center backdrop-blur-xs transition cursor-pointer"
                    >
                      {flipHorizontal ? "Flip ↔ Aktif" : "Flip ↔ Mati"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((prev) =>
                          prev === "environment" ? "user" : "environment"
                        )
                      }
                      title="Ganti Kamera Depan/Belakang"
                      className="w-9 h-9 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center backdrop-blur-xs transition cursor-pointer"
                    >
                      <SwitchCamera className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-3.5 py-2.5 flex items-center justify-between text-[11px] font-semibold text-white/90">
                  <span>Kamera / HP • 26 Des 2026</span>
                  <span className="font-mono">
                    {capturedBlob
                      ? `1080×1440 JPG (${formatBytes(capturedBlob.size)})`
                      : "1080×1440 JPG"}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {!capturedPreviewUrl ? (
                  <div className="grid grid-cols-1 gap-2.5">
                    <button
                      type="button"
                      onClick={handleCaptureFrame}
                      disabled={!cameraReady}
                      className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-sm font-extrabold tracking-wide shadow-sm transition disabled:opacity-40 cursor-pointer"
                    >
                      <Camera className="w-5 h-5" />
                      CEKREK (.JPG)
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/jpg"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Atau Pilih File .JPG dari Galeri / Kamera DSLR
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="participant-name-input"
                        className="block text-xs font-bold text-slate-700 mb-1"
                      >
                        Nama Anak / Panggilan Peserta
                      </label>
                      <input
                        id="participant-name-input"
                        type="text"
                        value={participantName}
                        onChange={(e) => setParticipantName(e.target.value)}
                        placeholder="Contoh: Ahmad Fauzan / Adik Rizky"
                        maxLength={80}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="parent-wa-input"
                        className="block text-xs font-bold text-slate-700 mb-1"
                      >
                        No. WA Orang Tua (Opsional — untuk kirim link foto)
                      </label>
                      <input
                        id="parent-wa-input"
                        type="tel"
                        value={parentWhatsapp}
                        onChange={(e) => setParentWhatsapp(e.target.value)}
                        placeholder="Contoh: 081234567890"
                        maxLength={25}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={handleRetake}
                        disabled={uploading}
                        className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Ulangi Foto
                      </button>

                      <button
                        type="button"
                        onClick={handleUpload}
                        disabled={uploading}
                        className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold shadow-sm transition disabled:opacity-60 cursor-pointer"
                      >
                        {uploading ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            Mengunggah...
                          </>
                        ) : (
                          <>
                            <CloudUpload className="w-4 h-4" />
                            Kirim ke Web (.JPG)
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* Pickup Tab (ONLY shows SELESAI_CETAK photos) OR Sent History for CAPTURE */}
        {(activeTab === "pickup" || operatorJob === "CAPTURE") && (() => {
          const isPickupView = activeTab === "pickup" && canPickup;
          const visibleList = isPickupView
            ? recentPhotos.filter((item) => item.status === "SELESAI_CETAK")
            : recentPhotos;
          const filteredList = visibleList.filter((item) => {
            const q = historySearch.trim().toLowerCase();
            if (!q) return true;
            return (
              item.queueCode.toLowerCase().includes(q) ||
              (item.participantName?.toLowerCase().includes(q) ?? false)
            );
          });

          return (
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3.5 max-w-2xl mx-auto">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {isPickupView
                      ? "ACC Pengambilan Foto Sudah Dicetak"
                      : "Riwayat Foto Terkirim"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isPickupView
                      ? "Hanya menampilkan foto yang sudah selesai dicetak. Klik ACC Sudah Diterima saat diserahkan ke keluarga."
                      : "Daftar foto .JPG yang berhasil dikirim ke antrean indoor."}
                  </p>
                </div>
                <span className="text-xs font-semibold text-slate-400 shrink-0">
                  {filteredList.length} foto
                </span>
              </div>

              <input
                type="search"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari nama anak atau #A-001..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
              />

              {filteredList.length === 0 ? (
                <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
                  <p className="text-xs font-bold text-slate-700">
                    {isPickupView
                      ? "Belum ada foto yang selesai dicetak"
                      : "Belum ada foto yang masuk hari ini"}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isPickupView
                      ? "Data akan muncul otomatis di sini segera setelah Admin selesai mencetak foto."
                      : "Foto yang Anda jepret akan muncul di sini."}
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                  {filteredList.map((item) => {
                    const isPrinted = item.status === "SELESAI_CETAK";
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.twibbonUrl || item.rawUrl}
                            alt={`#${item.queueCode}`}
                            className="w-11 h-14 rounded-lg object-cover bg-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-extrabold text-slate-900 truncate">
                                #{item.queueCode}.JPG
                                {item.participantName
                                  ? ` • ${item.participantName}`
                                  : ""}
                              </p>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {formatWibDateTimeShort(item.capturedAt)} WIB
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  isPrinted
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                    : "bg-amber-50 border-amber-200 text-amber-800"
                                }`}
                              >
                                {isPrinted ? "Sudah Dicetak" : "Belum Dicetak"}
                              </span>
                              {isPrinted && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    item.isPickedUp
                                      ? "bg-blue-50 border-blue-200 text-blue-800"
                                      : "bg-white border-slate-200 text-slate-600"
                                  }`}
                                >
                                  {item.isPickedUp
                                    ? "Sudah Diterima ✓"
                                    : "Belum Diambil"}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {isPickupView && (
                          <button
                            type="button"
                            onClick={() => handleTogglePickedUp(item)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                              item.isPickedUp
                                ? "bg-slate-200 hover:bg-slate-300 text-slate-700"
                                : "bg-emerald-700 hover:bg-emerald-600 text-white"
                            }`}
                          >
                            {item.isPickedUp
                              ? "Batalkan Diterima"
                              : "ACC Sudah Diterima"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()}
      </main>
    </div>
  );
}
