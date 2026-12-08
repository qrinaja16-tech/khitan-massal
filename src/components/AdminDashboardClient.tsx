"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileImage,
  History,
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
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Wifi,
  X,
} from "lucide-react";
import type {
  PhotoCounts,
  PhotoDto,
  PhotoStatusType,
  TwibbonSessionDto,
} from "@/types/photobooth";
import { formatBytes, formatWibTime } from "@/lib/format";
import {
  canvasToJpgBlob,
  createQrCanvas,
  loadHtmlImage,
  renderTwibbonCanvas,
  TWIBBON_PRESETS,
  type TwibbonPreset,
  type TwibbonTransform,
} from "@/lib/twibbon";
import { QrCodeCard } from "@/components/QrCodeCard";
import { PrintSheetModal } from "@/components/PrintSheetModal";
import {
  ActivityLineChart,
  type HourlyStatPoint,
} from "@/components/ActivityLineChart";

type AdminTab =
  | "queue"
  | "history"
  | "activity"
  | "users"
  | "sessions"
  | "gallery"
  | "qr";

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

interface AdminDashboardClientProps {
  operatorName: string;
  initialPhotos: PhotoDto[];
  initialSessions: TwibbonSessionDto[];
  initialActiveSession: TwibbonSessionDto | null;
  initialCounts: PhotoCounts;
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
}: AdminDashboardClientProps) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>("queue");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [photos, setPhotos] = useState<PhotoDto[]>(initialPhotos);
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

  // Canvas Editor State
  const [selectedPreset, setSelectedPreset] = useState<string>(
    initialActiveSession?.framePreset || "gala-navy"
  );
  const [transform, setTransform] = useState<TwibbonTransform>({
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotationDeg: 0,
  });
  const [loadedPhotoImg, setLoadedPhotoImg] =
    useState<HTMLImageElement | null>(null);
  const [loadedCustomFrameImg, setLoadedCustomFrameImg] =
    useState<HTMLImageElement | null>(null);
  const [cachedQrCanvas, setCachedQrCanvas] =
    useState<HTMLCanvasElement | null>(null);
  const [cachedBlueQrCanvas, setCachedBlueQrCanvas] =
    useState<HTMLCanvasElement | null>(null);
  const [templates, setTemplates] = useState<TwibbonPreset[]>(TWIBBON_PRESETS);
  const [showNewTemplateForm, setShowNewTemplateForm] = useState(false);
  const [newTplName, setNewTplName] = useState("");
  const [newTplPrimary, setNewTplPrimary] = useState("#0284C7");
  const [newTplAccent, setNewTplAccent] = useState("#38BDF8");
  const [newTplText, setNewTplText] = useState("#FFFFFF");
  const [newTplBlueQr, setNewTplBlueQr] = useState(true);
  const [savingTwibbon, setSavingTwibbon] = useState(false);
  const [uploadingFrame, setUploadingFrame] = useState(false);
  const [useCustomFrame, setUseCustomFrame] = useState<boolean>(
    Boolean(initialActiveSession?.frameUrl)
  );
  const [includeQrAndInfo, setIncludeQrAndInfo] = useState<boolean>(true);
  const [autoPipeline, setAutoPipeline] = useState<boolean>(true);
  const [autoProcessingCode, setAutoProcessingCode] = useState<string | null>(null);
  const autoProcessingIdsRef = useRef<Set<string>>(new Set());
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [finishingByPhotoId, setFinishingByPhotoId] = useState<
    Record<string, { printed: boolean; cut: boolean; packed: boolean }>
  >({});

  useEffect(() => {
    try {
      const saved = localStorage.getItem("lensa26_finishing_steps");
      if (saved) {
        setFinishingByPhotoId(JSON.parse(saved));
      }
      const savedTpls = localStorage.getItem("lensa26_templates");
      if (savedTpls) {
        const parsed = JSON.parse(savedTpls) as TwibbonPreset[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTemplates(parsed);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const persistTemplates = useCallback((next: TwibbonPreset[]) => {
    setTemplates(next);
    try {
      localStorage.setItem("lensa26_templates", JSON.stringify(next));
    } catch {
      // Ignore
    }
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
  const [serverWifiIps, setServerWifiIps] = useState<string[]>([]);
  const [hourlyStats, setHourlyStats] = useState<HourlyStatPoint[]>([]);
  const [activityCategory, setActivityCategory] = useState<string>("ALL");
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Staff / Anggota Management State
  const [staffList, setStaffList] = useState<StaffMemberDto[]>([]);
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberPhone, setNewMemberPhone] = useState("");
  const [newMemberPassword, setNewMemberPassword] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<"PANITIA" | "ADMIN">("PANITIA");
  const [newMemberJob, setNewMemberJob] = useState<"CAPTURE" | "PICKUP" | "ALL" | "NONE">("CAPTURE");
  const [creatingMember, setCreatingMember] = useState(false);

  // New Session Form State
  const [newSessionCode, setNewSessionCode] = useState("");
  const [newSessionName, setNewSessionName] = useState("");
  const [newSessionShort, setNewSessionShort] = useState("");
  const [newSessionTime, setNewSessionTime] = useState("");
  const [newSessionPreset, setNewSessionPreset] = useState("gala-navy");
  const [newSessionFrameUrl, setNewSessionFrameUrl] = useState("");
  const [creatingSession, setCreatingSession] = useState(false);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const res = await fetch("/api/photos?scope=all", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.photos)) setPhotos(data.photos);
      if (Array.isArray(data.sessions)) setSessions(data.sessions);
      if (data.activeSession !== undefined) setActiveSession(data.activeSession);
      if (data.counts) setCounts(data.counts);
    } catch {
      // Ignore transient polling failures
    }
  }, []);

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

  useEffect(() => {
    if (activeTab === "activity") {
      void fetchActivityLogs();
    } else if (activeTab === "users") {
      void fetchStaffMembers();
    }
  }, [activeTab, fetchActivityLogs, fetchStaffMembers]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden) {
        refreshData();
        if (activeTab === "activity") {
          void fetchActivityLogs();
        }
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [refreshData, activeTab, fetchActivityLogs]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    createQrCanvas(`${window.location.origin}/`, "#0F172A")
      .then((c) => setCachedQrCanvas(c))
      .catch(() => { });
    createQrCanvas(`${window.location.origin}/`, "#0369A1")
      .then((c) => setCachedBlueQrCanvas(c))
      .catch(() => { });
  }, []);

  // Auto-Twibbon & Auto-Publikasi pipeline for incoming MENUNGGU_TWIBBON photos
  useEffect(() => {
    if (!autoPipeline || !cachedQrCanvas) return;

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
        const photoImg = await loadHtmlImage(target.rawUrl);
        let customImg: HTMLImageElement | null = null;
        if (target.session.frameUrl) {
          customImg = await loadHtmlImage(target.session.frameUrl).catch(
            () => null
          );
        }

        const activeTpl =
          templates.find(
            (t) => t.id === (selectedPreset || target.session.framePreset)
          ) ??
          templates[0] ??
          TWIBBON_PRESETS[0];
        const useBlueQr =
          activeTpl.qrColor && activeTpl.qrColor !== "#0F172A";

        const offscreen = document.createElement("canvas");
        renderTwibbonCanvas({
          canvas: offscreen,
          photoImg,
          presetId: activeTpl,
          customFrameImg: customImg,
          sessionBadgeText: target.session.code.replace("-", " "),
          queueCode: target.queueCode,
          participantName: target.participantName,
          cachedQrCanvas: useBlueQr
            ? cachedBlueQrCanvas ?? cachedQrCanvas
            : cachedQrCanvas,
          includeQrAndInfo: true,
          transform: { zoom: 1, offsetX: 0, offsetY: 0, rotationDeg: 0 },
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
            `Otomatis: #${target.queueCode}.JPG bertwibbon & dipublikasikan!`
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
  }, [autoPipeline, cachedQrCanvas, photos, refreshData, showToast]);

  const filteredQueue = useMemo(
    () => photos.filter((p) => p.status === statusFilter),
    [photos, statusFilter]
  );

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedPhotoId) ?? filteredQueue[0] ?? null,
    [photos, selectedPhotoId, filteredQueue]
  );

  // Reset transform & load raw image when selected photo changes
  useEffect(() => {
    let cancelled = false;
    if (!selectedPhoto) {
      setLoadedPhotoImg(null);
      return;
    }

    setTransform({ zoom: 1, offsetX: 0, offsetY: 0, rotationDeg: 0 });
    setSelectedPreset(
      selectedPhoto.session.framePreset ||
      activeSession?.framePreset ||
      "gala-navy"
    );

    loadHtmlImage(selectedPhoto.rawUrl)
      .then((img) => {
        if (!cancelled) setLoadedPhotoImg(img);
      })
      .catch(() => {
        if (!cancelled) setLoadedPhotoImg(null);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPhoto?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load optional custom PNG frame if session has frameUrl
  useEffect(() => {
    let cancelled = false;
    const customUrl = selectedPhoto?.session.frameUrl || activeSession?.frameUrl;
    if (!customUrl) {
      setLoadedCustomFrameImg(null);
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
    return () => {
      cancelled = true;
    };
  }, [selectedPhoto?.session.frameUrl, activeSession?.frameUrl]);

  // Re-render HTML5 Canvas preview at 60fps using requestAnimationFrame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedPhotoImg || !selectedPhoto) return;

    const activeTpl =
      templates.find((t) => t.id === selectedPreset) ??
      templates[0] ??
      TWIBBON_PRESETS[0];
    const useBlueQr = activeTpl.qrColor && activeTpl.qrColor !== "#0F172A";

    const rafId = requestAnimationFrame(() => {
      renderTwibbonCanvas({
        canvas,
        photoImg: loadedPhotoImg,
        presetId: activeTpl,
        customFrameImg: useCustomFrame ? loadedCustomFrameImg : null,
        sessionBadgeText: selectedPhoto.session.code.replace("-", " "),
        queueCode: selectedPhoto.queueCode,
        participantName: selectedPhoto.participantName,
        cachedQrCanvas: useBlueQr
          ? cachedBlueQrCanvas ?? cachedQrCanvas
          : cachedQrCanvas,
        includeQrAndInfo,
        transform,
      });
    });

    return () => cancelAnimationFrame(rafId);
  }, [
    loadedPhotoImg,
    loadedCustomFrameImg,
    cachedQrCanvas,
    cachedBlueQrCanvas,
    templates,
    useCustomFrame,
    includeQrAndInfo,
    selectedPreset,
    transform,
    selectedPhoto,
  ]);

  const handleSaveTwibbon = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !selectedPhoto) return;

    setSavingTwibbon(true);
    try {
      const blob = await canvasToJpgBlob(canvas, 0.94);
      const formData = new FormData();
      formData.append(
        "file",
        new File([blob], `${selectedPhoto.queueCode}-twibbon.jpg`, {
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
        showToast("error", data.error || "Gagal menyimpan twibbon JPG.");
        return;
      }

      showToast(
        "success",
        `Twibbon #${selectedPhoto.queueCode}.JPG disimpan & siap cetak!`
      );
      await refreshData();
    } catch {
      showToast("error", "Terjadi kesalahan saat mengekspor twibbon JPG.");
    } finally {
      setSavingTwibbon(false);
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
      showToast("success", "Frame custom dihapus, kembali ke preset bawaan.");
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
          framePreset: newSessionPreset,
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
      id: "history",
      label: "Riwayat Lengkap (Alur)",
      icon: <History className="w-4 h-4" />,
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
      id: "sessions",
      label: "Sesi Twibbon",
      icon: <Layers className="w-4 h-4" />,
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
      <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row print:hidden">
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
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-900 text-white flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-slate-900">
                Lensa26 Admin
              </p>
              <p className="text-[11px] text-slate-500">26 Des 2026</p>
            </div>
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
              <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center shadow-xs">
                <Camera className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-sm font-extrabold text-slate-900">
                  Lensa26 Admin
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
        <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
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
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    Antrean Foto & Editor Twibbon
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Kelola foto JPG dari panitia outdoor, terapkan frame twibbon,
                    dan pantau status cetak fisik.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start">
                  <button
                    type="button"
                    onClick={() => setAutoPipeline((v) => !v)}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${autoPipeline
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-slate-100 border-slate-200 text-slate-600"
                      }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${autoPipeline ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                        }`}
                    />
                    {autoProcessingCode
                      ? `Memproses Otomatis #${autoProcessingCode}...`
                      : autoPipeline
                        ? "Auto-Twibbon & Publikasi: AKTIF"
                        : "Auto-Twibbon: NONAKTIF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModalOpen(true)}
                    disabled={photos.length === 0}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    Cetak ke Printer (A4 / A5)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Left Column: Photo Queue */}
                <section className="xl:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Antrean Foto
                    </h3>
                    <span className="text-xs font-semibold text-slate-400">
                      Total {counts.TOTAL}
                    </span>
                  </div>

                  {/* Status Filter Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        {
                          key: "MENUNGGU_TWIBBON",
                          label: "Menunggu Twibbon",
                          count: counts.MENUNGGU_TWIBBON,
                        },
                        {
                          key: "SIAP_CETAK",
                          label: "Siap Cetak",
                          count: counts.SIAP_CETAK,
                        },
                        {
                          key: "SELESAI_CETAK",
                          label: "Selesai Cetak",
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
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-bold transition cursor-pointer ${active
                            ? "bg-blue-900 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] ${active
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
                  <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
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
                            className={`w-full text-left flex items-center gap-3 p-2.5 rounded-xl border transition cursor-pointer ${isSelected
                              ? "border-blue-900 bg-blue-50/40 ring-2 ring-blue-900/10"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                              }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.twibbonUrl || item.rawUrl}
                              alt={`Thumbnail #${item.queueCode}`}
                              className="w-14 h-16 rounded-lg object-cover bg-slate-100 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-slate-900 truncate">
                                  #{item.queueCode}.JPG
                                  {item.participantName
                                    ? ` • ${item.participantName}`
                                    : ""}
                                </span>
                                <span className="text-[11px] text-slate-400 shrink-0">
                                  {formatWibTime(item.capturedAt)}
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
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

                {/* Center Column: HTML5 Canvas Twibbon Editor */}
                <section className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Editor Twibbon
                      </h3>
                      {selectedPhoto && (
                        <span className="text-xs font-mono font-bold text-slate-500">
                          #{selectedPhoto.queueCode}.JPG
                        </span>
                      )}
                    </div>
                    {selectedPhoto && (
                      <span
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${STATUS_META[selectedPhoto.status].badgeClass
                          }`}
                      >
                        {STATUS_META[selectedPhoto.status].label}
                      </span>
                    )}
                  </div>

                  {!selectedPhoto ? (
                    <div className="aspect-[3/4] rounded-2xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-6 text-center text-xs text-slate-400">
                      Pilih foto dari daftar antrean di sebelah kiri untuk mulai
                      menempelkan frame twibbon.
                    </div>
                  ) : (
                    <>
                      {/* Canvas Preview */}
                      <div className="bg-slate-100 rounded-2xl p-3 flex items-center justify-center border border-slate-200">
                        <canvas
                          ref={canvasRef}
                          className="w-full max-w-[320px] aspect-[3/4] rounded-xl shadow-md bg-slate-900"
                        />
                      </div>

                      {/* Frame Preset Selector + Custom PNG Upload */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-700">
                            Pilih Frame Twibbon Aktif
                          </p>
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer transition">
                            <Upload className="w-3 h-3 text-blue-900" />
                            {uploadingFrame
                              ? "Mengunggah..."
                              : "Upload PNG Sendiri"}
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
                          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
                            <button
                              type="button"
                              onClick={() => setUseCustomFrame(true)}
                              className={`text-left text-[11px] font-bold cursor-pointer ${useCustomFrame
                                ? "text-emerald-900 underline"
                                : "text-emerald-700"
                                }`}
                            >
                              ✓ Gunakan Frame Custom PNG (Hasil Upload)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveCustomFrame(selectedPhoto.sessionId)
                              }
                              className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <p className="text-xs font-bold text-slate-700">
                            Template Twibbon ({templates.length})
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setShowNewTemplateForm((v) => !v)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[11px] font-bold cursor-pointer transition"
                            >
                              <Plus className="w-3 h-3" />
                              Buat Template
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                persistTemplates(TWIBBON_PRESETS);
                                setSelectedPreset("biru-full");
                                showToast(
                                  "success",
                                  "Template bawaan dipulihkan."
                                );
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer transition"
                            >
                              Reset
                            </button>
                          </div>
                        </div>

                        {showNewTemplateForm && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                            <input
                              type="text"
                              value={newTplName}
                              onChange={(e) => setNewTplName(e.target.value)}
                              placeholder="Nama template (mis. Biru Langit)"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                            />
                            <div className="grid grid-cols-3 gap-2 text-[10px] font-bold text-slate-600">
                              <label className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                                <input
                                  type="color"
                                  value={newTplPrimary}
                                  onChange={(e) =>
                                    setNewTplPrimary(e.target.value)
                                  }
                                  className="w-5 h-5 rounded cursor-pointer"
                                />
                                Bingkai
                              </label>
                              <label className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                                <input
                                  type="color"
                                  value={newTplAccent}
                                  onChange={(e) =>
                                    setNewTplAccent(e.target.value)
                                  }
                                  className="w-5 h-5 rounded cursor-pointer"
                                />
                                Garis
                              </label>
                              <label className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                                <input
                                  type="color"
                                  value={newTplText}
                                  onChange={(e) =>
                                    setNewTplText(e.target.value)
                                  }
                                  className="w-5 h-5 rounded cursor-pointer"
                                />
                                Teks
                              </label>
                            </div>
                            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={newTplBlueQr}
                                onChange={(e) =>
                                  setNewTplBlueQr(e.target.checked)
                                }
                                className="rounded accent-sky-600"
                              />
                              Gunakan QR Warna Biru (Aman saat tinta hitam habis)
                            </label>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setShowNewTemplateForm(false)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-600 cursor-pointer"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const label =
                                    newTplName.trim() ||
                                    `Custom ${templates.length + 1}`;
                                  const created: TwibbonPreset = {
                                    id: `tpl-${Date.now()}`,
                                    label,
                                    primaryColor: newTplPrimary,
                                    accentColor: newTplAccent,
                                    textColor: newTplText,
                                    badgeBg: newTplPrimary,
                                    badgeText: newTplText,
                                    qrColor: newTplBlueQr
                                      ? "#0369A1"
                                      : "#0F172A",
                                  };
                                  persistTemplates([...templates, created]);
                                  setUseCustomFrame(false);
                                  setSelectedPreset(created.id);
                                  setNewTplName("");
                                  setShowNewTemplateForm(false);
                                  showToast(
                                    "success",
                                    `Template "${label}" dibuat!`
                                  );
                                }}
                                className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Simpan Template
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          {templates.map((preset) => {
                            const active =
                              !useCustomFrame && selectedPreset === preset.id;
                            return (
                              <div
                                key={preset.id}
                                className={`flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl border text-xs font-bold transition ${
                                  active
                                    ? "border-sky-600 bg-sky-50 text-sky-900"
                                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUseCustomFrame(false);
                                    setSelectedPreset(preset.id);
                                  }}
                                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <span
                                    className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                                    style={{
                                      backgroundColor: preset.primaryColor,
                                    }}
                                  />
                                  <span className="truncate">
                                    {preset.label}
                                  </span>
                                </button>
                                {templates.length > 1 && (
                                  <button
                                    type="button"
                                    title="Hapus Template"
                                    onClick={() => {
                                      const remaining = templates.filter(
                                        (t) => t.id !== preset.id
                                      );
                                      persistTemplates(remaining);
                                      if (selectedPreset === preset.id) {
                                        setSelectedPreset(
                                          remaining[0]?.id || "biru-full"
                                        );
                                      }
                                      showToast(
                                        "success",
                                        `Template "${preset.label}" dihapus.`
                                      );
                                    }}
                                    className="p-0.5 rounded text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <label className="inline-flex items-center gap-2 pt-1 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={includeQrAndInfo}
                            onChange={(e) => setIncludeQrAndInfo(e.target.checked)}
                            className="rounded accent-blue-900"
                          />
                          Sertakan QR Barcode &amp; Info Lokasi Acara di Foto
                        </label>
                      </div>

                      {/* Transform Controls */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                            <span>Zoom Foto</span>
                            <span>{Math.round(transform.zoom * 100)}%</span>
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
                            className="w-full accent-blue-900"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                            <span>Geser Horizontal</span>
                            <span>{transform.offsetX}px</span>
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
                            className="w-full accent-blue-900"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                            <span>Geser Vertikal</span>
                            <span>{transform.offsetY}px</span>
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
                            className="w-full accent-blue-900"
                          />
                        </div>

                        <div className="flex items-end justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-600 self-center">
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                            >
                              <RotateCw className="w-3 h-3" />
                              +90°
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Save & Download Buttons */}
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={handleSaveTwibbon}
                          disabled={savingTwibbon || !loadedPhotoImg}
                          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer"
                        >
                          {savingTwibbon ? (
                            <>
                              <RefreshCw className="w-4 h-4 animate-spin" />
                              Menyimpan JPG ke Cloudinary...
                            </>
                          ) : (
                            <>
                              <Save className="w-4 h-4" />
                              Simpan & Terapkan Twibbon (.JPG)
                            </>
                          )}
                        </button>

                        <a
                          href={`/api/photos/${selectedPhoto.id}/download`}
                          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-extrabold transition"
                        >
                          <Download className="w-4 h-4" />
                          Unduh Siap Print
                        </a>

                        <button
                          type="button"
                          onClick={() => setPrintModalOpen(true)}
                          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-blue-900 bg-blue-50 hover:bg-blue-100 text-blue-900 text-xs font-extrabold transition cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                          Cetak Langsung (2 Foto A4 / 1 Foto A5)
                        </button>

                        {selectedPhoto.parentWhatsapp && (
                          <a
                            href={`https://wa.me/${selectedPhoto.parentWhatsapp}?text=${encodeURIComponent(
                              `Assalamu'alaikum. Foto Khitan Massal Gratis Yayasan Cahaya Teladan Al Fatih untuk ${selectedPhoto.participantName ||
                              `#${selectedPhoto.queueCode}`
                              } (#${selectedPhoto.queueCode
                              }) sudah siap! Silakan unduh di: ${typeof window !== "undefined"
                                ? `${window.location.origin}/api/photos/${selectedPhoto.id}/download`
                                : ""
                              }`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-extrabold transition"
                          >
                            <MessageCircle className="w-4 h-4" />
                            Kirim Link Foto ke WA Orang Tua
                          </a>
                        )}
                      </div>
                    </>
                  )}
                </section>

                {/* Right Column: Active Session & Finishing Checklist */}
                <div className="xl:col-span-3 space-y-4">
                  {/* Active Session Card */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-slate-900">
                        Sesi Twibbon Aktif
                      </h3>
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    </div>

                    {activeSession && (
                      <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100">
                        <p className="text-xs font-extrabold text-blue-900">
                          {activeSession.name}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {activeSession.timeRange}
                        </p>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="quick-session-select"
                        className="block text-[11px] font-semibold text-slate-500 mb-1"
                      >
                        Ganti Sesi Berjalan
                      </label>
                      <select
                        id="quick-session-select"
                        value={activeSession?.id || ""}
                        onChange={(e) => handleActivateSession(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                      >
                        {sessions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </section>

                  {/* Print & Finishing Status Card */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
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
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Centang berurutan 1 → 2 → 3 untuk menyelesaikan proses meja
                      indoor:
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
                        <ol className="space-y-2">
                          <li>
                            <button
                              type="button"
                              disabled={!selectedPhoto || updatingStatus}
                              onClick={() => handleStepClick("printed")}
                              className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${currentSteps.printed
                                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                : "bg-slate-50 border-slate-200/70 text-slate-700 hover:bg-slate-100"
                                }`}
                            >
                              <span className="flex items-center gap-2">
                                <Printer
                                  className={`w-4 h-4 shrink-0 ${currentSteps.printed
                                    ? "text-emerald-700"
                                    : "text-blue-900"
                                    }`}
                                />
                                1. Cetak JPG ke kertas foto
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
                              className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${currentSteps.cut
                                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                : "bg-slate-50 border-slate-200/70 text-slate-700 hover:bg-slate-100"
                                }`}
                            >
                              <span className="flex items-center gap-2">
                                <Scissors
                                  className={`w-4 h-4 shrink-0 ${currentSteps.cut
                                    ? "text-emerald-700"
                                    : "text-blue-900"
                                    }`}
                                />
                                2. Potong cutter + penggaris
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
                              className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${currentSteps.packed
                                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                : "bg-slate-50 border-slate-200/70 text-slate-700 hover:bg-slate-100"
                                }`}
                            >
                              <span className="flex items-center gap-2">
                                <Ruler
                                  className={`w-4 h-4 shrink-0 ${currentSteps.packed
                                    ? "text-emerald-700"
                                    : "text-blue-900"
                                    }`}
                                />
                                3. Masukkan plastik klip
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
                      <div className="pt-2 space-y-2">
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
                          className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                        >
                          {selectedPhoto.status === "SIAP_CETAK"
                            ? "✓ Status: Siap Cetak"
                            : "Ubah ke: Siap Cetak"}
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
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {selectedPhoto.status === "SELESAI_CETAK"
                            ? "✓ Sudah Selesai Cetak"
                            : "Tandai Selesai Cetak"}
                        </button>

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
                <span className="px-3 py-1 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 self-start">
                  Total {photos.length} file
                </span>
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
                        photos.map((p) => (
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
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[11px]">
                                ✓ {formatWibTime(p.capturedAt)}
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
                                    ? formatWibTime(p.twibbonAppliedAt)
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
                                    ? formatWibTime(p.printedAt)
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
                              {p.isPublished ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[11px]">
                                  ✓ Publik
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-[11px]">
                                  Privat
                                </span>
                              )}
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
                                  ? `✓ Diambil${p.pickedUpAt ? ` (${formatWibTime(p.pickedUpAt)})` : ""}`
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
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: LOG AKTIVITAS & KUNJUNGAN */}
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
                  onClick={() => fetchActivityLogs()}
                  disabled={loadingLogs}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 self-start cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingLogs ? "animate-spin" : ""}`}
                  />
                  Refresh Log
                </button>
              </div>

              {/* Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Total Kunjungan Web</span>
                    <Users className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                    {totalVisits}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    +1 per pengunjung yang membuka web
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Perangkat Unik (IP)</span>
                    <Activity className="w-4 h-4 text-blue-900" />
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                    {uniqueVisitors}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Berdasarkan IP perangkat pengunjung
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
                      : "localhost:3000"}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Alamat WiFi ini bisa dibuka dari HP panitia/pengunjung dalam 1
                    jaringan WiFi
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
                    { key: "VISIT", label: "Kunjungan Web" },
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
                              {formatWibTime(log.createdAt)} WIB
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${log.category === "VISIT"
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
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
                              {log.ipAddress}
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
                  {staffList.map((member) => (
                    <div
                      key={member.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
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

                      <div className="flex items-center gap-2 shrink-0">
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
                          onClick={() =>
                            handleDeleteMember(member.id, member.name)
                          }
                          title="Hapus Anggota"
                          className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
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
                      No. Telepon (Dipakai untuk Login)
                    </label>
                    <input
                      type="tel"
                      required
                      value={newMemberPhone}
                      onChange={(e) => setNewMemberPhone(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Password (Minimal 6 karakter)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={6}
                      value={newMemberPassword}
                      onChange={(e) => setNewMemberPassword(e.target.value)}
                      placeholder="Buat password anggota"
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
                          {s.frameUrl ? "Frame Custom PNG" : `Preset: ${s.framePreset}`}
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

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Preset Frame Bawaan
                    </label>
                    <select
                      value={newSessionPreset}
                      onChange={(e) => setNewSessionPreset(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                    >
                      {TWIBBON_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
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
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Kontrol Publikasi Galeri
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Tentukan foto JPG mana saja yang tampil di halaman pengunjung
                  publik.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs flex flex-col"
                  >
                    <div className="relative aspect-[3/4] bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.twibbonUrl || photo.rawUrl}
                        alt={`#${photo.queueCode}`}
                        className="w-full h-full object-cover"
                      />
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold border ${photo.isPublished
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-slate-900/75 border-slate-700 text-white"
                          }`}
                      >
                        {photo.isPublished ? "Publik" : "Privat"}
                      </span>
                    </div>

                    <div className="p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-900">
                          #{photo.queueCode}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatWibTime(photo.capturedAt)}
                        </span>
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
                ))}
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
