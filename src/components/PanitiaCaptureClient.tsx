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
  const [shutterFlash, setShutterFlash] = useState(false);
  const [previewModalItem, setPreviewModalItem] = useState<{
    id: string;
    previewUrl: string;
    index: number;
  } | null>(null);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [capturedItems, setCapturedItems] = useState<
    Array<{ id: string; blob: Blob; previewUrl: string }>
  >([]);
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
      const videoConstraints: MediaTrackConstraints = selectedDeviceId
        ? {
            deviceId: { exact: selectedDeviceId },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          }
        : {
            facingMode: mode,
            aspectRatio: { ideal: 0.75 },
            width: { ideal: 1080 },
            height: { ideal: 1440 },
          };
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const trackSettings = track?.getSettings?.();
      const actualFacing = trackSettings?.facingMode;
      const labelLower = (track?.label || "").toLowerCase();
      const isExternalCam =
        labelLower.includes("eos") ||
        labelLower.includes("canon") ||
        labelLower.includes("usb") ||
        actualFacing === "environment";
      setFlipHorizontal(!isExternalCam);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);
      const allDevices = await navigator.mediaDevices
        .enumerateDevices()
        .catch(() => []);
      setVideoDevices(allDevices.filter((d) => d.kind === "videoinput"));
    } catch {
      setCameraError(
        "Izin kamera ditolak atau perangkat tidak memiliki kamera. Anda tetap bisa unggah file JPG."
      );
    }
  }, [selectedDeviceId]);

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
        setShutterFlash(true);
        setTimeout(() => setShutterFlash(false), 180);
        const url = URL.createObjectURL(blob);
        setCapturedItems((prev) => {
          if (prev.length >= 5) {
            URL.revokeObjectURL(url);
            setUploadStatus({
              type: "error",
              message: "Maksimal 5 foto per peserta. Hapus salah satu jika ingin tambah lagi.",
            });
            return prev;
          }
          return [
            ...prev,
            {
              id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              blob,
              previewUrl: url,
            },
          ];
        });
        setCapturedBlob(blob);
        setUploadStatus({ type: "idle" });
      },
      "image/jpeg",
      0.92
    );
  };

  const handleRemoveCapturedItem = (id: string) => {
    setCapturedItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((item) => item.id !== id);
      setCapturedBlob(next[next.length - 1]?.blob ?? null);
      return next;
    });
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = Array.from(e.target.files ?? []);
    if (rawFiles.length === 0) return;

    const remainingSlots = Math.max(0, 5 - capturedItems.length);
    if (remainingSlots <= 0) {
      setUploadStatus({
        type: "error",
        message: "Maksimal 5 foto per peserta. Hapus salah satu dulu jika ingin ganti.",
      });
      e.target.value = "";
      return;
    }

    const files = rawFiles.slice(0, remainingSlots);
    if (rawFiles.length > remainingSlots) {
      setUploadStatus({
        type: "error",
        message: `Hanya ${remainingSlots} foto pertama yang diambil (maksimal 5 foto per peserta).`,
      });
    } else {
      setUploadStatus({ type: "idle" });
    }

    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        const targetW = 1080;
        const targetH = 1440;
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          return;
        }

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
            const url = URL.createObjectURL(blob);
            setCapturedItems((prev) => {
              if (prev.length >= 5) {
                URL.revokeObjectURL(url);
                return prev;
              }
              return [
                ...prev,
                {
                  id: `gal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  blob,
                  previewUrl: url,
                },
              ];
            });
            setCapturedBlob(blob);
          },
          "image/jpeg",
          0.92
        );
      };
      img.src = objectUrl;
    }
    e.target.value = "";
  };

  const handleRetake = () => {
    if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
    for (const item of capturedItems) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setCapturedItems([]);
    setCapturedBlob(null);
    setCapturedPreviewUrl(null);
    setParticipantName("");
    setParentWhatsapp("");
    setUploadStatus({ type: "idle" });
  };

  const handleUpload = async () => {
    const itemsToUpload =
      capturedItems.length > 0
        ? capturedItems
        : capturedBlob
          ? [{ id: "single", blob: capturedBlob, previewUrl: "" }]
          : [];
    if (itemsToUpload.length === 0) return;
    setUploading(true);
    setUploadStatus({ type: "idle" });

    const safeFilePart = participantName.trim()
      ? `-${participantName
          .trim()
          .replace(/[^a-zA-Z0-9\s-]/g, "")
          .replace(/\s+/g, "-")}`
      : "";

    const resolvedParticipantName =
      participantName.trim() ||
      (itemsToUpload.length > 1 ? `Peserta #${nextQueueCode}` : "");

    const offlineSnapshots = itemsToUpload.map((it, idx) => ({
      id: `off-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      blob: it.blob,
      fileName: `${nextQueueCode}${safeFilePart}-${idx + 1}.jpg`,
      participantName: resolvedParticipantName,
      parentWhatsapp: parentWhatsapp.trim(),
      deviceLabel,
      sessionId: activeSession?.id || null,
      queuedAt: new Date().toISOString(),
    }));

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOfflineQueue((prev) => [...prev, ...offlineSnapshots]);
      handleRetake();
      setUploadStatus({
        type: "success",
        message: `Mode Offline: ${offlineSnapshots.length} foto masuk antrean otomatis & akan dikirim saat sinyal kembali!`,
      });
      setUploading(false);
      return;
    }

    let uploadedCount = 0;
    const failedOffline: typeof offlineSnapshots = [];
    let lastError = "";

    for (const snap of offlineSnapshots) {
      try {
        const formData = new FormData();
        formData.append(
          "file",
          new File([snap.blob], snap.fileName, { type: "image/jpeg" })
        );
        if (snap.sessionId) {
          formData.append("sessionId", snap.sessionId);
        }
        formData.append("deviceLabel", snap.deviceLabel);
        if (snap.participantName) {
          formData.append("participantName", snap.participantName);
        }
        if (snap.parentWhatsapp) {
          formData.append("parentWhatsapp", snap.parentWhatsapp);
        }

        const res = await fetch("/api/photos/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status >= 500) {
            failedOffline.push(snap);
          } else {
            lastError = data.error || "Gagal mengunggah salah satu foto.";
          }
        } else {
          uploadedCount += 1;
        }
      } catch {
        failedOffline.push(snap);
      }
    }

    if (failedOffline.length > 0) {
      setOfflineQueue((prev) => [...prev, ...failedOffline]);
    }

    if (uploadedCount > 0) {
      setUploadStatus({
        type: "success",
        message: `${uploadedCount} foto${
          participantName.trim() ? ` (${participantName.trim()})` : ""
        } berhasil dikirim ke galeri!${
          failedOffline.length > 0
            ? ` (${failedOffline.length} foto masuk antrean offline)`
            : ""
        }`,
      });
      handleRetake();
      await refreshQueue();
    } else if (failedOffline.length > 0) {
      handleRetake();
      setUploadStatus({
        type: "success",
        message: `Sinyal terputus: ${failedOffline.length} foto disimpan ke antrean offline!`,
      });
    } else {
      setUploadStatus({
        type: "error",
        message: lastError || "Gagal mengunggah foto.",
      });
    }
    setUploading(false);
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
      <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-4">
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
          <div className="max-w-5xl mx-auto space-y-4">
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

              {/* Layout 1 Layar Desktop (Kiri Kamera Live, Kanan Kontrol & Preview 1-5 Foto) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-6 relative aspect-[3/4] max-h-[70vh] w-full mx-auto bg-slate-950 rounded-2xl overflow-hidden border border-slate-800">
                {/* Animasi Kilat Jepretan Kamera (Shutter Flash) */}
                {shutterFlash && (
                  <div className="pointer-events-none absolute inset-0 z-40 bg-white/90 transition-opacity duration-150" />
                )}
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

              <div className="lg:col-span-6 space-y-3">
                {/* Pilih Sumber Kamera (Kamera Laptop / Canon EOS Webcam Utility) */}
                {videoDevices.length > 1 && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="camera-device-select"
                      className="text-[11px] font-bold text-slate-600 shrink-0"
                    >
                      Kamera:
                    </label>
                    <select
                      id="camera-device-select"
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:border-emerald-600"
                    >
                      <option value="">Otomatis (Kamera Default)</option>
                      {videoDevices.map((d, idx) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || `Kamera ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Tombol Cekrek (maks 5 foto) + Pilih 1-5 Foto dari Penyimpanan/DSLR */}
                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    onClick={handleCaptureFrame}
                    disabled={!cameraReady || capturedItems.length >= 5}
                    className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-sm font-extrabold tracking-wide shadow-sm transition disabled:opacity-40 cursor-pointer"
                  >
                    <Camera className="w-5 h-5" />
                    {capturedItems.length >= 5
                      ? "MAKSIMAL 5 FOTO TERCAPAI"
                      : `CEKREK (${capturedItems.length}/5 FOTO)`}
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={capturedItems.length >= 5}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition disabled:opacity-40 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    Ambil dari Penyimpanan / DSLR (Maks. 5 Foto)
                  </button>
                </div>

                {/* Strip 1-5 Foto yang Sudah Diambil */}
                {capturedItems.length > 0 && (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Foto Siap Kirim ({capturedItems.length}/5)</span>
                      <button
                        type="button"
                        onClick={handleRetake}
                        className="text-rose-600 hover:underline cursor-pointer"
                      >
                        Hapus Semua
                      </button>
                    </div>
                    <div className="flex gap-2.5 overflow-x-auto pb-1.5 snap-x">
                      {capturedItems.map((item, idx) => (
                        <div
                          key={item.id}
                          onClick={() =>
                            setPreviewModalItem({
                              id: item.id,
                              previewUrl: item.previewUrl,
                              index: idx + 1,
                            })
                          }
                          className="relative w-24 sm:w-28 shrink-0 snap-start aspect-[3/4] rounded-xl overflow-hidden border border-slate-200 hover:border-emerald-500 bg-slate-100 cursor-pointer transition"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.previewUrl}
                            alt={`Foto ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-slate-950/75 text-white text-[9px] font-bold">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveCapturedItem(item.id);
                            }}
                            aria-label={`Hapus foto ${idx + 1}`}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label
                        htmlFor="participant-name-input"
                        className="block text-xs font-bold text-slate-700 mb-1"
                      >
                        Nama Anak / Panggilan Peserta (untuk {capturedItems.length} foto)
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
                        Ulangi Semua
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
                            Mengirim {capturedItems.length} Foto...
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
              </div>
            </section>
          </div>
        )}

        {/* Modal Preview Besar saat thumbnail Foto Siap Kirim diklik */}
        {previewModalItem && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
            onClick={() => setPreviewModalItem(null)}
          >
            <div
              className="w-full max-w-sm bg-white rounded-3xl overflow-hidden shadow-2xl border border-slate-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-900">
                  Preview Foto #{previewModalItem.index}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewModalItem(null)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
              <div className="aspect-[3/4] bg-slate-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewModalItem.previewUrl}
                  alt={`Preview Foto ${previewModalItem.index}`}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleRemoveCapturedItem(previewModalItem.id);
                    setPreviewModalItem(null);
                  }}
                  className="flex-1 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-extrabold transition cursor-pointer"
                >
                  Hapus Foto Ini
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModalItem(null)}
                  className="flex-1 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition cursor-pointer"
                >
                  Oke, Bagus ✓
                </button>
              </div>
            </div>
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
