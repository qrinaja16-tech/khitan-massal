"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  Archive,
  Ban,
  Banknote,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileImage,
  FileSpreadsheet,
  History,
  KeyRound,
  Layers,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from "lucide-react";
import type {
  PhotoCounts,
  PhotoDto,
  PhotoStatusType,
  TwibbonSessionDto,
} from "@/types/photobooth";
import { formatBytes, formatRupiah, formatWibDateTimeShort } from "@/lib/format";
import {
  DEFAULT_FREE_UNTIL_ISO,
  formatWibDateTime,
  getEffectivePhotoPrice,
  isFreeWindowActive,
  isoToWibDatetimeLocal,
  wibDatetimeLocalToIso,
} from "@/lib/pricing";
import {
  canvasToJpgBlob,
  createQrCanvas,
  DEFAULT_A5_QR_SIZE_PERCENT,
  DEFAULT_TWIBBON_TRANSFORM,
  loadHtmlImage,
  MAX_A5_QR_SIZE_PERCENT,
  MIN_A5_QR_SIZE_PERCENT,
  OFFICIAL_PRINT_TWIBBON_URL,
  OFFICIAL_PUBLISH_TWIBBON_URL,
  renderTwibbonCanvas,
  type TwibbonTransform,
  type TwibbonVariant,
} from "@/lib/twibbon";
import { buildParticipantQrUrl } from "@/lib/participant-url";
import { createZipBlob, type ZipInputFile } from "@/lib/zip-store";
import { QrCodeCard } from "@/components/QrCodeCard";
import { PrintSheetModal } from "@/components/PrintSheetModal";
import { AdvertaLogoMark } from "@/components/AdvertaLogoMark";
import {
  ActivityLineChart,
  type HourlyStatPoint,
} from "@/components/ActivityLineChart";
import { AdminPaymentsPanel } from "@/components/AdminPaymentsPanel";
import { AdminIpMonitorPanel } from "@/components/AdminIpMonitorPanel";
import { AdminCustomPricePanel } from "@/components/AdminCustomPricePanel";

type AdminTab =
  | "queue"
  | "umum"
  | "history"
  | "payments"
  | "social"
  | "security"
  | "activity"
  | "users"
  | "sessions"
  | "pricing"
  | "gallery"
  | "qr";

interface InitialUmumProps {
  isOpen: boolean;
  registeredCount: number;
  quota: number;
  admin1Name: string;
  admin1Phone: string;
  admin2Name: string;
  admin2Phone: string;
  closedMessage: string;
  visits: number;
  uniqueVisitors: number;
}

interface StaffMemberDto {
  id: string;
  username: string;
  phone: string | null;
  name: string;
  role: "PANITIA" | "ADMIN" | "USER";
  panitiaJob: "CAPTURE" | "PICKUP" | "ALL" | "NONE";
  createdAt: string;
}

interface ActivityLogDto {
  id: string;
  action: string;
  category: string;
  actor: string;
  role: string;
  targetCode: string | null;
  detail: string;
  ipAddress: string;
  deviceInfo: string;
  createdAt: string;
}

interface BlockedIpDto {
  id: string;
  ipAddress: string;
  reason: string | null;
  blockedBy: string | null;
  createdAt: string;
}

interface AdminCommentDto {
  id: string;
  photoId: string;
  queueCode: string;
  participantName: string | null;
  visitorName: string;
  content: string;
  ipAddress: string;
  deviceInfo: string;
  createdAt: string;
}

function playNewPhotoChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + startOffset + duration
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playTone(880, 0, 0.16);
    playTone(1318.5, 0.13, 0.28);
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore autoplay restriction before user interaction
  }
}

function isBlockableIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  return (
    clean.length >= 3 &&
    clean !== "-" &&
    clean !== "sistem" &&
    clean !== "unknown" &&
    clean !== "n/a"
  );
}

interface AdminDashboardClientProps {
  operatorName: string;
  initialPhotos: PhotoDto[];
  initialSessions: TwibbonSessionDto[];
  initialActiveSession: TwibbonSessionDto | null;
  initialCounts: PhotoCounts;
  initialPhotoPrice: number;
  initialMedicalWhatsapp: string;
  initialFreeUntilEnabled: boolean;
  initialFreeUntilAt: string | null;
  initialCommentDeleteWindowMinutes: number;
  initialUmum: InitialUmumProps;
}

const STATUS_META: Record<
  PhotoStatusType,
  { label: string; badgeClass: string }
> = {
  MENUNGGU_TWIBBON: {
    label: "Menunggu Twibbon",
    badgeClass: "bg-amber-50 border-amber-200 text-amber-800",
  },
  SIAP_CETAK: {
    label: "Siap Cetak",
    badgeClass: "bg-blue-50 border-blue-200 text-blue-800",
  },
  SELESAI_CETAK: {
    label: "Selesai Cetak",
    badgeClass: "bg-emerald-50 border-emerald-200 text-emerald-800",
  },
};

export function AdminDashboardClient({
  operatorName,
  initialPhotos,
  initialSessions,
  initialActiveSession,
  initialCounts,
  initialPhotoPrice,
  initialMedicalWhatsapp,
  initialFreeUntilEnabled,
  initialFreeUntilAt,
  initialCommentDeleteWindowMinutes,
  initialUmum,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>("queue");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [photoPriceInput, setPhotoPriceInput] = useState<string>(
    String(initialPhotoPrice)
  );
  const [savedPhotoPrice, setSavedPhotoPrice] =
    useState<number>(initialPhotoPrice);
  const [freeUntilEnabledInput, setFreeUntilEnabledInput] = useState<boolean>(
    initialFreeUntilEnabled
  );
  const [freeUntilLocalInput, setFreeUntilLocalInput] = useState<string>(
    isoToWibDatetimeLocal(initialFreeUntilAt)
  );
  const [savedFreeUntilEnabled, setSavedFreeUntilEnabled] = useState<boolean>(
    initialFreeUntilEnabled
  );
  const [savedFreeUntilAt, setSavedFreeUntilAt] = useState<string | null>(
    initialFreeUntilAt
  );
  const [medicalWaInput, setMedicalWaInput] = useState<string>(
    initialMedicalWhatsapp
  );
  const [commentDeleteMinutesInput, setCommentDeleteMinutesInput] =
    useState<string>(String(initialCommentDeleteWindowMinutes));
  const [savingSettings, setSavingSettings] = useState(false);

  const [photos, setPhotos] = useState<PhotoDto[]>(initialPhotos);
  const [adminAlbumSlideMap, setAdminAlbumSlideMap] = useState<
    Record<string, number>
  >({});
  const [sessions, setSessions] = useState<TwibbonSessionDto[]>(initialSessions);
  const [activeSession, setActiveSession] =
    useState<TwibbonSessionDto | null>(initialActiveSession);
  const [counts, setCounts] = useState<PhotoCounts>(initialCounts);

  const [statusFilter, setStatusFilter] =
    useState<PhotoStatusType>("MENUNGGU_TWIBBON");
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(() => {
    const firstWaiting = initialPhotos.find(
      (p) => p.status === "MENUNGGU_TWIBBON"
    );
    return firstWaiting?.id ?? initialPhotos[0]?.id ?? null;
  });

  // Canvas Editor State (Dual Official Twibbon: Publish Portrait + Print A5)
  const [previewVariant, setPreviewVariant] =
    useState<TwibbonVariant>("publish");
  const [transform, setTransform] = useState<TwibbonTransform>(
    DEFAULT_TWIBBON_TRANSFORM
  );
  const [loadedPhotoImg, setLoadedPhotoImg] =
    useState<HTMLImageElement | null>(null);
  const [loadedPublishFrameImg, setLoadedPublishFrameImg] =
    useState<HTMLImageElement | null>(null);
  const [loadedPrintA5FrameImg, setLoadedPrintA5FrameImg] =
    useState<HTMLImageElement | null>(null);
  const [loadedCustomFrameImg, setLoadedCustomFrameImg] =
    useState<HTMLImageElement | null>(null);
  const [cachedQrCanvas, setCachedQrCanvas] =
    useState<HTMLCanvasElement | null>(null);
  const [savingTwibbon, setSavingTwibbon] = useState(false);
  const [downloadingPrintA5, setDownloadingPrintA5] = useState(false);
  const [uploadingFrame, setUploadingFrame] = useState(false);
  const [useCustomFrame, setUseCustomFrame] = useState<boolean>(
    Boolean(initialActiveSession?.frameUrl)
  );
  // QR Code KHUSUS untuk Cetak A5 (pojok kiri bawah, bisa tampil/sembunyi & atur ukuran)
  const [showA5Qr, setShowA5Qr] = useState<boolean>(true);
  const [a5QrSizePercent, setA5QrSizePercent] = useState<number>(
    DEFAULT_A5_QR_SIZE_PERCENT
  );
  const [batchUpdatingTwibbon, setBatchUpdatingTwibbon] =
    useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<string>("");
  const [autoPipeline, setAutoPipeline] = useState<boolean>(true);
  const [autoProcessingCode, setAutoProcessingCode] = useState<string | null>(null);
  const autoProcessingIdsRef = useRef<Set<string>>(new Set());
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [finishingByPhotoId, setFinishingByPhotoId] = useState<
    Record<string, { printed: boolean; cut: boolean; packed: boolean }>
  >({});

  // Preload both official PNG twibbons (Publish Portrait & Print A5)
  useEffect(() => {
    let active = true;
    loadHtmlImage(OFFICIAL_PUBLISH_TWIBBON_URL)
      .then((img) => {
        if (active) setLoadedPublishFrameImg(img);
      })
      .catch(() => {});
    loadHtmlImage(OFFICIAL_PRINT_TWIBBON_URL)
      .then((img) => {
        if (active) setLoadedPrintA5FrameImg(img);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = localStorage.getItem("lensa26_finishing_steps");
        if (saved) {
          setFinishingByPhotoId(JSON.parse(saved));
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const updateFinishingForPhoto = useCallback(
    (
      photoId: string,
      next: { printed: boolean; cut: boolean; packed: boolean }
    ) => {
      setFinishingByPhotoId((prev) => {
        const updated = { ...prev, [photoId]: next };
        try {
          localStorage.setItem(
            "lensa26_finishing_steps",
            JSON.stringify(updated)
          );
        } catch {
          // Ignore
        }
        return updated;
      });
    },
    []
  );
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Activity & Visit Logs State
  const [activityLogs, setActivityLogs] = useState<ActivityLogDto[]>([]);
  const [totalVisits, setTotalVisits] = useState(0);
  const [uniqueVisitors, setUniqueVisitors] = useState(0);
  const [umumVisits, setUmumVisits] = useState(initialUmum.visits);
  const [umumUniqueVisitors, setUmumUniqueVisitors] = useState(
    initialUmum.uniqueVisitors
  );

  // Pendaftaran Umum Control State
  const [umumIsOpen, setUmumIsOpen] = useState(initialUmum.isOpen);
  const [umumRegisteredCount, setUmumRegisteredCount] = useState(
    initialUmum.registeredCount
  );
  const [umumQuota, setUmumQuota] = useState(initialUmum.quota);
  const [umumAdmin1Name, setUmumAdmin1Name] = useState(initialUmum.admin1Name);
  const [umumAdmin1Phone, setUmumAdmin1Phone] = useState(
    initialUmum.admin1Phone
  );
  const [umumAdmin2Name, setUmumAdmin2Name] = useState(initialUmum.admin2Name);
  const [umumAdmin2Phone, setUmumAdmin2Phone] = useState(
    initialUmum.admin2Phone
  );
  const [umumClosedMessage, setUmumClosedMessage] = useState(
    initialUmum.closedMessage
  );
  const [savingUmum, setSavingUmum] = useState(false);
  const [serverWifiIps, setServerWifiIps] = useState<string[]>([]);
  const [hourlyStats, setHourlyStats] = useState<HourlyStatPoint[]>([]);
  const [activityCategory, setActivityCategory] = useState<string>("ALL");
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Sound Notification, ZIP Export, IP Blocking & Comment Moderation State
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);
  const prevPhotoCountRef = useRef(initialPhotos.length);
  const [exportingZip, setExportingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState("");
  const [blockedIps, setBlockedIps] = useState<BlockedIpDto[]>([]);
  const [adminComments, setAdminComments] = useState<AdminCommentDto[]>([]);
  const [loadingModeration, setLoadingModeration] = useState(false);
  const [busyIp, setBusyIp] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(
    null
  );
  const blockedIpSet = useMemo(
    () => new Set(blockedIps.map((b) => b.ipAddress)),
    [blockedIps]
  );

  // Staff / Anggota Management State
  const [staffList, setStaffList] = useState<StaffMemberDto[]>([]);
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberPhone, setNewMemberPhone] = useState("");
  const [newMemberPassword, setNewMemberPassword] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<"PANITIA" | "ADMIN">("PANITIA");
  const [newMemberJob, setNewMemberJob] = useState<"CAPTURE" | "PICKUP" | "ALL" | "NONE">("CAPTURE");
  const [creatingMember, setCreatingMember] = useState(false);
  const [resetPwMemberId, setResetPwMemberId] = useState<string | null>(null);
  const [resetPwValue, setResetPwValue] = useState("");
  const [showResetPw, setShowResetPw] = useState(true);
  const [savingResetPw, setSavingResetPw] = useState(false);

  // New Session Form State
  const [newSessionCode, setNewSessionCode] = useState("");
  const [newSessionName, setNewSessionName] = useState("");
  const [newSessionShort, setNewSessionShort] = useState("");
  const [newSessionTime, setNewSessionTime] = useState("");
  const [newSessionFrameUrl, setNewSessionFrameUrl] = useState("");
  const [creatingSession, setCreatingSession] = useState(false);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEnabledRef.current = next;
      if (next) {
        playNewPhotoChime();
      }
      return next;
    });
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const res = await fetch("/api/photos?scope=all", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.photos)) {
        if (data.photos.length > prevPhotoCountRef.current) {
          if (soundEnabledRef.current) {
            playNewPhotoChime();
          }
          const diff = data.photos.length - prevPhotoCountRef.current;
          showToast(
            "success",
            `${diff} foto baru masuk dari Panitia Outdoor!`
          );
        }
        prevPhotoCountRef.current = data.photos.length;
        setPhotos(data.photos);
      }
      if (Array.isArray(data.sessions)) setSessions(data.sessions);
      if (data.activeSession !== undefined) setActiveSession(data.activeSession);
      if (data.counts) setCounts(data.counts);
    } catch {
      // Ignore transient polling failures
    }
  }, [showToast]);

  const fetchBlockedIps = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/blocked-ips", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.blockedIps)) {
        setBlockedIps(data.blockedIps);
      }
    } catch {
      // Ignore
    }
  }, []);

  const fetchAdminComments = useCallback(async () => {
    setLoadingModeration(true);
    try {
      const res = await fetch("/api/admin/comments", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.comments)) {
        setAdminComments(data.comments);
      }
    } catch {
      // Ignore
    } finally {
      setLoadingModeration(false);
    }
  }, []);

  const handleBlockIp = useCallback(
    async (ipAddress: string, reason = "Spam / penyalahgunaan") => {
      if (!isBlockableIp(ipAddress)) return;
      setBusyIp(ipAddress);
      try {
        const res = await fetch("/api/admin/blocked-ips", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ipAddress, reason }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast("error", data.error || "Gagal memblokir IP.");
          return;
        }
        showToast("success", `IP ${ipAddress} berhasil diblokir.`);
        await fetchBlockedIps();
      } catch {
        showToast("error", "Koneksi gagal saat memblokir IP.");
      } finally {
        setBusyIp(null);
      }
    },
    [fetchBlockedIps, showToast]
  );

  const handleUnblockIp = useCallback(
    async (ipAddress: string) => {
      setBusyIp(ipAddress);
      try {
        const res = await fetch(
          `/api/admin/blocked-ips?ipAddress=${encodeURIComponent(ipAddress)}`,
          { method: "DELETE" }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast("error", data.error || "Gagal membuka blokir IP.");
          return;
        }
        showToast("success", `Blokir IP ${ipAddress} dibuka.`);
        await fetchBlockedIps();
      } catch {
        showToast("error", "Koneksi gagal saat membuka blokir IP.");
      } finally {
        setBusyIp(null);
      }
    },
    [fetchBlockedIps, showToast]
  );

  const handleModerateDeleteComment = useCallback(
    async (photoId: string, commentId: string) => {
      setDeletingCommentId(commentId);
      try {
        const res = await fetch(
          `/api/photos/${encodeURIComponent(photoId)}/social?commentId=${encodeURIComponent(commentId)}`,
          { method: "DELETE" }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast("error", data.error || "Gagal menghapus komentar.");
          return;
        }
        setAdminComments((prev) => prev.filter((c) => c.id !== commentId));
        showToast("success", "Komentar berhasil dihapus.");
      } catch {
        showToast("error", "Koneksi gagal saat menghapus komentar.");
      } finally {
        setDeletingCommentId(null);
      }
    },
    [showToast]
  );

  const handleDownloadAllZip = useCallback(async () => {
    if (exportingZip || photos.length === 0) return;
    setExportingZip(true);
    setZipProgress(`0/${photos.length}`);
    try {
      const zipFiles: ZipInputFile[] = [];
      const usedNames = new Set<string>();
      let skipped = 0;

      for (let i = 0; i < photos.length; i += 1) {
        const p = photos[i];
        setZipProgress(`${i + 1}/${photos.length}`);
        const sourceUrl = p.twibbonUrl || p.rawUrl;
        if (!sourceUrl) {
          skipped += 1;
          continue;
        }
        try {
          const res = await fetch(sourceUrl);
          if (!res.ok) {
            skipped += 1;
            continue;
          }
          const buf = await res.arrayBuffer();
          const safeName = (p.participantName || "Peserta")
            .replace(/[^a-zA-Z0-9_-]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 40);
          let fileName = `${p.queueCode}-${safeName || "Peserta"}.jpg`;
          let dup = 2;
          while (usedNames.has(fileName)) {
            fileName = `${p.queueCode}-${safeName || "Peserta"}-${dup}.jpg`;
            dup += 1;
          }
          usedNames.add(fileName);
          zipFiles.push({
            name: fileName,
            data: new Uint8Array(buf),
          });
        } catch {
          skipped += 1;
        }
      }

      if (zipFiles.length === 0) {
        showToast("error", "Tidak ada foto yang berhasil diunduh ke ZIP.");
        return;
      }

      const blob = createZipBlob(zipFiles);
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = "Dokumentasi-Khitan-Al-Fatih-2026.zip";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      showToast(
        "success",
        skipped > 0
          ? `Backup ZIP selesai (${zipFiles.length} foto, ${skipped} dilewati).`
          : `Backup ZIP siap! ${zipFiles.length} foto HD berhasil dikemas.`
      );
    } catch {
      showToast("error", "Gagal membuat arsip ZIP foto HD.");
    } finally {
      setExportingZip(false);
      setZipProgress("");
    }
  }, [exportingZip, photos, showToast]);

  const fetchActivityLogs = useCallback(
    async (categoryOverride?: string) => {
      setLoadingLogs(true);
      try {
        const cat = categoryOverride ?? activityCategory;
        const res = await fetch(`/api/activity?category=${cat}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.logs)) setActivityLogs(data.logs);
        if (typeof data.totalVisits === "number") setTotalVisits(data.totalVisits);
        if (typeof data.uniqueVisitorCount === "number")
          setUniqueVisitors(data.uniqueVisitorCount);
        if (typeof data.umumVisits === "number") setUmumVisits(data.umumVisits);
        if (typeof data.umumUniqueVisitorCount === "number")
          setUmumUniqueVisitors(data.umumUniqueVisitorCount);
        if (Array.isArray(data.serverWifiIps))
          setServerWifiIps(data.serverWifiIps);
        if (Array.isArray(data.hourlyStats)) setHourlyStats(data.hourlyStats);
      } catch {
        // Ignore transient network errors
      } finally {
        setLoadingLogs(false);
      }
    },
    [activityCategory]
  );

  const fetchStaffMembers = useCallback(async () => {
    try {
      const res = await fetch("/api/users", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.users)) setStaffList(data.users);
    } catch {
      // Ignore
    }
  }, []);

  const fetchUmumStats = useCallback(async () => {
    try {
      const res = await fetch("/api/umum", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.umum) {
        if (typeof data.umum.visits === "number") setUmumVisits(data.umum.visits);
        if (typeof data.umum.uniqueVisitors === "number")
          setUmumUniqueVisitors(data.umum.uniqueVisitors);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const saveUmumPatch = useCallback(
    async (
      payload: Record<string, unknown>,
      successMsg = "Pengaturan pendaftaran umum berhasil disimpan!"
    ) => {
      setSavingUmum(true);
      try {
        const res = await fetch("/api/umum", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(
            "error",
            data.error || "Gagal menyimpan pengaturan pendaftaran umum."
          );
          return false;
        }
        if (data.umum) {
          setUmumIsOpen(Boolean(data.umum.isOpen));
          setUmumRegisteredCount(Number(data.umum.registeredCount));
          setUmumQuota(Number(data.umum.quota));
          setUmumAdmin1Name(String(data.umum.admin1?.name || "Bu Tia"));
          setUmumAdmin1Phone(String(data.umum.admin1?.phone || "6283111659962"));
          setUmumAdmin2Name(String(data.umum.admin2?.name || "Bu Laila"));
          setUmumAdmin2Phone(String(data.umum.admin2?.phone || "6281336946176"));
          setUmumClosedMessage(String(data.umum.closedMessage || ""));
        }
        showToast("success", successMsg);
        return true;
      } catch {
        showToast("error", "Koneksi gagal saat menyimpan pengaturan umum.");
        return false;
      } finally {
        setSavingUmum(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (activeTab === "activity" || activeTab === "social") {
        void fetchActivityLogs();
        void fetchBlockedIps();
        void fetchAdminComments();
      } else if (activeTab === "users") {
        void fetchStaffMembers();
      } else if (activeTab === "umum") {
        void fetchUmumStats();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [
    activeTab,
    fetchActivityLogs,
    fetchBlockedIps,
    fetchAdminComments,
    fetchStaffMembers,
    fetchUmumStats,
  ]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden) {
        refreshData();
        if (activeTab === "activity") {
          void fetchActivityLogs();
        } else if (activeTab === "umum") {
          void fetchUmumStats();
        }
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [refreshData, activeTab, fetchActivityLogs, fetchUmumStats]);

  const filteredQueue = useMemo(
    () => photos.filter((p) => p.status === statusFilter),
    [photos, statusFilter]
  );

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedPhotoId) ?? filteredQueue[0] ?? null,
    [photos, selectedPhotoId, filteredQueue]
  );

  // Generate QR canvas sesuai halaman personal peserta yang dipilih (adverta-khitan.vercel.app/{slug})
  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    const qrTargetUrl = selectedPhoto
      ? buildParticipantQrUrl(selectedPhoto)
      : "https://adverta-khitan.vercel.app/";

    createQrCanvas(qrTargetUrl, "#0F172A")
      .then((c) => {
        if (active) setCachedQrCanvas(c);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [selectedPhoto]);

  // Auto-Twibbon & Auto-Publikasi pipeline for incoming MENUNGGU_TWIBBON photos (always uses Official Portrait Publish Twibbon)
  useEffect(() => {
    if (!autoPipeline) return;

    const pending = photos.filter(
      (p) =>
        p.status === "MENUNGGU_TWIBBON" &&
        !autoProcessingIdsRef.current.has(p.id)
    );
    if (pending.length === 0) return;

    let cancelled = false;

    const processNext = async () => {
      const target = pending[0];
      autoProcessingIdsRef.current.add(target.id);
      setAutoProcessingCode(target.queueCode);

      try {
        const [photoImg, publishFrameImg] = await Promise.all([
          loadHtmlImage(target.rawUrl),
          target.session.frameUrl
            ? loadHtmlImage(target.session.frameUrl).catch(() =>
                loadHtmlImage(OFFICIAL_PUBLISH_TWIBBON_URL)
              )
            : loadedPublishFrameImg
            ? Promise.resolve(loadedPublishFrameImg)
            : loadHtmlImage(OFFICIAL_PUBLISH_TWIBBON_URL),
        ]);

        const offscreen = document.createElement("canvas");
        renderTwibbonCanvas({
          canvas: offscreen,
          photoImg,
          frameImg: publishFrameImg,
          variant: "publish",
          includeQr: false,
          transform: DEFAULT_TWIBBON_TRANSFORM,
        });

        const blob = await canvasToJpgBlob(offscreen, 0.94);
        const formData = new FormData();
        formData.append(
          "file",
          new File([blob], `${target.queueCode}-twibbon.jpg`, {
            type: "image/jpeg",
          })
        );
        formData.append("publish", "true");

        const res = await fetch(`/api/photos/${target.id}/twibbon`, {
          method: "POST",
          body: formData,
        });

        if (res.ok && !cancelled) {
          showToast(
            "success",
            `Otomatis: #${target.queueCode}.JPG bertwibbon Portrait & dipublikasikan!`
          );
          await refreshData();
        }
      } catch {
        // Allow retry on next poll if transient failure
        autoProcessingIdsRef.current.delete(target.id);
      } finally {
        if (!cancelled) {
          setAutoProcessingCode(null);
        }
      }
    };

    void processNext();

    return () => {
      cancelled = true;
    };
  }, [autoPipeline, photos, refreshData, showToast, loadedPublishFrameImg]);

  // Reset transform & load raw image when selected photo changes
  useEffect(() => {
    let cancelled = false;
    const resetTimer = setTimeout(() => {
      if (cancelled) return;
      if (!selectedPhoto) {
        setLoadedPhotoImg(null);
        return;
      }

      setTransform(DEFAULT_TWIBBON_TRANSFORM);

      loadHtmlImage(selectedPhoto.rawUrl)
        .then((img) => {
          if (!cancelled) setLoadedPhotoImg(img);
        })
        .catch(() => {
          if (!cancelled) setLoadedPhotoImg(null);
        });
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(resetTimer);
    };
  }, [selectedPhoto?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load optional custom PNG frame if session has frameUrl
  useEffect(() => {
    let cancelled = false;
    const customUrl = selectedPhoto?.session.frameUrl || activeSession?.frameUrl;
    const timer = setTimeout(() => {
      if (cancelled) return;
      if (!customUrl) {
        setLoadedCustomFrameImg(null);
        setUseCustomFrame(false);
        return;
      }
      loadHtmlImage(customUrl)
        .then((img) => {
          if (!cancelled) {
            setLoadedCustomFrameImg(img);
            setUseCustomFrame(true);
          }
        })
        .catch(() => {
          if (!cancelled) setLoadedCustomFrameImg(null);
        });
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedPhoto?.session.frameUrl, activeSession?.frameUrl]);

  // Re-render HTML5 Canvas preview at 60fps using requestAnimationFrame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedPhotoImg || !selectedPhoto) return;

    const activeFrameImg =
      previewVariant === "print"
        ? loadedPrintA5FrameImg
        : useCustomFrame && loadedCustomFrameImg
        ? loadedCustomFrameImg
        : loadedPublishFrameImg;

    const rafId = requestAnimationFrame(() => {
      renderTwibbonCanvas({
        canvas,
        photoImg: loadedPhotoImg,
        frameImg: activeFrameImg,
        variant: previewVariant,
        cachedQrCanvas,
        includeQr: previewVariant === "print" && showA5Qr,
        qrSizePercent: a5QrSizePercent,
        transform,
      });
    });

    return () => cancelAnimationFrame(rafId);
  }, [
    loadedPhotoImg,
    loadedPublishFrameImg,
    loadedPrintA5FrameImg,
    loadedCustomFrameImg,
    cachedQrCanvas,
    useCustomFrame,
    showA5Qr,
    a5QrSizePercent,
    previewVariant,
    transform,
    selectedPhoto,
  ]);

  const handleSaveTwibbon = async () => {
    if (!loadedPhotoImg || !selectedPhoto) return;

    setSavingTwibbon(true);
    try {
      // Publish ALWAYS uses Official Portrait Twibbon (tanpa QR Code)
      const publishFrameImg =
        useCustomFrame && loadedCustomFrameImg
          ? loadedCustomFrameImg
          : loadedPublishFrameImg ||
            (await loadHtmlImage(OFFICIAL_PUBLISH_TWIBBON_URL));

      const offscreen = document.createElement("canvas");
      renderTwibbonCanvas({
        canvas: offscreen,
        photoImg: loadedPhotoImg,
        frameImg: publishFrameImg,
        variant: "publish",
        includeQr: false,
        transform,
      });

      const blob = await canvasToJpgBlob(offscreen, 0.94);
      const formData = new FormData();
      formData.append(
        "file",
        new File([blob], `${selectedPhoto.queueCode}-twibbon-portrait.jpg`, {
          type: "image/jpeg",
        })
      );
      formData.append("publish", "true");

      const res = await fetch(`/api/photos/${selectedPhoto.id}/twibbon`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal menyimpan twibbon publish.");
        return;
      }

      showToast(
        "success",
        `Twibbon Portrait #${selectedPhoto.queueCode}.JPG dipublikasikan ke Galeri!`
      );
      await refreshData();
    } catch {
      showToast("error", "Terjadi kesalahan saat mengekspor twibbon Portrait.");
    } finally {
      setSavingTwibbon(false);
    }
  };

  const handleDownloadPrintA5 = async () => {
    if (!loadedPhotoImg || !selectedPhoto) return;
    setDownloadingPrintA5(true);
    try {
      const printFrameImg =
        loadedPrintA5FrameImg ||
        (await loadHtmlImage(OFFICIAL_PRINT_TWIBBON_URL));

      const offscreen = document.createElement("canvas");
      renderTwibbonCanvas({
        canvas: offscreen,
        photoImg: loadedPhotoImg,
        frameImg: printFrameImg,
        variant: "print",
        cachedQrCanvas,
        includeQr: showA5Qr,
        qrSizePercent: a5QrSizePercent,
        transform,
      });

      const blob = await canvasToJpgBlob(offscreen, 0.95);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${selectedPhoto.queueCode}-print-A5.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(
        "success",
        `File siap cetak A5 (#${selectedPhoto.queueCode}-print-A5.jpg) berhasil diunduh!`
      );
    } catch {
      showToast("error", "Gagal membuat file JPG Print A5.");
    } finally {
      setDownloadingPrintA5(false);
    }
  };

  const handleBatchReapplyPublishTwibbon = async () => {
    if (batchUpdatingTwibbon || photos.length === 0) return;
    if (
      !confirm(
        `Terapkan Twibbon Portrait resmi ke seluruh ${photos.length} foto agar tampilan galeri publik seragam?`
      )
    ) {
      return;
    }

    setBatchUpdatingTwibbon(true);
    let successCount = 0;
    try {
      const publishFrameImg =
        loadedPublishFrameImg ||
        (await loadHtmlImage(OFFICIAL_PUBLISH_TWIBBON_URL));

      for (let i = 0; i < photos.length; i += 1) {
        const target = photos[i];
        setBatchProgress(`${i + 1}/${photos.length} (#${target.queueCode})`);
        try {
          const photoImg = await loadHtmlImage(target.rawUrl);
          const offscreen = document.createElement("canvas");
          renderTwibbonCanvas({
            canvas: offscreen,
            photoImg,
            frameImg: publishFrameImg,
            variant: "publish",
            includeQr: false,
            transform: DEFAULT_TWIBBON_TRANSFORM,
          });
          const blob = await canvasToJpgBlob(offscreen, 0.94);
          const formData = new FormData();
          formData.append(
            "file",
            new File([blob], `${target.queueCode}-twibbon-portrait.jpg`, {
              type: "image/jpeg",
            })
          );
          formData.append("publish", String(target.isPublished));

          const res = await fetch(`/api/photos/${target.id}/twibbon`, {
            method: "POST",
            body: formData,
          });
          if (res.ok) successCount += 1;
        } catch {
          // Continue to next photo
        }
      }

      showToast(
        "success",
        `${successCount}/${photos.length} foto berhasil diperbarui ke Twibbon Portrait resmi!`
      );
      await refreshData();
    } finally {
      setBatchUpdatingTwibbon(false);
      setBatchProgress("");
    }
  };

  const handleUpdatePhoto = async (
    photoId: string,
    payload: {
      status?: PhotoStatusType;
      isPublished?: boolean;
      isPickedUp?: boolean;
    }
  ) => {
    const existing = photos.find((p) => p.id === photoId);
    // Optimistic update for instant UI feedback
    setPhotos((prev) =>
      prev.map((p) => (p.id === photoId ? { ...p, ...payload } : p))
    );
    if (existing && payload.status && payload.status !== existing.status) {
      const prevStatus = existing.status;
      const nextStatus = payload.status;
      setCounts((c) => ({
        ...c,
        [prevStatus]: Math.max(0, c[prevStatus] - 1),
        [nextStatus]: c[nextStatus] + 1,
      }));
    }
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/photos/${photoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal memperbarui status.");
        await refreshData();
        return;
      }
      showToast("success", "Status foto berhasil diperbarui.");
      void refreshData();
    } catch {
      showToast("error", "Koneksi gagal saat memperbarui foto.");
      await refreshData();
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDeletePhoto = async (photoId: string, queueCode: string) => {
    if (!confirm(`Hapus foto #${queueCode}.JPG dari antrean dan Cloudinary?`)) {
      return;
    }
    const previousPhotos = photos;
    const target = photos.find((p) => p.id === photoId);
    // Optimistic remove for instant UI feedback
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    if (target) {
      setCounts((c) => ({
        ...c,
        [target.status]: Math.max(0, c[target.status] - 1),
        TOTAL: Math.max(0, c.TOTAL - 1),
      }));
    }

    try {
      const res = await fetch(`/api/photos/${photoId}`, { method: "DELETE" });
      if (!res.ok) {
        setPhotos(previousPhotos);
        showToast("error", "Gagal menghapus foto.");
        await refreshData();
        return;
      }
      showToast("success", `Foto #${queueCode}.JPG dihapus.`);
      void refreshData();
    } catch {
      setPhotos(previousPhotos);
      showToast("error", "Koneksi gagal saat menghapus foto.");
      await refreshData();
    }
  };

  const handleUploadCustomFrame = async (
    sessionId: string,
    file: File
  ) => {
    if (file.type !== "image/png") {
      showToast("error", "File twibbon harus berformat PNG transparan (.png).");
      return;
    }

    setUploadingFrame(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/sessions/${sessionId}/frame`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal mengunggah PNG twibbon.");
        return;
      }

      setUseCustomFrame(true);
      showToast("success", "Frame PNG twibbon berhasil diunggah & aktif!");
      await refreshData();
    } catch {
      showToast("error", "Koneksi gagal saat mengunggah PNG twibbon.");
    } finally {
      setUploadingFrame(false);
    }
  };

  const handleRemoveCustomFrame = async (sessionId: string) => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/frame`, {
        method: "DELETE",
      });
      if (!res.ok) {
        showToast("error", "Gagal menghapus frame custom.");
        return;
      }
      setUseCustomFrame(false);
      setLoadedCustomFrameImg(null);
      showToast(
        "success",
        "Frame custom dihapus, kembali ke Twibbon Resmi Portrait & A5."
      );
      await refreshData();
    } catch {
      showToast("error", "Koneksi gagal saat menghapus frame custom.");
    }
  };

  const handleActivateSession = async (sessionId: string) => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: true }),
      });
      if (!res.ok) {
        showToast("error", "Gagal mengganti sesi aktif.");
        return;
      }
      showToast("success", "Sesi twibbon aktif berhasil diubah.");
      await refreshData();
    } catch {
      showToast("error", "Koneksi gagal saat mengganti sesi.");
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSession(true);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newSessionCode,
          name: newSessionName,
          shortLabel: newSessionShort,
          timeRange: newSessionTime,
          framePreset: "official-portrait",
          frameUrl: newSessionFrameUrl,
          isActive: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal membuat sesi baru.");
        return;
      }
      setNewSessionCode("");
      setNewSessionName("");
      setNewSessionShort("");
      setNewSessionTime("");
      setNewSessionFrameUrl("");
      showToast("success", "Sesi twibbon baru berhasil ditambahkan.");
      await refreshData();
    } catch {
      showToast("error", "Koneksi gagal saat membuat sesi.");
    } finally {
      setCreatingSession(false);
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingMember(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newMemberName,
          phone: newMemberPhone,
          password: newMemberPassword,
          role: newMemberRole,
          panitiaJob: newMemberJob,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal menambah anggota.");
        return;
      }
      setNewMemberName("");
      setNewMemberPhone("");
      setNewMemberPassword("");
      showToast("success", `Anggota ${data.user.name} berhasil ditambahkan!`);
      await fetchStaffMembers();
    } catch {
      showToast("error", "Koneksi gagal saat menambah anggota.");
    } finally {
      setCreatingMember(false);
    }
  };

  const handleUpdateMemberJob = async (
    userId: string,
    panitiaJob: "CAPTURE" | "PICKUP" | "ALL" | "NONE"
  ) => {
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ panitiaJob }),
      });
      if (!res.ok) {
        showToast("error", "Gagal mengubah tugas anggota.");
        return;
      }
      showToast("success", "Pembagian tugas berhasil diperbarui.");
      await fetchStaffMembers();
    } catch {
      showToast("error", "Koneksi gagal.");
    }
  };

  const handleResetMemberPassword = async (
    e: React.FormEvent,
    userId: string,
    memberName: string
  ) => {
    e.preventDefault();
    const cleaned = resetPwValue.trim();
    if (cleaned.length < 6 || cleaned.length > 20) {
      showToast("error", "Password baru harus 6–20 karakter.");
      return;
    }
    setSavingResetPw(true);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: cleaned }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("error", data.error || "Gagal mengisi ulang password.");
        return;
      }
      setResetPwMemberId(null);
      setResetPwValue("");
      showToast(
        "success",
        `Password untuk ${memberName} berhasil diperbarui!`
      );
    } catch {
      showToast("error", "Koneksi gagal saat mengubah password.");
    } finally {
      setSavingResetPw(false);
    }
  };

  const handleDeleteMember = async (userId: string, name: string) => {
    if (!confirm(`Hapus akun anggota "${name}"?`)) return;
    try {
      const res = await fetch(`/api/users/${userId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Gagal menghapus anggota.");
        return;
      }
      showToast("success", `Akun ${name} dihapus.`);
      await fetchStaffMembers();
    } catch {
      showToast("error", "Koneksi gagal.");
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "queue",
      label: "Antrean Foto & Twibbon",
      icon: <FileImage className="w-4 h-4" />,
    },
    {
      id: "umum",
      label: "Pendaftaran Umum",
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      id: "history",
      label: "Riwayat Lengkap (Alur)",
      icon: <History className="w-4 h-4" />,
    },
    {
      id: "payments",
      label: "Keuangan & Payment Gateway",
      icon: <Banknote className="w-4 h-4" />,
    },
    {
      id: "social",
      label: "Kelola Medsos (Komen & Like)",
      icon: <MessageCircle className="w-4 h-4" />,
    },
    {
      id: "security",
      label: "Monitor IP & Keamanan",
      icon: <ShieldAlert className="w-4 h-4" />,
    },
    {
      id: "activity",
      label: "Log Aktivitas & Kunjungan",
      icon: <Activity className="w-4 h-4" />,
    },
    {
      id: "users",
      label: "Kelola Anggota & Tugas",
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: "pricing",
      label: "Harga Foto & QRIS",
      icon: <Banknote className="w-4 h-4" />,
    },
    {
      id: "gallery",
      label: "Galeri Publik",
      icon: <Eye className="w-4 h-4" />,
    },
    {
      id: "qr",
      label: "QR Code Event",
      icon: <QrCode className="w-4 h-4" />,
    },
  ];

  return (
    <>
      <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-slate-50 flex flex-col lg:flex-row print:hidden">
        {/* Mobile Header */}
        <header className="lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Buka menu sidebar"
            className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white p-1.5 flex items-center justify-center shadow-xs shrink-0">
              <AdvertaLogoMark className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900 truncate">
                Adverta Media Admin
              </p>
              <p className="text-[11px] text-slate-500">26 Des 2026</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggleSound}
            title={
              soundEnabled
                ? "Notifikasi suara foto baru aktif"
                : "Notifikasi suara foto baru nonaktif"
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer shrink-0 ${
              soundEnabled
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-slate-50 border-slate-200 text-slate-500"
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            {soundEnabled ? "ON" : "OFF"}
          </button>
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
                  Adverta Media Admin
                </h1>
                <p className="text-xs text-slate-500">26 Des 2026</p>
              </div>
            </div>

            <nav className="space-y-1">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${active
                      ? "bg-blue-50 text-blue-900 border border-blue-100"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="pt-4 border-t border-slate-100 space-y-1">
              <button
                type="button"
                onClick={handleToggleSound}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  soundEnabled
                    ? "bg-emerald-50/80 border-emerald-200 text-emerald-900 hover:bg-emerald-100/70"
                    : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100"
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-400" />
                  )}
                  Suara Foto Baru
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                    soundEnabled
                      ? "bg-emerald-700 text-white"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {soundEnabled ? "ON" : "OFF"}
                </span>
              </button>
              <Link
                href="/panitia"
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
              >
                <Camera className="w-4 h-4" />
                Buka Stasiun Panitia
              </Link>
              <Link
                href="/"
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-blue-900 bg-blue-50/60 hover:bg-blue-100/70 transition"
              >
                <Sparkles className="w-4 h-4" />
                Lihat Landing Page
              </Link>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/70 rounded-2xl p-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                <Printer className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">
                  {operatorName}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  Meja Cetak & Finishing
                </p>
              </div>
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
        <main className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4 lg:p-5 max-w-[1680px] w-full mx-auto space-y-3.5">
          {/* Toast */}
          {toast && (
            <div
              className={`px-4 py-3 rounded-2xl text-xs font-bold flex items-center gap-2 border shadow-xs ${toast.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
                }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast.text}</span>
            </div>
          )}

          {/* TAB 1: ANTREAN & EDITOR TWIBBON */}
          {activeTab === "queue" && (
            <div className="flex flex-col gap-3 lg:h-[calc(100vh-2.5rem)]">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                    Antrean Foto &amp; Editor Twibbon
                  </h2>
                  <p className="text-xs text-slate-500 hidden xl:inline">
                    Kelola foto JPG panitia, terapkan twibbon, dan cetak dalam 1 layar.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setAutoPipeline((v) => !v)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${autoPipeline
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-slate-100 border-slate-200 text-slate-600"
                      }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${autoPipeline ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                        }`}
                    />
                    {autoProcessingCode
                      ? `Memproses #${autoProcessingCode}...`
                      : autoPipeline
                        ? "Auto-Twibbon: AKTIF"
                        : "Auto-Twibbon: NONAKTIF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModalOpen(true)}
                    disabled={photos.length === 0}
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    Cetak ke Printer (A4 / A5)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch flex-1 min-h-0">
                {/* Left Column: Photo Queue */}
                <section className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col gap-2.5 lg:h-full overflow-hidden">
                  <div className="flex items-center justify-between shrink-0">
                    <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                      Antrean Foto
                    </h3>
                    <span className="text-[11px] font-bold text-slate-400">
                      Total {counts.TOTAL}
                    </span>
                  </div>

                  {/* Status Filter Pills */}
                  <div className="grid grid-cols-3 gap-1 shrink-0">
                    {(
                      [
                        {
                          key: "MENUNGGU_TWIBBON",
                          label: "Menunggu",
                          count: counts.MENUNGGU_TWIBBON,
                        },
                        {
                          key: "SIAP_CETAK",
                          label: "Siap",
                          count: counts.SIAP_CETAK,
                        },
                        {
                          key: "SELESAI_CETAK",
                          label: "Selesai",
                          count: counts.SELESAI_CETAK,
                        },
                      ] as const
                    ).map((tab) => {
                      const active = statusFilter === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setStatusFilter(tab.key)}
                          className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${active
                            ? "bg-blue-900 text-white shadow-2xs"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                        >
                          <span className="truncate">{tab.label}</span>
                          <span
                            className={`px-1.5 rounded-full text-[10px] ${active
                              ? "bg-white/20 text-white"
                              : "bg-white text-slate-700"
                              }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Queue Cards */}
                  <div className="space-y-2 flex-1 min-h-0 overflow-y-auto pr-0.5 max-h-[360px] lg:max-h-none">
                    {filteredQueue.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                        Tidak ada foto di status ini.
                      </div>
                    ) : (
                      filteredQueue.map((item) => {
                        const isSelected = selectedPhoto?.id === item.id;
                        const meta = STATUS_META[item.status];
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedPhotoId(item.id)}
                            className={`w-full text-left flex items-center gap-2.5 p-2 rounded-xl border transition cursor-pointer ${isSelected
                              ? "border-blue-900 bg-blue-50/50 ring-2 ring-blue-900/10"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                              }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.twibbonUrl || item.rawUrl}
                              alt={`Thumbnail #${item.queueCode}`}
                              className="w-11 h-14 rounded-lg object-cover bg-slate-100 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-extrabold text-slate-900 truncate">
                                  #{item.queueCode}
                                  {item.participantName
                                    ? ` • ${item.participantName}`
                                    : ""}
                                </span>
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {formatWibDateTimeShort(item.capturedAt)}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {formatBytes(item.fileSizeBytes)}
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </section>

                {/* Center Column: Pro 2-Pane Desktop HTML5 Canvas Twibbon Studio */}
                <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col gap-3 lg:h-full overflow-hidden">
                  <div className="flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                        Editor Twibbon
                      </h3>
                      {selectedPhoto && (
                        <span className="text-xs font-mono font-bold text-slate-500 truncate">
                          #{selectedPhoto.queueCode}
                          {selectedPhoto.participantName
                            ? ` • ${selectedPhoto.participantName}`
                            : ""}
                        </span>
                      )}
                    </div>
                    {selectedPhoto && (
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${STATUS_META[selectedPhoto.status].badgeClass
                          }`}
                      >
                        {STATUS_META[selectedPhoto.status].label}
                      </span>
                    )}
                  </div>

                  {!selectedPhoto ? (
                    <div className="flex-1 rounded-2xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-6 text-center text-xs text-slate-400">
                      Pilih foto dari daftar antrean di sebelah kiri untuk mulai
                      menempelkan frame twibbon.
                    </div>
                  ) : (
                    <>
                      {/* Split Studio: Canvas di kiri, Template & Slider di kanan (0 scroll!) */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 min-h-0">
                        {/* Canvas Preview */}
                        <div className="md:col-span-6 bg-slate-100 rounded-2xl p-2.5 flex flex-col items-center justify-center gap-1.5 border border-slate-200 min-h-[260px] lg:min-h-0 overflow-hidden">
                          <canvas
                            ref={canvasRef}
                            className={`h-full max-h-[370px] xl:max-h-[445px] w-auto max-w-full rounded-xl shadow-md bg-white ${
                              previewVariant === "print"
                                ? "aspect-[721/1024]"
                                : "aspect-[639/1011]"
                            }`}
                          />
                          <span className="text-[10px] font-bold text-slate-500">
                            {previewVariant === "print"
                              ? "Pratinjau Cetak • Twibbon A5 (148 × 210 mm)"
                              : "Pratinjau Publish • Twibbon Portrait (Galeri & HP)"}
                          </span>
                        </div>

                        {/* Right Sub-pane: Official Dual Twibbon Switcher + Transform Controls */}
                        <div className="md:col-span-6 flex flex-col gap-2.5 overflow-y-auto pr-0.5 min-h-0">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-1.5">
                              <p className="text-[11px] font-extrabold text-slate-800">
                                Twibbon Resmi Aktif (2 Mode)
                              </p>
                              <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer transition">
                                <Upload className="w-3 h-3 text-blue-900" />
                                {uploadingFrame ? "..." : "Custom PNG"}
                                <input
                                  type="file"
                                  accept="image/png"
                                  disabled={uploadingFrame}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      handleUploadCustomFrame(
                                        selectedPhoto.sessionId,
                                        file
                                      );
                                    }
                                    e.target.value = "";
                                  }}
                                  className="hidden"
                                />
                              </label>
                            </div>

                            {loadedCustomFrameImg && (
                              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewVariant("publish");
                                    setUseCustomFrame(true);
                                  }}
                                  className={`text-left text-[10px] font-bold cursor-pointer truncate ${
                                    useCustomFrame
                                      ? "text-emerald-900 underline"
                                      : "text-emerald-700"
                                  }`}
                                >
                                  ✓ Frame Custom PNG Sesi
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemoveCustomFrame(selectedPhoto.sessionId)
                                  }
                                  className="text-[10px] font-bold text-red-600 hover:underline cursor-pointer shrink-0"
                                >
                                  Hapus
                                </button>
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewVariant("publish");
                                  setUseCustomFrame(false);
                                }}
                                className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                                  previewVariant === "publish" && !useCustomFrame
                                    ? "border-emerald-600 bg-emerald-50/80 ring-1 ring-emerald-600/20"
                                    : "border-slate-200 bg-white hover:bg-slate-50"
                                }`}
                              >
                                <p className="text-[11px] font-extrabold text-slate-900">
                                  Publish (Portrait)
                                </p>
                                <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                                  Otomatis untuk Galeri &amp; Unduh HP
                                </p>
                              </button>

                              <button
                                type="button"
                                onClick={() => setPreviewVariant("print")}
                                className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                                  previewVariant === "print"
                                    ? "border-blue-900 bg-blue-50/80 ring-1 ring-blue-900/20"
                                    : "border-slate-200 bg-white hover:bg-slate-50"
                                }`}
                              >
                                <p className="text-[11px] font-extrabold text-slate-900">
                                  Print (A5)
                                </p>
                                <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                                  Otomatis untuk Cetak A5 / 2-up A4
                                </p>
                              </button>
                            </div>

                            {/* Kontrol QR Code Khusus Cetak A5 (Pojok Kiri Bawah + Atur Ukuran) */}
                            <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={showA5Qr}
                                    onChange={(e) => {
                                      setShowA5Qr(e.target.checked);
                                      setPreviewVariant("print");
                                    }}
                                    className="rounded accent-blue-900"
                                  />
                                  QR Pojok Kiri Bawah (Khusus A5)
                                </label>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                                    showA5Qr
                                      ? "bg-blue-900 text-white"
                                      : "bg-slate-200 text-slate-600"
                                  }`}
                                >
                                  {showA5Qr ? "TAMPIL" : "SEMBUNYI"}
                                </span>
                              </div>

                              {showA5Qr ? (
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                                    <span>Ukuran QR di Kertas A5</span>
                                    <span className="font-mono text-blue-900">
                                      {a5QrSizePercent}% (~
                                      {Math.round((148 * a5QrSizePercent) / 100)} mm)
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    min={MIN_A5_QR_SIZE_PERCENT}
                                    max={MAX_A5_QR_SIZE_PERCENT}
                                    step={1}
                                    value={a5QrSizePercent}
                                    onChange={(e) => {
                                      setA5QrSizePercent(Number(e.target.value));
                                      if (previewVariant !== "print") {
                                        setPreviewVariant("print");
                                      }
                                    }}
                                    className="w-full accent-blue-900 h-1.5"
                                  />
                                  <div className="grid grid-cols-3 gap-1">
                                    {[
                                      { label: "Kecil (12%)", val: 12 },
                                      { label: "Standar (16%)", val: 16 },
                                      { label: "Besar (22%)", val: 22 },
                                    ].map((opt) => (
                                      <button
                                        key={opt.val}
                                        type="button"
                                        onClick={() => {
                                          setA5QrSizePercent(opt.val);
                                          setPreviewVariant("print");
                                        }}
                                        className={`py-1 rounded-lg border text-[10px] font-bold transition cursor-pointer ${
                                          a5QrSizePercent === opt.val
                                            ? "border-blue-900 bg-blue-900 text-white"
                                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <p className="text-[10px] text-slate-500">
                                  QR disembunyikan — cetakan A5 tampil bersih tanpa barcode QR.
                                </p>
                              )}

                              {previewVariant === "publish" && (
                                <p className="text-[10px] text-emerald-800 font-semibold">
                                  Mode Publish Portrait selalu bersih tanpa QR (QR hanya dicetak di A5).
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Transform Controls (Kompak di samping Canvas) */}
                          <div className="space-y-2 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 mt-auto">
                            <div>
                              <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                                <span>Zoom Foto</span>
                                <span className="font-mono">{Math.round(transform.zoom * 100)}%</span>
                              </div>
                              <input
                                type="range"
                                min={0.8}
                                max={2}
                                step={0.05}
                                value={transform.zoom}
                                onChange={(e) =>
                                  setTransform((t) => ({
                                    ...t,
                                    zoom: Number(e.target.value),
                                  }))
                                }
                                className="w-full accent-blue-900 h-1.5"
                              />
                            </div>

                            <div>
                              <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                                <span>Geser Horizontal</span>
                                <span className="font-mono">{transform.offsetX}px</span>
                              </div>
                              <input
                                type="range"
                                min={-250}
                                max={250}
                                step={5}
                                value={transform.offsetX}
                                onChange={(e) =>
                                  setTransform((t) => ({
                                    ...t,
                                    offsetX: Number(e.target.value),
                                  }))
                                }
                                className="w-full accent-blue-900 h-1.5"
                              />
                            </div>

                            <div>
                              <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                                <span>Geser Vertikal</span>
                                <span className="font-mono">{transform.offsetY}px</span>
                              </div>
                              <input
                                type="range"
                                min={-250}
                                max={250}
                                step={5}
                                value={transform.offsetY}
                                onChange={(e) =>
                                  setTransform((t) => ({
                                    ...t,
                                    offsetY: Number(e.target.value),
                                  }))
                                }
                                className="w-full accent-blue-900 h-1.5"
                              />
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-[11px] font-semibold text-slate-600">
                                Rotasi ({transform.rotationDeg}°)
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTransform((t) => ({
                                      ...t,
                                      rotationDeg: (t.rotationDeg + 270) % 360,
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  -90°
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTransform((t) => ({
                                      ...t,
                                      rotationDeg: (t.rotationDeg + 90) % 360,
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                                >
                                  <RotateCw className="w-3 h-3" />
                                  +90°
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Bottom Action Bar: 1 Baris Sejajar (Tidak Menumpuk / Terpotong) */}
                      <div className="shrink-0 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={handleSaveTwibbon}
                          disabled={savingTwibbon || !loadedPhotoImg}
                          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer"
                        >
                          {savingTwibbon ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              Menyimpan...
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5" />
                              Publish Portrait
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleDownloadPrintA5}
                          disabled={downloadingPrintA5 || !loadedPhotoImg}
                          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {downloadingPrintA5 ? "Menyiapkan..." : "Unduh Print A5"}
                        </button>

                        <button
                          type="button"
                          onClick={() => setPrintModalOpen(true)}
                          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-blue-900 bg-blue-50 hover:bg-blue-100 text-blue-900 text-xs font-extrabold transition cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Cetak A5 / A4
                        </button>

                        {selectedPhoto.parentWhatsapp && (
                          <a
                            href={`https://wa.me/${selectedPhoto.parentWhatsapp}?text=${encodeURIComponent(
                              `Assalamu'alaikum. Foto Khitan Massal Yayasan Cahaya Teladan Al Fatih untuk ${
                                selectedPhoto.participantName ||
                                `#${selectedPhoto.queueCode}`
                              } (#${selectedPhoto.queueCode}) sudah siap! Buka di: ${buildParticipantQrUrl(
                                selectedPhoto
                              )}`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-extrabold transition"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Kirim Link Personal ke WA Orang Tua
                          </a>
                        )}
                      </div>
                    </>
                  )}
                </section>

                {/* Right Column: Active Session & Finishing Checklist */}
                <div className="lg:col-span-3 flex flex-col gap-3 lg:h-full lg:overflow-y-auto pr-0.5">
                  {/* Active Session Card (Compact) */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs space-y-2 shrink-0">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-slate-900">
                        Sesi Twibbon Aktif
                      </h3>
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    </div>

                    {activeSession && (
                      <div className="px-2.5 py-2 rounded-xl bg-blue-50/70 border border-blue-100">
                        <p className="text-xs font-extrabold text-blue-900 truncate">
                          {activeSession.name}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {activeSession.timeRange}
                        </p>
                      </div>
                    )}

                    <select
                      id="quick-session-select"
                      aria-label="Ganti Sesi Berjalan"
                      value={activeSession?.id || ""}
                      onChange={(e) => handleActivateSession(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                    >
                      {sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </section>

                  {/* Print & Finishing Status Card (Compact) */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs space-y-2.5 flex-1">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-slate-900">
                        Status Cetak &amp; Finishing
                      </h3>
                      {selectedPhoto && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_META[selectedPhoto.status].badgeClass
                            }`}
                        >
                          {STATUS_META[selectedPhoto.status].label}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 leading-snug">
                      Centang berurutan 1 → 2 → 3 untuk meja indoor:
                    </p>

                    {(() => {
                      const currentSteps = selectedPhoto
                        ? finishingByPhotoId[selectedPhoto.id] ?? {
                          printed: selectedPhoto.status === "SELESAI_CETAK",
                          cut: selectedPhoto.status === "SELESAI_CETAK",
                          packed: selectedPhoto.status === "SELESAI_CETAK",
                        }
                        : { printed: false, cut: false, packed: false };

                      const hasTwibbon =
                        selectedPhoto &&
                        selectedPhoto.status !== "MENUNGGU_TWIBBON";

                      const handleStepClick = async (
                        step: "printed" | "cut" | "packed"
                      ) => {
                        if (!selectedPhoto) return;
                        if (!hasTwibbon) {
                          showToast(
                            "error",
                            "Terapkan twibbon dulu sebelum mencentang tahap cetak."
                          );
                          return;
                        }

                        if (step === "printed") {
                          const nextPrinted = !currentSteps.printed;
                          updateFinishingForPhoto(selectedPhoto.id, {
                            printed: nextPrinted,
                            cut: nextPrinted ? currentSteps.cut : false,
                            packed: nextPrinted ? currentSteps.packed : false,
                          });
                          if (!nextPrinted && selectedPhoto.status === "SELESAI_CETAK") {
                            await handleUpdatePhoto(selectedPhoto.id, {
                              status: "SIAP_CETAK",
                            });
                          }
                        } else if (step === "cut") {
                          if (!currentSteps.printed) {
                            showToast(
                              "error",
                              "Selesaikan langkah 1 (Cetak JPG) terlebih dahulu."
                            );
                            return;
                          }
                          const nextCut = !currentSteps.cut;
                          updateFinishingForPhoto(selectedPhoto.id, {
                            ...currentSteps,
                            cut: nextCut,
                            packed: nextCut ? currentSteps.packed : false,
                          });
                          if (!nextCut && selectedPhoto.status === "SELESAI_CETAK") {
                            await handleUpdatePhoto(selectedPhoto.id, {
                              status: "SIAP_CETAK",
                            });
                          }
                        } else if (step === "packed") {
                          if (!currentSteps.cut) {
                            showToast(
                              "error",
                              "Selesaikan langkah 2 (Potong cutter + penggaris) terlebih dahulu."
                            );
                            return;
                          }
                          const nextPacked = !currentSteps.packed;
                          updateFinishingForPhoto(selectedPhoto.id, {
                            ...currentSteps,
                            packed: nextPacked,
                          });
                          if (nextPacked && selectedPhoto.status !== "SELESAI_CETAK") {
                            await handleUpdatePhoto(selectedPhoto.id, {
                              status: "SELESAI_CETAK",
                            });
                          } else if (
                            !nextPacked &&
                            selectedPhoto.status === "SELESAI_CETAK"
                          ) {
                            await handleUpdatePhoto(selectedPhoto.id, {
                              status: "SIAP_CETAK",
                            });
                          }
                        }
                      };

                      return (
                        <ol className="space-y-1.5">
                          <li>
                            <button
                              type="button"
                              disabled={!selectedPhoto || updatingStatus}
                              onClick={() => handleStepClick("printed")}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${currentSteps.printed
                                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                : "bg-slate-50 border-slate-200/70 text-slate-700 hover:bg-slate-100"
                                }`}
                            >
                              <span className="flex items-center gap-2 truncate">
                                <Printer
                                  className={`w-3.5 h-3.5 shrink-0 ${currentSteps.printed
                                    ? "text-emerald-700"
                                    : "text-blue-900"
                                    }`}
                                />
                                1. Cetak JPG
                              </span>
                              <span className="font-bold">
                                {currentSteps.printed ? "✓" : "○"}
                              </span>
                            </button>
                          </li>

                          <li>
                            <button
                              type="button"
                              disabled={
                                !selectedPhoto ||
                                !currentSteps.printed ||
                                updatingStatus
                              }
                              onClick={() => handleStepClick("cut")}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${currentSteps.cut
                                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                : "bg-slate-50 border-slate-200/70 text-slate-700 hover:bg-slate-100"
                                }`}
                            >
                              <span className="flex items-center gap-2 truncate">
                                <Scissors
                                  className={`w-3.5 h-3.5 shrink-0 ${currentSteps.cut
                                    ? "text-emerald-700"
                                    : "text-blue-900"
                                    }`}
                                />
                                2. Potong cutter
                              </span>
                              <span className="font-bold">
                                {currentSteps.cut ? "✓" : "○"}
                              </span>
                            </button>
                          </li>

                          <li>
                            <button
                              type="button"
                              disabled={
                                !selectedPhoto ||
                                !currentSteps.cut ||
                                updatingStatus
                              }
                              onClick={() => handleStepClick("packed")}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${currentSteps.packed
                                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                : "bg-slate-50 border-slate-200/70 text-slate-700 hover:bg-slate-100"
                                }`}
                            >
                              <span className="flex items-center gap-2 truncate">
                                <Ruler
                                  className={`w-3.5 h-3.5 shrink-0 ${currentSteps.packed
                                    ? "text-emerald-700"
                                    : "text-blue-900"
                                    }`}
                                />
                                3. Plastik klip
                              </span>
                              <span className="font-bold">
                                {currentSteps.packed ? "✓" : "○"}
                              </span>
                            </button>
                          </li>
                        </ol>
                      );
                    })()}

                    {selectedPhoto && (
                      <div className="pt-1.5 space-y-2">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={
                              updatingStatus ||
                              selectedPhoto.status === "MENUNGGU_TWIBBON" ||
                              selectedPhoto.status === "SIAP_CETAK"
                            }
                            onClick={() => {
                              updateFinishingForPhoto(selectedPhoto.id, {
                                printed: false,
                                cut: false,
                                packed: false,
                              });
                              void handleUpdatePhoto(selectedPhoto.id, {
                                status: "SIAP_CETAK",
                              });
                            }}
                            className="py-1.5 px-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold transition disabled:opacity-50 cursor-pointer truncate"
                          >
                            {selectedPhoto.status === "SIAP_CETAK"
                              ? "✓ Siap Cetak"
                              : "Siap Cetak"}
                          </button>

                          <button
                            type="button"
                            disabled={
                              updatingStatus ||
                              selectedPhoto.status === "MENUNGGU_TWIBBON" ||
                              selectedPhoto.status === "SELESAI_CETAK"
                            }
                            onClick={() => {
                              updateFinishingForPhoto(selectedPhoto.id, {
                                printed: true,
                                cut: true,
                                packed: true,
                              });
                              void handleUpdatePhoto(selectedPhoto.id, {
                                status: "SELESAI_CETAK",
                              });
                            }}
                            className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold transition disabled:opacity-50 cursor-pointer truncate"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            {selectedPhoto.status === "SELESAI_CETAK"
                              ? "Selesai ✓"
                              : "Selesai"}
                          </button>
                        </div>

                        <div className="pt-2 border-t border-slate-100 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-500">
                              Status Pengambilan:
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${selectedPhoto.isPickedUp
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                                }`}
                            >
                              {selectedPhoto.isPickedUp
                                ? "Sudah Diambil ✓"
                                : "Belum Diambil"}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={updatingStatus}
                            onClick={() =>
                              handleUpdatePhoto(selectedPhoto.id, {
                                isPickedUp: !selectedPhoto.isPickedUp,
                              })
                            }
                            className={`w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-[11px] font-bold transition cursor-pointer ${selectedPhoto.isPickedUp
                              ? "bg-slate-100 hover:bg-slate-200 text-slate-700"
                              : "bg-blue-900 hover:bg-blue-800 text-white"
                              }`}
                          >
                            {selectedPhoto.isPickedUp
                              ? "Batalkan Sudah Diambil"
                              : "Tandai Sudah Diambil"}
                          </button>
                        </div>

                        <div className="pt-2 border-t border-slate-100 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-500">
                              Status Galeri Publik:
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${selectedPhoto.isPublished
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-amber-50 text-amber-700 border border-amber-200"
                                }`}
                            >
                              {selectedPhoto.isPublished
                                ? "Sudah Tampil ✓"
                                : "Belum Tampil"}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={updatingStatus}
                            onClick={() =>
                              handleUpdatePhoto(selectedPhoto.id, {
                                isPublished: !selectedPhoto.isPublished,
                              })
                            }
                            className={`w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-[11px] font-bold transition cursor-pointer ${selectedPhoto.isPublished
                              ? "bg-slate-100 hover:bg-slate-200 text-slate-700"
                              : "bg-blue-900 hover:bg-blue-800 text-white"
                              }`}
                          >
                            {selectedPhoto.isPublished ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                                Sembunyikan dari Galeri Publik
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                Tampilkan ke Galeri Publik
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: RIWAYAT LENGKAP (DIFOTO -> TWIBBON -> CETAK -> PUBLIKASI) */}
          {activeTab === "history" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    Riwayat Lengkap Per Foto
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Pantau urutan status otomatis setiap file: Difoto → Twibbon →
                    Cetak → Publikasi.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start">
                  <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700">
                    Total {photos.length} file
                  </span>
                  <a
                    href="/api/admin/export-report"
                    download
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-2xs transition"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Export Laporan Excel
                  </a>
                  <button
                    type="button"
                    disabled={exportingZip || photos.length === 0}
                    onClick={() => void handleDownloadAllZip()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold shadow-2xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    {exportingZip
                      ? `Mengemas ZIP (${zipProgress})...`
                      : "Backup ZIP Foto HD"}
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                        <th className="py-3 px-4">Foto &amp; Nama</th>
                        <th className="py-3 px-4">1. Difoto</th>
                        <th className="py-3 px-4">2. Twibbon</th>
                        <th className="py-3 px-4">3. Cetak</th>
                        <th className="py-3 px-4">4. Publikasi</th>
                        <th className="py-3 px-4">5. Pengambilan</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {photos.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-10 text-center text-slate-400"
                          >
                            Belum ada riwayat foto.
                          </td>
                        </tr>
                      ) : (
                        (() => {
                          const folderMap = new Map<string, PhotoDto[]>();
                          for (const item of photos) {
                            const key = (item.participantName || item.queueCode)
                              .trim()
                              .replace(/\s+/g, " ")
                              .toLowerCase();
                            const list = folderMap.get(key) ?? [];
                            list.push(item);
                            folderMap.set(key, list);
                          }
                          return Array.from(folderMap.entries()).flatMap(
                            ([folderKey, folderPhotos]) => {
                              const allPublished = folderPhotos.every(
                                (fp) => fp.isPublished
                              );
                              const folderTitle =
                                folderPhotos[0]?.participantName ||
                                `Peserta #${folderPhotos[0]?.queueCode}`;
                              const rows = folderPhotos.map((p) => (
                                <tr key={p.id} className="hover:bg-slate-50/70">
                                  <td className="py-3 px-4">
                                    <div className="flex items-center gap-3">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={p.twibbonUrl || p.rawUrl}
                                        alt={`#${p.queueCode}`}
                                        className="w-10 h-12 rounded-lg object-cover bg-slate-100 shrink-0"
                                      />
                                      <div>
                                        <p className="font-mono font-extrabold text-slate-900">
                                          #{p.queueCode}.JPG
                                        </p>
                                        <p className="text-[11px] font-semibold text-emerald-700">
                                          {p.participantName || "Tanpa Nama"}
                                        </p>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3 px-4">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[11px] whitespace-nowrap">
                                      ✓ {formatWibDateTimeShort(p.capturedAt)}
                                    </span>
                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                      {p.capturedBy || "Panitia"}
                                    </p>
                                  </td>
                                  <td className="py-3 px-4">
                                    {p.twibbonAppliedAt || p.twibbonUrl ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[11px]">
                                        ✓{" "}
                                        {p.twibbonAppliedAt
                                          ? formatWibDateTimeShort(
                                              p.twibbonAppliedAt
                                            )
                                          : "Selesai"}
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold text-[11px]">
                                        Menunggu
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4">
                                    {p.status === "SELESAI_CETAK" ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[11px]">
                                        ✓{" "}
                                        {p.printedAt
                                          ? formatWibDateTimeShort(p.printedAt)
                                          : "Dicetak"}
                                      </span>
                                    ) : p.status === "SIAP_CETAK" ? (
                                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 font-bold text-[11px]">
                                        Siap Cetak
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 text-[11px]">
                                        Belum
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdatePhoto(p.id, {
                                          isPublished: !p.isPublished,
                                        })
                                      }
                                      title="Klik untuk ubah status publikasi foto ini"
                                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-[11px] cursor-pointer transition border ${
                                        p.isPublished
                                          ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200"
                                          : "bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200"
                                      }`}
                                    >
                                      {p.isPublished ? "✓ Publik" : "Privat"}
                                    </button>
                                  </td>
                                  <td className="py-3 px-4">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdatePhoto(p.id, {
                                          isPickedUp: !p.isPickedUp,
                                        })
                                      }
                                      className={`px-2 py-0.5 rounded-full font-bold text-[11px] cursor-pointer transition ${p.isPickedUp
                                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                                  }`}
                              >
                                {p.isPickedUp
                                  ? `✓ Diambil${p.pickedUpAt ? ` (${formatWibDateTimeShort(p.pickedUpAt)})` : ""}`
                                  : "Belum Diambil"}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedPhotoId(p.id);
                                    setActiveTab("queue");
                                  }}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                                >
                                  Buka
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeletePhoto(p.id, p.queueCode)
                                  }
                                  title="Hapus"
                                  className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                              ));
                              if (folderPhotos.length <= 1) return rows;
                              return [
                                <tr
                                  key={`folder-${folderKey}`}
                                  className="bg-slate-50/90 border-t-2 border-slate-200"
                                >
                                  <td colSpan={4} className="py-2 px-4">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-extrabold text-slate-900">
                                        Folder: {folderTitle}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                                        {folderPhotos.length} Foto
                                      </span>
                                    </div>
                                  </td>
                                  <td colSpan={3} className="py-2 px-4 text-right">
                                    <div className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextVal = !allPublished;
                                          void Promise.all(
                                            folderPhotos.map((fp) =>
                                              handleUpdatePhoto(fp.id, {
                                                isPublished: nextVal,
                                              })
                                            )
                                          );
                                        }}
                                        className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                                          allPublished
                                            ? "bg-white hover:bg-amber-50 text-amber-800 border-amber-200"
                                            : "bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-700"
                                        }`}
                                      >
                                        {allPublished
                                          ? `Sembunyikan Folder (${folderPhotos.length})`
                                          : `Publikasikan Folder (${folderPhotos.length})`}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          if (
                                            !confirm(
                                              `Yakin hapus seluruh folder "${folderTitle}" (${folderPhotos.length} foto)? Tindakan ini tidak bisa dibatalkan.`
                                            )
                                          ) {
                                            return;
                                          }
                                          for (const fp of folderPhotos) {
                                            await fetch(
                                              `/api/photos/${encodeURIComponent(fp.id)}`,
                                              { method: "DELETE" }
                                            );
                                          }
                                          setPhotos((prev) =>
                                            prev.filter(
                                              (item) =>
                                                !folderPhotos.some(
                                                  (fp) => fp.id === item.id
                                                )
                                            )
                                          );
                                        }}
                                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-extrabold transition cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Hapus Folder</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>,
                                ...rows,
                              ];
                            }
                          );
                        })()
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: LOG AKTIVITAS & KUNJUNGAN */}
          {activeTab === "payments" && (
            <div className="space-y-4">
              <AdminPaymentsPanel photos={photos} />
            </div>
          )}

          {activeTab === "social" && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                      <MessageCircle className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-950">
                        Kelola Medsos (Komentar &amp; Suka)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Pantau doa, komentar pengunjung, total suka, hapus spam, atau blokir IP
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchAdminComments()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh</span>
                  </button>
                </div>

                {/* 3 Kartu Ringkasan Medsos */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3.5">
                    <p className="text-[11px] font-bold text-emerald-800">
                      Total Komentar
                    </p>
                    <p className="text-xl font-extrabold text-emerald-950 mt-1 tabular-nums">
                      {adminComments.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-rose-50/80 border border-rose-200 p-3.5">
                    <p className="text-[11px] font-bold text-rose-800">
                      Total Suka (Like)
                    </p>
                    <p className="text-xl font-extrabold text-rose-950 mt-1 tabular-nums">
                      {photos.reduce((sum, p) => sum + (p.likeCount ?? 0), 0)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <p className="text-[11px] font-bold text-slate-600">
                      IP Terblokir
                    </p>
                    <p className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
                      {blockedIps.length}
                    </p>
                  </div>
                </div>

                {/* Daftar Komentar Publik */}
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {adminComments.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 font-medium">
                      Belum ada komentar pengunjung.
                    </div>
                  ) : (
                    adminComments.map((c) => (
                      <div
                        key={c.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-extrabold text-slate-900">
                              {c.visitorName}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                              #{c.queueCode} • {c.participantName || "Peserta"}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              IP: {c.ipAddress}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 break-words">
                            {c.content}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {formatWibDateTimeShort(c.createdAt)} WIB
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {c.ipAddress && c.ipAddress !== "-" && (
                            <button
                              type="button"
                              onClick={() => void handleBlockIp(c.ipAddress)}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-bold cursor-pointer"
                            >
                              Blokir IP
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerateDeleteComment(c.photoId, c.id)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-bold transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === "security" && (
            <div className="space-y-4">
              <AdminIpMonitorPanel />
            </div>
          )}

          {activeTab === "activity" && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    Log Aktivitas &amp; Kunjungan Web
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Rekam jejak otomatis seluruh aktivitas petugas, kunjungan
                    pengunjung (+1), serta IP perangkat / WiFi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void fetchActivityLogs();
                    void fetchBlockedIps();
                    void fetchAdminComments();
                  }}
                  disabled={loadingLogs || loadingModeration}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 self-start cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingLogs || loadingModeration ? "animate-spin" : ""}`}
                  />
                  Refresh Log
                </button>
              </div>

              {/* Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Kunjungan Landing Page</span>
                    <Users className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-2xl font-extrabold text-emerald-800 mt-1 tabular-nums">
                    {totalVisits}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Perangkat unik: <span className="font-bold text-slate-600">{uniqueVisitors} IP</span>
                  </p>
                </div>

                <div className="bg-white border border-amber-200/90 rounded-2xl p-4 shadow-2xs">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
                    <span>Kunjungan Halaman Umum</span>
                    <Sparkles className="w-4 h-4 text-amber-600" />
                  </div>
                  <p className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">
                    {umumVisits}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Perangkat unik: <span className="font-bold text-slate-700">{umumUniqueVisitors} IP</span>
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs sm:col-span-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>IP WiFi / Jaringan Lokal Server</span>
                    <Wifi className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="font-mono text-sm font-extrabold text-blue-900 mt-1.5 break-all">
                    {serverWifiIps.length > 0
                      ? serverWifiIps.map((ip) => `${ip}:3000`).join("  •  ")
                      : "https://adverta-khitan.vercel.app"}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {serverWifiIps.length > 0
                      ? "Alamat WiFi lokal untuk perangkat dalam 1 jaringan"
                      : "Server online aktif di Vercel Cloud"}
                  </p>
                </div>
              </div>

              {/* Line Chart Statistics */}
            <ActivityLineChart data={hourlyStats} />

            {/* Category Filter Pills */}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { key: "ALL", label: "Semua Aktivitas" },
                    { key: "SOCIAL", label: "Like, Komen & Share" },
                    { key: "VISIT", label: "Kunjungan Landing Page" },
                    { key: "UMUM_VISIT", label: "Kunjungan Halaman Umum" },
                    { key: "PHOTO", label: "Foto & Twibbon" },
                    { key: "PRINT", label: "Cetak & Pengambilan" },
                    { key: "AUTH", label: "Login Petugas" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => {
                      setActivityCategory(c.key);
                      void fetchActivityLogs(c.key);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${activityCategory === c.key
                      ? "bg-blue-900 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {/* Activity Log Table */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                        <th className="py-3 px-4">Waktu</th>
                        <th className="py-3 px-4">Aksi</th>
                        <th className="py-3 px-4">Pelaku</th>
                        <th className="py-3 px-4">Detail</th>
                        <th className="py-3 px-4">IP WiFi / Perangkat</th>
                        <th className="py-3 px-4">Perangkat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {activityLogs.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-10 text-center text-slate-400"
                          >
                            Belum ada log aktivitas tercatat.
                          </td>
                        </tr>
                      ) : (
                        activityLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {formatWibDateTimeShort(log.createdAt)} WIB
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  log.category === "UMUM_VISIT" ||
                                  (log.category === "VISIT" &&
                                    log.targetCode === "UMUM")
                                    ? "bg-orange-50 border-orange-200 text-orange-800"
                                    : log.category === "VISIT"
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                      : log.category === "SOCIAL"
                                        ? "bg-rose-50 border-rose-200 text-rose-800"
                                        : log.category === "PRINT"
                                        ? "bg-blue-50 border-blue-200 text-blue-800"
                                        : log.category === "AUTH"
                                          ? "bg-amber-50 border-amber-200 text-amber-800"
                                          : "bg-slate-100 border-slate-200 text-slate-700"
                                }`}
                              >
                                {log.action}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <p className="font-bold text-slate-900">
                                {log.actor}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {log.role}
                              </p>
                            </td>
                            <td className="py-2.5 px-4 text-slate-700 max-w-xs">
                              {log.detail}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-blue-900 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span>{log.ipAddress}</span>
                                {isBlockableIp(log.ipAddress) &&
                                  (blockedIpSet.has(log.ipAddress) ? (
                                    <button
                                      type="button"
                                      disabled={busyIp === log.ipAddress}
                                      onClick={() =>
                                        void handleUnblockIp(log.ipAddress)
                                      }
                                      className="font-sans inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[10px] font-bold text-emerald-800 cursor-pointer disabled:opacity-50"
                                    >
                                      Buka
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busyIp === log.ipAddress}
                                      onClick={() =>
                                        void handleBlockIp(
                                          log.ipAddress,
                                          `Log: ${log.action}`
                                        )
                                      }
                                      className="font-sans inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[10px] font-bold text-rose-700 cursor-pointer disabled:opacity-50"
                                    >
                                      <Ban className="w-2.5 h-2.5" />
                                      Blokir
                                    </button>
                                  ))}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                              {log.deviceInfo}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: KELOLA ANGGOTA & PEMBAGIAN TUGAS */}
          {activeTab === "users" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Kelola Anggota Panitia &amp; Pembagian Tugas
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Tambahkan anggota panitia menggunakan nomor telepon &amp;
                  password, lalu tentukan tugasnya (Foto Outdoor atau Pengambilan
                  Foto).
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Daftar Anggota */}
                <div className="lg:col-span-7 space-y-3">
                  {staffList.map((member) => {
                    const isResettingThis = resetPwMemberId === member.id;
                    return (
                      <div
                        key={member.id}
                        className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-extrabold text-slate-900 truncate">
                                {member.name}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${member.role === "ADMIN"
                                  ? "bg-blue-50 border-blue-200 text-blue-900"
                                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
                                  }`}
                              >
                                {member.role}
                              </span>
                            </div>
                            <p className="font-mono text-xs text-slate-500 mt-0.5">
                              Login: {member.phone || member.username}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {member.role === "PANITIA" && (
                              <select
                                value={member.panitiaJob}
                                onChange={(e) =>
                                  handleUpdateMemberJob(
                                    member.id,
                                    e.target.value as "CAPTURE" | "PICKUP" | "ALL" | "NONE"
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800"
                              >
                                <option value="CAPTURE">Tugas: Foto Outdoor</option>
                                <option value="PICKUP">
                                  Tugas: Pengambilan Foto
                                </option>
                                <option value="ALL">Tugas: Semua (Foto &amp; Ambil)</option>
                                <option value="NONE">Tanpa Tugas (Nonaktif)</option>
                              </select>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                if (isResettingThis) {
                                  setResetPwMemberId(null);
                                  setResetPwValue("");
                                } else {
                                  setResetPwMemberId(member.id);
                                  setResetPwValue("");
                                  setShowResetPw(true);
                                }
                              }}
                              title="Isi Ulang Password"
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                                isResettingThis
                                  ? "bg-blue-900 border-blue-900 text-white"
                                  : "bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100"
                              }`}
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              Isi Ulang PW
                            </button>

                            {member.role !== "ADMIN" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteMember(member.id, member.name)
                                }
                                title="Hapus Anggota"
                                className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isResettingThis && (
                          <form
                            onSubmit={(e) =>
                              void handleResetMemberPassword(
                                e,
                                member.id,
                                member.name
                              )
                            }
                            className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                          >
                            <div className="relative flex-1">
                              <input
                                type={showResetPw ? "text" : "password"}
                                required
                                minLength={6}
                                maxLength={20}
                                value={resetPwValue}
                                onChange={(e) =>
                                  setResetPwValue(
                                    e.target.value
                                      .replace(/[<>]/g, "")
                                      .slice(0, 20)
                                  )
                                }
                                placeholder="Masukkan password baru (6–20 karakter)..."
                                className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-blue-900 focus:outline-none text-xs font-semibold text-slate-900"
                              />
                              <button
                                type="button"
                                onClick={() => setShowResetPw((v) => !v)}
                                aria-label="Tampilkan atau sembunyikan password"
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                {showResetPw ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const num = Math.floor(
                                    1000 + Math.random() * 9000
                                  );
                                  setResetPwValue(`alfatih${num}`);
                                  setShowResetPw(true);
                                }}
                                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                              >
                                Acak
                              </button>
                              <button
                                type="submit"
                                disabled={savingResetPw}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                              >
                                <Save className="w-3.5 h-3.5" />
                                {savingResetPw ? "Menyimpan..." : "Simpan PW"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetPwMemberId(null);
                                  setResetPwValue("");
                                }}
                                className="px-2.5 py-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 text-xs font-bold cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Form Tambah Anggota */}
                <form
                  onSubmit={handleCreateMember}
                  className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
                >
                  <div className="flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-blue-900" />
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Tambah Anggota Panitia / Admin
                    </h3>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nama Lengkap / Panggilan
                    </label>
                    <input
                      type="text"
                      required
                      value={newMemberName}
                      onChange={(e) => setNewMemberName(e.target.value)}
                      placeholder="Contoh: Mas Budi (Outdoor)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      No. Telepon (Maksimal 15 angka • Dipakai Login)
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={15}
                      value={newMemberPhone}
                      onChange={(e) =>
                        setNewMemberPhone(
                          e.target.value.replace(/\D/g, "").slice(0, 15)
                        )
                      }
                      placeholder="Contoh: 081234567890"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Password (6–20 karakter, tanpa HTML/PHP)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={6}
                      maxLength={20}
                      value={newMemberPassword}
                      onChange={(e) =>
                        setNewMemberPassword(
                          e.target.value.replace(/[<>]/g, "").slice(0, 20)
                        )
                      }
                      placeholder="Buat password anggota (maks 20 karakter)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Peran Akun
                      </label>
                      <select
                        value={newMemberRole}
                        onChange={(e) =>
                          setNewMemberRole(e.target.value as "PANITIA" | "ADMIN")
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                      >
                        <option value="PANITIA">PANITIA</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    </div>

                    {newMemberRole === "PANITIA" && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Pembagian Tugas
                        </label>
                        <select
                          value={newMemberJob}
                          onChange={(e) =>
                            setNewMemberJob(
                              e.target.value as "CAPTURE" | "PICKUP" | "ALL" | "NONE"
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                        >
                          <option value="CAPTURE">Foto Outdoor</option>
                          <option value="PICKUP">Pengambilan Foto</option>
                          <option value="ALL">Semua Tugas</option>
                          <option value="NONE">Tanpa Tugas (Nonaktif)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={creatingMember}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                  >
                    {creatingMember ? "Menyimpan..." : "Buat Akun Anggota"}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 3: SESI TWIBBON */}
          {activeTab === "sessions" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Manajemen Sesi Twibbon
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Atur sesi acara 26 Desember 2026 dan frame twibbon aktif.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-7 space-y-3">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className={`bg-white border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${s.isActive
                        ? "border-blue-900 ring-2 ring-blue-900/10"
                        : "border-slate-200"
                        }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-slate-400">
                            {s.code}
                          </span>
                          {s.isActive && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                              AKTIF SEKARANG
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-extrabold text-slate-900 mt-0.5">
                          {s.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {s.timeRange} •{" "}
                          {s.frameUrl
                            ? "Frame Custom PNG"
                            : "Twibbon Resmi (Publish Portrait + Print A5)"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer transition">
                          <Upload className="w-3.5 h-3.5" />
                          Upload PNG
                          <input
                            type="file"
                            accept="image/png"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleUploadCustomFrame(s.id, file);
                              e.target.value = "";
                            }}
                            className="hidden"
                          />
                        </label>

                        {!s.isActive && (
                          <button
                            type="button"
                            onClick={() => handleActivateSession(s.id)}
                            className="px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold transition cursor-pointer"
                          >
                            Jadikan Aktif
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Create New Session */}
                <form
                  onSubmit={handleCreateSession}
                  className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
                >
                  <div className="flex items-center gap-2">
                    <Plus className="w-4 h-4 text-blue-900" />
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Tambah Sesi Twibbon Baru
                    </h3>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Kode Sesi
                    </label>
                    <input
                      type="text"
                      required
                      value={newSessionCode}
                      onChange={(e) => setNewSessionCode(e.target.value)}
                      placeholder="SESI-4"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nama Lengkap Sesi
                    </label>
                    <input
                      type="text"
                      required
                      value={newSessionName}
                      onChange={(e) => setNewSessionName(e.target.value)}
                      placeholder="Sesi 4 — After Party"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Label Singkat
                      </label>
                      <input
                        type="text"
                        required
                        value={newSessionShort}
                        onChange={(e) => setNewSessionShort(e.target.value)}
                        placeholder="Sesi 4: Party"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Jam Acara
                      </label>
                      <input
                        type="text"
                        required
                        value={newSessionTime}
                        onChange={(e) => setNewSessionTime(e.target.value)}
                        placeholder="21:30 - 23:00 WIB"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-800 font-semibold">
                    Frame bawaan otomatis menggunakan 2 Twibbon Resmi: <strong>Portrait</strong> untuk Publish &amp; <strong>A5</strong> untuk Print.
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      URL PNG Twibbon Transparan (Opsional)
                    </label>
                    <input
                      type="url"
                      value={newSessionFrameUrl}
                      onChange={(e) => setNewSessionFrameUrl(e.target.value)}
                      placeholder="https://res.cloudinary.com/.../frame.png"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={creatingSession}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                  >
                    {creatingSession ? "Menyimpan..." : "Buat Sesi Twibbon"}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 3: GALERI PUBLIK */}
          {activeTab === "gallery" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    Kontrol Publikasi Galeri
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Tentukan foto JPG mana saja yang tampil di halaman pengunjung
                    publik (otomatis memakai Twibbon Portrait resmi).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/api/admin/export-report"
                    download
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-2xs transition"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                    Export Excel
                  </a>
                  <button
                    type="button"
                    disabled={exportingZip || photos.length === 0}
                    onClick={() => void handleDownloadAllZip()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    {exportingZip
                      ? `ZIP (${zipProgress})...`
                      : "Backup ZIP HD"}
                  </button>
                  <button
                    type="button"
                    disabled={batchUpdatingTwibbon || photos.length === 0}
                    onClick={() => void handleBatchReapplyPublishTwibbon()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${batchUpdatingTwibbon ? "animate-spin" : ""}`}
                    />
                    {batchUpdatingTwibbon
                      ? `Memperbarui ${batchProgress}...`
                      : `Terapkan Twibbon Portrait ke Semua (${photos.length})`}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {(() => {
                  const map = new Map<string, PhotoDto[]>();
                  for (const item of photos) {
                    const key = (item.participantName || item.queueCode)
                      .trim()
                      .replace(/\s+/g, " ")
                      .toLowerCase();
                    const list = map.get(key) ?? [];
                    if (list.length < 5) list.push(item);
                    map.set(key, list);
                  }
                  return Array.from(map.entries());
                })().map(([groupKey, groupPhotos]) => {
                  const slideIdx = Math.min(
                    adminAlbumSlideMap[groupKey] ?? 0,
                    groupPhotos.length - 1
                  );
                  const photo = groupPhotos[slideIdx] ?? groupPhotos[0];
                  return (
                  <div
                    key={groupKey}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs flex flex-col"
                  >
                    <div className="relative aspect-[639/1011] bg-slate-100 overflow-hidden">
                      <div
                        id={`admin-album-${groupKey}`}
                        onScroll={(e) => {
                          if (groupPhotos.length <= 1) return;
                          const el = e.currentTarget;
                          const nextIdx = Math.round(
                            el.scrollLeft / Math.max(1, el.clientWidth)
                          );
                          if (nextIdx !== slideIdx) {
                            setAdminAlbumSlideMap((prev) => ({
                              ...prev,
                              [groupKey]: Math.max(
                                0,
                                Math.min(groupPhotos.length - 1, nextIdx)
                              ),
                            }));
                          }
                        }}
                        className="flex h-full w-full overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                      >
                        {groupPhotos.map((gp) => (
                          <div key={gp.id} className="w-full h-full shrink-0 snap-center">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={gp.twibbonUrl || gp.rawUrl}
                              alt={`#${gp.queueCode}`}
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                              className="w-full h-full object-cover select-none"
                            />
                          </div>
                        ))}
                      </div>
                      <span
                        className={`pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold border ${photo.isPublished
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-slate-900/75 border-slate-700 text-white"
                          }`}
                      >
                        {photo.isPublished ? "Publik" : "Privat"}
                      </span>
                      {groupPhotos.length > 1 && (
                        <>
                          <span className="pointer-events-none absolute top-2 right-2 px-2 py-0.5 rounded-full bg-slate-950/75 text-white text-[10px] font-extrabold">
                            {slideIdx + 1} / {groupPhotos.length} Foto
                          </span>
                          <button
                            type="button"
                            aria-label="Foto sebelumnya"
                            onClick={() => {
                              const track = document.getElementById(
                                `admin-album-${groupKey}`
                              );
                              const targetIdx =
                                (slideIdx - 1 + groupPhotos.length) %
                                groupPhotos.length;
                              if (track) {
                                track.scrollTo({
                                  left: targetIdx * track.clientWidth,
                                  behavior: "smooth",
                                });
                              } else {
                                setAdminAlbumSlideMap((prev) => ({
                                  ...prev,
                                  [groupKey]: targetIdx,
                                }));
                              }
                            }}
                            className="absolute left-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-950/70 hover:bg-slate-950 text-white flex items-center justify-center text-xs font-extrabold cursor-pointer"
                          >
                            ‹
                          </button>
                          <button
                            type="button"
                            aria-label="Foto berikutnya"
                            onClick={() => {
                              const track = document.getElementById(
                                `admin-album-${groupKey}`
                              );
                              const targetIdx =
                                (slideIdx + 1) % groupPhotos.length;
                              if (track) {
                                track.scrollTo({
                                  left: targetIdx * track.clientWidth,
                                  behavior: "smooth",
                                });
                              } else {
                                setAdminAlbumSlideMap((prev) => ({
                                  ...prev,
                                  [groupKey]: targetIdx,
                                }));
                              }
                            }}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-950/70 hover:bg-slate-950 text-white flex items-center justify-center text-xs font-extrabold cursor-pointer"
                          >
                            ›
                          </button>
                        </>
                      )}
                    </div>

                    <div className="p-3 space-y-2">
                      <div>
                        <p className="text-xs font-extrabold text-slate-950 truncate">
                          {photo.participantName || `Peserta #${photo.queueCode}`}
                        </p>
                        <div className="flex items-center justify-between mt-0.5">
                          <span className="text-[11px] font-mono font-bold text-slate-500">
                            #{photo.queueCode}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {formatWibDateTimeShort(photo.capturedAt)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdatePhoto(photo.id, {
                              isPublished: !photo.isPublished,
                            })
                          }
                          className="flex-1 py-1.5 px-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          {photo.isPublished ? "Sembunyikan" : "Publikasikan"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDeletePhoto(photo.id, photo.queueCode)
                          }
                          title="Hapus Foto"
                          className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB PENDAFTARAN UMUM */}
          {activeTab === "umum" && (
            <div className="max-w-4xl mx-auto space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    Kontrol Pendaftaran Umum (Khitan Massal)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Buka/tutup pendaftaran kapan saja, atur jumlah peserta terdaftar,
                    kontak WhatsApp Admin 1 &amp; 2, dan pantau kunjungan halaman umum.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchUmumStats()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Statistik
                </button>
              </div>

              {/* Kartu Ringkasan Real-Time */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500">
                      Status Pendaftaran
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                        umumIsOpen && umumRegisteredCount < umumQuota
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-rose-50 border-rose-200 text-rose-700"
                      }`}
                    >
                      {umumIsOpen && umumRegisteredCount < umumQuota
                        ? "DIBUKA"
                        : umumRegisteredCount >= umumQuota
                          ? "KUOTA PENUH"
                          : "DITUTUP"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={savingUmum}
                    onClick={() =>
                      void saveUmumPatch(
                        { umumIsOpen: !umumIsOpen },
                        !umumIsOpen
                          ? "Pendaftaran Umum berhasil DIBUKA!"
                          : "Pendaftaran Umum berhasil DITUTUP!"
                      )
                    }
                    className={`w-full py-2.5 px-3.5 rounded-xl text-xs font-extrabold text-white transition cursor-pointer disabled:opacity-50 ${
                      umumIsOpen
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-emerald-700 hover:bg-emerald-800"
                    }`}
                  >
                    {umumIsOpen
                      ? "Tutup Pendaftaran Sekarang"
                      : "Buka Pendaftaran Sekarang"}
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                    <span>Peserta Terdaftar</span>
                    <span className="font-mono text-emerald-700">
                      {Math.min(
                        100,
                        Math.round(
                          (umumRegisteredCount / Math.max(1, umumQuota)) * 100
                        )
                      )}
                      %
                    </span>
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
                    {umumRegisteredCount}{" "}
                    <span className="text-sm font-semibold text-slate-400">
                      / {umumQuota}
                    </span>
                  </p>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        umumRegisteredCount >= umumQuota
                          ? "bg-rose-600"
                          : umumQuota - umumRegisteredCount <= 20
                            ? "bg-amber-500"
                            : "bg-emerald-600"
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (umumRegisteredCount / Math.max(1, umumQuota)) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Sisa{" "}
                    <span className="font-extrabold text-slate-800">
                      {Math.max(0, umumQuota - umumRegisteredCount)}
                    </span>{" "}
                    kuota lagi sebelum penuh
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                    <span>Kunjungan Halaman Umum</span>
                    <Activity className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
                    {umumVisits}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Pengunjung unik:{" "}
                    <span className="font-bold text-slate-800">
                      {umumUniqueVisitors} perangkat
                    </span>
                  </p>
                  <p className="text-[10px] text-emerald-700 font-semibold">
                    Otomatis naik tiap ada orang buka halaman umum
                  </p>
                </div>
              </div>

              {/* Panel Kontrol Cepat Jumlah Terdaftar */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Atur Jumlah Peserta Terdaftar Secara Cepat
                    </h3>
                    <p className="text-xs text-slate-500">
                      Klik tombol cepat langsung tersimpan real-time ke halaman umum.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {[-5, -1, 1, 5].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        disabled={savingUmum}
                        onClick={() => {
                          const next = Math.max(
                            0,
                            Math.min(umumQuota, umumRegisteredCount + delta)
                          );
                          setUmumRegisteredCount(next);
                          void saveUmumPatch(
                            { umumRegisteredCount: next },
                            `Terdaftar diperbarui menjadi ${next} / ${umumQuota} peserta!`
                          );
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer disabled:opacity-50 ${
                          delta > 0
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </button>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveUmumPatch({
                      umumIsOpen,
                      umumRegisteredCount,
                      umumQuota,
                      umumAdmin1Name,
                      umumAdmin1Phone,
                      umumAdmin2Name,
                      umumAdmin2Phone,
                      umumClosedMessage,
                    });
                  }}
                  className="space-y-4 pt-3 border-t border-slate-100"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Jumlah Peserta Terdaftar Saat Ini
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        value={umumRegisteredCount}
                        onChange={(e) =>
                          setUmumRegisteredCount(
                            Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0)
                          )
                        }
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Total Kuota Maksimal (Default 150)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={umumQuota}
                        onChange={(e) =>
                          setUmumQuota(
                            Math.max(1, Number.parseInt(e.target.value || "150", 10) || 150)
                          )
                        }
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <p className="text-xs font-extrabold text-slate-800">
                        Admin Pendaftaran 1 (WhatsApp)
                      </p>
                      <input
                        type="text"
                        maxLength={40}
                        value={umumAdmin1Name}
                        onChange={(e) => setUmumAdmin1Name(e.target.value)}
                        placeholder="Contoh: Bu Tia"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                      />
                      <input
                        type="tel"
                        maxLength={15}
                        value={umumAdmin1Phone}
                        onChange={(e) =>
                          setUmumAdmin1Phone(e.target.value.replace(/\D/g, "").slice(0, 15))
                        }
                        placeholder="Contoh: 6283111659962"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                      />
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <p className="text-xs font-extrabold text-slate-800">
                        Admin Pendaftaran 2 (WhatsApp)
                      </p>
                      <input
                        type="text"
                        maxLength={40}
                        value={umumAdmin2Name}
                        onChange={(e) => setUmumAdmin2Name(e.target.value)}
                        placeholder="Contoh: Bu Laila"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                      />
                      <input
                        type="tel"
                        maxLength={15}
                        value={umumAdmin2Phone}
                        onChange={(e) =>
                          setUmumAdmin2Phone(e.target.value.replace(/\D/g, "").slice(0, 15))
                        }
                        placeholder="Contoh: 6281336946176"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Pesan Saat Pendaftaran Ditutup
                    </label>
                    <textarea
                      rows={2}
                      maxLength={240}
                      value={umumClosedMessage}
                      onChange={(e) => setUmumClosedMessage(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-900"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingUmum}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {savingUmum
                      ? "Menyimpan..."
                      : "Simpan Pengaturan Pendaftaran Umum"}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB: HARGA FOTO & QRIS */}
          {activeTab === "pricing" && (
            <div className="max-w-4xl mx-auto space-y-5">
              {/* Harga Khusus Per Album / Per Foto */}
              <AdminCustomPricePanel photos={photos} />

              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Pengaturan Harga Unduh Foto HD (QRIS)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Atur tarif unduh foto HD tanpa watermark untuk pengunjung
                      publik. Perubahan langsung aktif real-time.
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold shrink-0">
                    {getEffectivePhotoPrice({
                      photoPrice: savedPhotoPrice,
                      freeUntilEnabled: savedFreeUntilEnabled,
                      freeUntilAt: savedFreeUntilAt,
                    }) === 0
                      ? savedFreeUntilEnabled &&
                        savedPhotoPrice > 0 &&
                        isFreeWindowActive({
                          freeUntilEnabled: savedFreeUntilEnabled,
                          freeUntilAt: savedFreeUntilAt,
                        })
                        ? `Gratis s.d. ${formatWibDateTime(savedFreeUntilAt)}`
                        : "Gratis (Rp 0)"
                      : formatRupiah(savedPhotoPrice)}
                  </span>
                </div>

                {/* Kotak Status Masa Gratis Hari-H */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">
                          Jadwal Masa Unduh Gratis (Hari-H → Berbayar Otomatis)
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Aktifkan agar unduhan foto HD gratis selama acara, lalu
                          otomatis berubah berbayar QRIS tepat setelah batas jam
                          yang ditentukan (bisa diubah kapan saja).
                        </p>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 pt-0.5">
                      <input
                        type="checkbox"
                        checked={freeUntilEnabledInput}
                        onChange={(e) =>
                          setFreeUntilEnabledInput(e.target.checked)
                        }
                        className="w-4 h-4 rounded accent-emerald-700 cursor-pointer"
                      />
                      <span className="text-xs font-bold text-slate-800">
                        {freeUntilEnabledInput ? "Aktif" : "Nonaktif"}
                      </span>
                    </label>
                  </div>

                  {freeUntilEnabledInput && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-200/80">
                      <div>
                        <label
                          htmlFor="admin-free-until"
                          className="block text-[11px] font-bold text-slate-700 mb-1"
                        >
                          Batas Akhir Gratis (Waktu WIB — setelah jam ini otomatis berbayar QRIS)
                        </label>
                        <input
                          id="admin-free-until"
                          type="datetime-local"
                          value={freeUntilLocalInput}
                          onChange={(e) =>
                            setFreeUntilLocalInput(e.target.value)
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setFreeUntilEnabledInput(true);
                            setFreeUntilLocalInput(
                              isoToWibDatetimeLocal(DEFAULT_FREE_UNTIL_ISO)
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-[11px] font-bold text-slate-700 cursor-pointer transition"
                        >
                          Hari-H: 26 Des 2026, 17:00 WIB
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const plus2Min = new Date(
                              Date.now() + 2 * 60 * 1000
                            ).toISOString();
                            setFreeUntilEnabledInput(true);
                            setFreeUntilLocalInput(
                              isoToWibDatetimeLocal(plus2Min)
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-[11px] font-bold text-slate-700 cursor-pointer transition"
                        >
                          Tes: Gratis 2 Menit dari Sekarang
                        </button>
                        <button
                          type="button"
                          onClick={() => setFreeUntilEnabledInput(false)}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-[11px] font-bold text-rose-700 cursor-pointer transition"
                        >
                          Matikan Gratis (Berbayar Sekarang)
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Preset Harga Cepat */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">
                    Pilih Cepat Tarif Foto:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[0, 5000, 10000, 15000, 20000, 25000].map((preset) => {
                      const active = Number(photoPriceInput) === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setPhotoPriceInput(String(preset))}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            active
                              ? "bg-blue-900 text-white border-blue-900 shadow-xs"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {preset === 0
                            ? "Gratis (Rp 0)"
                            : formatRupiah(preset)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Input Nominal Custom */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const parsedPrice = Number.parseInt(
                      photoPriceInput.replace(/\D/g, "") || "0",
                      10
                    );
                    if (
                      !Number.isFinite(parsedPrice) ||
                      parsedPrice < 0 ||
                      parsedPrice > 100_000_000
                    ) {
                      showToast(
                        "error",
                        "Masukkan nominal harga yang valid (minimal Rp 0)."
                      );
                      return;
                    }
                    setSavingSettings(true);
                    try {
                      const freeUntilIso = freeUntilEnabledInput
                        ? wibDatetimeLocalToIso(freeUntilLocalInput)
                        : null;
                      if (freeUntilEnabledInput && !freeUntilIso) {
                        showToast(
                          "error",
                          "Tanggal & jam batas gratis tidak valid."
                        );
                        setSavingSettings(false);
                        return;
                      }
                      const parsedDeleteMins = Number.parseInt(
                        commentDeleteMinutesInput.replace(/\D/g, "") || "0",
                        10
                      );
                      const res = await fetch("/api/settings", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          photoPrice: parsedPrice,
                          freeUntilEnabled: freeUntilEnabledInput,
                          freeUntilAt: freeUntilIso,
                          medicalWhatsapp: medicalWaInput,
                          commentDeleteWindowMinutes: Math.max(
                            0,
                            Math.min(1440, parsedDeleteMins)
                          ),
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        showToast(
                          "error",
                          data.error || "Gagal menyimpan harga."
                        );
                        return;
                      }
                      setSavedPhotoPrice(data.settings.photoPrice);
                      setPhotoPriceInput(String(data.settings.photoPrice));
                      setSavedFreeUntilEnabled(data.settings.freeUntilEnabled);
                      setFreeUntilEnabledInput(data.settings.freeUntilEnabled);
                      setSavedFreeUntilAt(data.settings.freeUntilAt);
                      if (data.settings.freeUntilAt) {
                        setFreeUntilLocalInput(
                          isoToWibDatetimeLocal(data.settings.freeUntilAt)
                        );
                      }
                      setMedicalWaInput(data.settings.medicalWhatsapp);
                      setCommentDeleteMinutesInput(
                        String(data.settings.commentDeleteWindowMinutes ?? 10)
                      );
                      showToast(
                        "success",
                        data.settings.isFreeWindowActive &&
                          data.settings.photoPrice > 0
                          ? `Tersimpan! Gratis s.d. ${formatWibDateTime(
                              data.settings.freeUntilAt
                            )}, setelahnya ${formatRupiah(
                              data.settings.photoPrice
                            )}.`
                          : `Tarif foto diperbarui menjadi ${
                              data.settings.photoPrice === 0
                                ? "Gratis (Rp 0)"
                                : formatRupiah(data.settings.photoPrice)
                            }!`
                      );
                    } catch {
                      showToast("error", "Koneksi gagal saat menyimpan pengaturan.");
                    } finally {
                      setSavingSettings(false);
                    }
                  }}
                  className="space-y-4 pt-2 border-t border-slate-100"
                >
                  <div>
                    <label
                      htmlFor="admin-photo-price"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Nominal Harga Unduh Foto HD (Rupiah)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                        Rp
                      </span>
                      <input
                        id="admin-photo-price"
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={photoPriceInput}
                        onChange={(e) => setPhotoPriceInput(e.target.value)}
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Bebas isi nominal berapa pun — isi{" "}
                      <span className="font-bold">0</span> untuk unduhan gratis,
                      atau angka berapa saja (misal{" "}
                      <span className="font-bold">1</span>,{" "}
                      <span className="font-bold">5000</span>,{" "}
                      <span className="font-bold">10000</span>) untuk QRIS
                      Midtrans.
                    </p>
                  </div>

                  {/* Batas Waktu Hapus Komentar oleh Pengunjung */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div>
                      <label
                        htmlFor="admin-comment-delete-mins"
                        className="block text-xs font-extrabold text-slate-800"
                      >
                        Batas Waktu Hapus Komentar Pengunjung (Menit)
                      </label>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Pengunjung hanya bisa menghapus komentarnya sendiri dalam
                        batas menit ini. Isi <strong>0</strong> agar komentar tidak
                        bisa dihapus pengunjung (Admin tetap selalu bisa hapus).
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "Kunci (0 mnt)", val: 0 },
                        { label: "1 Menit", val: 1 },
                        { label: "5 Menit", val: 5 },
                        { label: "10 Menit", val: 10 },
                        { label: "15 Menit", val: 15 },
                        { label: "30 Menit", val: 30 },
                      ].map((opt) => {
                        const active =
                          Number(commentDeleteMinutesInput) === opt.val;
                        return (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() =>
                              setCommentDeleteMinutesInput(String(opt.val))
                            }
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                              active
                                ? "bg-blue-900 text-white border-blue-900"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        id="admin-comment-delete-mins"
                        type="number"
                        min={0}
                        max={1440}
                        step={1}
                        inputMode="numeric"
                        value={commentDeleteMinutesInput}
                        onChange={(e) =>
                          setCommentDeleteMinutesInput(e.target.value)
                        }
                        className="w-32 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                      />
                      <span className="text-xs font-semibold text-slate-600">
                        menit setelah komentar dikirim
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {savingSettings ? "Menyimpan..." : "Simpan Harga & Pengaturan"}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 4: QR CODE EVENT */}
          {activeTab === "qr" && (
            <div className="max-w-lg mx-auto">
              <QrCodeCard />
            </div>
          )}
        </main>
      </div>

      <PrintSheetModal
        isOpen={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        photos={photos}
        initialPhotoId={selectedPhoto?.id}
        initialShowQr={showA5Qr}
        initialQrSizePercent={a5QrSizePercent}
        onMarkPrinted={async (ids) => {
          await Promise.all(
            ids.map((id) =>
              fetch(`/api/photos/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "SELESAI_CETAK" }),
              })
            )
          );
          showToast("success", `${ids.length} foto ditandai Selesai Cetak.`);
          await refreshData();
        }}
      />
    </>
  );
}
