"use client";

import { useEffect, useRef, useState } from "react";
import {
  Heart,
  Loader2,
  MessageCircle,
  Send,
  Smartphone,
  Trash2,
} from "lucide-react";
import type { PhotoCommentDto, VisitorDto } from "@/types/photobooth";
import {
  containsHtmlOrPhpPayload,
  containsSpamOrProfanity,
  containsSqlInjectionPayload,
} from "@/lib/validations";
import { getPublicAppBaseUrl } from "@/lib/participant-url";
import { formatWibDateTimeShort } from "@/lib/format";

interface CachedSocialData {
  likeCount: number;
  likedByMe: boolean;
  comments: PhotoCommentDto[];
  deleteWindowMinutes: number;
}

const socialCache = new Map<string, CachedSocialData>();

interface PhotoSocialSectionProps {
  photoId: string;
  queueCode: string;
  participantName?: string | null;
  slug?: string | null;
  visitor: VisitorDto | null;
  onVisitorAssigned?: (visitor: VisitorDto) => void;
  initialLikeCount?: number;
  initialLikedByMe?: boolean;
  initialComments?: PhotoCommentDto[];
  initialCommentDeleteWindowMinutes?: number;
  onCountsChange?: (counts: {
    likeCount: number;
    commentCount: number;
    likedByMe: boolean;
    comments?: PhotoCommentDto[];
  }) => void;
  onToast?: (msg: string) => void;
  fillHeight?: boolean;
}

const AVATAR_GRADIENTS = [
  "from-emerald-500 to-teal-600",
  "from-sky-500 to-blue-600",
  "from-violet-500 to-purple-600",
  "from-rose-500 to-pink-600",
  "from-amber-500 to-orange-600",
  "from-indigo-500 to-blue-700",
];

function getAvatarGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function formatCommentDateTime(iso: string, nowMs: number | null): string {
  const fullWib = `${formatWibDateTimeShort(iso)} WIB`;
  if (nowMs === null) return fullWib;
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `Baru saja • ${fullWib}`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu • ${fullWib}`;
  return fullWib;
}

export function PhotoSocialSection({
  photoId,
  queueCode,
  participantName,
  slug,
  visitor,
  onVisitorAssigned,
  initialLikeCount,
  initialLikedByMe,
  initialComments,
  initialCommentDeleteWindowMinutes,
  onCountsChange,
  onToast,
  fillHeight = false,
}: PhotoSocialSectionProps) {
  const cached = socialCache.get(photoId);
  const hasInstantData = Boolean(cached || initialComments !== undefined);

  const [likeCount, setLikeCount] = useState<number>(
    cached?.likeCount ?? initialLikeCount ?? 0
  );
  const [likedByMe, setLikedByMe] = useState<boolean>(
    cached?.likedByMe ?? initialLikedByMe ?? false
  );
  const [likePop, setLikePop] = useState(false);
  const [comments, setComments] = useState<PhotoCommentDto[]>(
    cached?.comments ?? initialComments ?? []
  );
  const [deleteWindowMinutes, setDeleteWindowMinutes] = useState<number>(
    cached?.deleteWindowMinutes ?? initialCommentDeleteWindowMinutes ?? 10
  );
  const [loading, setLoading] = useState<boolean>(!hasInstantData);
  const [liking, setLiking] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const onCountsChangeRef = useRef(onCountsChange);
  useEffect(() => {
    onCountsChangeRef.current = onCountsChange;
  }, [onCountsChange]);

  const onVisitorAssignedRef = useRef(onVisitorAssigned);
  useEffect(() => {
    onVisitorAssignedRef.current = onVisitorAssigned;
  }, [onVisitorAssigned]);

  useEffect(() => {
    const start = setTimeout(() => setNowMs(Date.now()), 0);
    const tick = setInterval(() => setNowMs(Date.now()), 10_000);
    return () => {
      clearTimeout(start);
      clearInterval(tick);
    };
  }, []);

  // Silent background revalidation (stale-while-revalidate) — tampilan langsung instan 0ms!
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/photos/${photoId}/social`, {
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        const nextLikeCount = Number(data.likeCount || 0);
        const nextLiked = Boolean(data.likedByMe);
        const nextComments = Array.isArray(data.comments) ? data.comments : [];
        const nextWindow =
          typeof data.commentDeleteWindowMinutes === "number"
            ? data.commentDeleteWindowMinutes
            : 10;

        if (data.visitor) {
          onVisitorAssignedRef.current?.(data.visitor as VisitorDto);
        }

        socialCache.set(photoId, {
          likeCount: nextLikeCount,
          likedByMe: nextLiked,
          comments: nextComments,
          deleteWindowMinutes: nextWindow,
        });

        setDeleteWindowMinutes(nextWindow);
        setLikeCount(nextLikeCount);
        setLikedByMe(nextLiked);
        setComments(nextComments);
        onCountsChangeRef.current?.({
          likeCount: nextLikeCount,
          commentCount: nextComments.length,
          likedByMe: nextLiked,
          comments: nextComments,
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [photoId, visitor?.id]);

  // Optimistic Like (0ms — langsung tanpa login!)
  const handleToggleLike = async () => {
    if (liking) return;

    const prevLiked = likedByMe;
    const prevCount = likeCount;
    const optimisticLiked = !prevLiked;
    const optimisticCount = Math.max(0, prevCount + (optimisticLiked ? 1 : -1));

    setLikedByMe(optimisticLiked);
    setLikeCount(optimisticCount);
    setLikePop(true);
    setTimeout(() => setLikePop(false), 240);
    socialCache.set(photoId, {
      likeCount: optimisticCount,
      likedByMe: optimisticLiked,
      comments,
      deleteWindowMinutes,
    });
    onCountsChangeRef.current?.({
      likeCount: optimisticCount,
      commentCount: comments.length,
      likedByMe: optimisticLiked,
      comments,
    });

    setLiking(true);
    try {
      const res = await fetch(`/api/photos/${photoId}/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "like" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLikedByMe(prevLiked);
        setLikeCount(prevCount);
        onToast?.(data.error || "Gagal memproses like.");
        return;
      }
      if (data.visitor) {
        onVisitorAssignedRef.current?.(data.visitor as VisitorDto);
      }
      const nextLikeCount = Number(data.likeCount ?? optimisticCount);
      const nextLiked = Boolean(data.likedByMe);
      setLikeCount(nextLikeCount);
      setLikedByMe(nextLiked);
      socialCache.set(photoId, {
        likeCount: nextLikeCount,
        likedByMe: nextLiked,
        comments,
        deleteWindowMinutes,
      });
      onCountsChangeRef.current?.({
        likeCount: nextLikeCount,
        commentCount: comments.length,
        likedByMe: nextLiked,
        comments,
      });
    } catch {
      setLikedByMe(prevLiked);
      setLikeCount(prevCount);
    } finally {
      setLiking(false);
    }
  };

  const handleShare = async () => {
    const shareUrl = slug
      ? `${getPublicAppBaseUrl()}/${slug}`
      : `${getPublicAppBaseUrl()}/#galeri-live`;

    void fetch(`/api/photos/${photoId}/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "share" }),
    }).catch(() => {});

    if (typeof navigator !== "undefined" && navigator.share) {
      await navigator
        .share({
          title: `Foto ${participantName || `#${queueCode}`} — Khitan Massal Al Fatih`,
          url: shareUrl,
        })
        .catch(() => {});
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl).catch(() => {});
      onToast?.("Link foto disalin ke clipboard!");
    }
  };

  const handleShareWhatsApp = () => {
    const shareUrl = slug
      ? `${getPublicAppBaseUrl()}/${slug}`
      : `${getPublicAppBaseUrl()}/#galeri-live`;
    const label = participantName
      ? `${participantName} (#${queueCode})`
      : `#${queueCode}`;
    const text = `Alhamdulillah, foto Khitan Massal ${label} sudah tayang! Lihat, suka & berikan doa di sini:\n${shareUrl}`;

    void fetch(`/api/photos/${photoId}/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "share" }),
    }).catch(() => {});

    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  // Optimistic Comment (0ms — langsung tanpa login, maks 100 karakter, anti HTML/PHP/SQLi!)
  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    setCommentError(null);

    const trimmed = commentText.trim();
    if (!trimmed) {
      setCommentError("Tulis komentar terlebih dahulu.");
      return;
    }
    if (trimmed.length > 100) {
      setCommentError("Komentar maksimal 100 karakter.");
      return;
    }
    if (containsHtmlOrPhpPayload(trimmed)) {
      setCommentError("Komentar ditolak: file atau kode HTML/PHP tidak diizinkan.");
      return;
    }
    if (containsSqlInjectionPayload(trimmed)) {
      setCommentError("Komentar ditolak karena mengandung pola tidak aman.");
      return;
    }
    const spamCheck = containsSpamOrProfanity(trimmed);
    if (spamCheck.blocked) {
      setCommentError(
        spamCheck.reason || "Komentar mengandung kata atau tautan yang tidak diizinkan."
      );
      return;
    }

    const tempId = `temp-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const optimisticComment: PhotoCommentDto = {
      id: tempId,
      content: trimmed,
      visitorName: visitor?.name || "user-...",
      isMine: true,
      canDelete: deleteWindowMinutes > 0,
      deleteExpiresAt:
        deleteWindowMinutes > 0
          ? new Date(Date.now() + deleteWindowMinutes * 60_000).toISOString()
          : null,
      createdAt: nowIso,
    };

    const prevComments = comments;
    const optimisticList = [optimisticComment, ...prevComments];
    setComments(optimisticList);
    setCommentText("");
    socialCache.set(photoId, {
      likeCount,
      likedByMe,
      comments: optimisticList,
      deleteWindowMinutes,
    });
    onCountsChangeRef.current?.({
      likeCount,
      commentCount: optimisticList.length,
      likedByMe,
      comments: optimisticList,
    });

    setPostingComment(true);
    try {
      const res = await fetch(`/api/photos/${photoId}/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "comment", content: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setComments(prevComments);
        setCommentText(trimmed);
        setCommentError(data.error || "Gagal mengirim komentar.");
        return;
      }
      if (data.visitor) {
        onVisitorAssignedRef.current?.(data.visitor as VisitorDto);
      }
      const savedComment = data.comment as PhotoCommentDto;
      const syncedList = optimisticList.map((c) =>
        c.id === tempId ? savedComment : c
      );
      setComments(syncedList);
      socialCache.set(photoId, {
        likeCount,
        likedByMe,
        comments: syncedList,
        deleteWindowMinutes,
      });
      onCountsChangeRef.current?.({
        likeCount,
        commentCount: syncedList.length,
        likedByMe,
        comments: syncedList,
      });
      showFeedback("sent", "Komentar berhasil dikirim!");
    } catch {
      setComments(prevComments);
      setCommentText(trimmed);
      setCommentError("Koneksi gagal saat mengirim komentar.");
    } finally {
      setPostingComment(false);
    }
  };

  // Optimistic Delete (0ms)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteCountdown, setDeleteCountdown] = useState<number>(5);
  const [actionFeedback, setActionFeedback] = useState<{
    type: "sent" | "deleted";
    text: string;
  } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = (type: "sent" | "deleted", text: string) => {
    setActionFeedback({ type, text });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setActionFeedback(null), 2200);
  };

  useEffect(() => {
    if (!pendingDeleteId) return;
    setDeleteCountdown(5);
    const interval = setInterval(() => {
      setDeleteCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [pendingDeleteId]);

  const handleDeleteComment = async (commentId: string) => {
    if (commentId.startsWith("temp-")) return;
    const prevComments = comments;
    const nextComments = prevComments.filter((c) => c.id !== commentId);
    setComments(nextComments);
    socialCache.set(photoId, {
      likeCount,
      likedByMe,
      comments: nextComments,
      deleteWindowMinutes,
    });
    onCountsChangeRef.current?.({
      likeCount,
      commentCount: nextComments.length,
      likedByMe,
      comments: nextComments,
    });

    try {
      const res = await fetch(
        `/api/photos/${photoId}/social?commentId=${encodeURIComponent(commentId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setComments(prevComments);
        socialCache.set(photoId, {
          likeCount,
          likedByMe,
          comments: prevComments,
          deleteWindowMinutes,
        });
        onCountsChangeRef.current?.({
          likeCount,
          commentCount: prevComments.length,
          likedByMe,
          comments: prevComments,
        });
        onToast?.(data.error || "Komentar tidak dapat dihapus.");
        return;
      }
      showFeedback("deleted", "Komentar berhasil dihapus!");
      onToast?.("Komentar dihapus.");
    } catch {
      setComments(prevComments);
    }
  };

  const deviceLabel = visitor?.name || "user";

  return (
    <div
      className={
        fillHeight
          ? "flex flex-col flex-1 min-h-0"
          : "flex flex-col space-y-3"
      }
    >
      {/* Scrollable Instagram-style Comments Feed */}
      <div
        className={`space-y-3 overflow-y-auto overscroll-contain pr-1 ${
          fillHeight
            ? "flex-1 min-h-[140px] max-h-[230px] md:max-h-none py-3 border-b border-slate-100"
            : "max-h-[240px] py-2 border-y border-slate-100"
        }`}
      >
        {loading ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memuat komentar...</span>
          </div>
        ) : comments.length === 0 ? (
          <div className="py-6 text-center space-y-1">
            <p className="text-xs font-bold text-slate-700">
              Belum ada komentar
            </p>
            <p className="text-[11px] text-slate-400">
              Tulis doa terbaik untuk peserta ini (maks. 100 karakter).
            </p>
          </div>
        ) : (
          comments.map((c) => {
            const expiresMs = c.deleteExpiresAt
              ? new Date(c.deleteExpiresAt).getTime()
              : null;
            const remainingMins =
              expiresMs && nowMs !== null
                ? Math.ceil((expiresMs - nowMs) / 60_000)
                : null;
            const withinVisitorWindow = Boolean(
              c.isMine &&
                c.canDelete &&
                expiresMs !== null &&
                (nowMs === null || nowMs <= expiresMs)
            );
            const isAdminOnlyDelete = Boolean(
              c.canDeleteByAdmin && !withinVisitorWindow
            );
            const showDelete =
              !c.id.startsWith("temp-") &&
              (withinVisitorWindow || Boolean(c.canDeleteByAdmin));

            return (
              <div key={c.id} className="flex items-start gap-2.5 group">
                <div
                  className={`w-7 h-7 rounded-full bg-gradient-to-br ${getAvatarGradient(
                    c.visitorName
                  )} text-white text-[10px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 shadow-2xs uppercase`}
                >
                  {c.visitorName.replace(/^user-/i, "").slice(0, 2) || "U"}
                </div>

                <div className="min-w-0 flex-1 text-left">
                  <p className="text-xs text-slate-800 leading-snug break-words">
                    <span className="font-extrabold text-slate-950 mr-1.5 font-mono">
                      {c.visitorName}
                    </span>
                    {c.content}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-semibold text-slate-400">
                    <span>{formatCommentDateTime(c.createdAt, nowMs)}</span>
                    {c.isMine && (
                      <span className="text-emerald-700 font-bold">Anda</span>
                    )}
                    {showDelete && (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(c.id)}
                        className={`inline-flex items-center gap-0.5 transition cursor-pointer ${
                          isAdminOnlyDelete
                            ? "text-rose-500 hover:text-rose-700"
                            : "text-slate-400 hover:text-rose-600"
                        }`}
                        title={
                          isAdminOnlyDelete
                            ? "Hapus sebagai Admin (pengunjung biasa tidak melihat tombol ini)"
                            : remainingMins && remainingMins > 0
                              ? `Hapus komentar (sisa ${remainingMins} mnt)`
                              : "Hapus komentar"
                        }
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>
                          {isAdminOnlyDelete
                            ? "Hapus (Admin)"
                            : `Hapus${remainingMins && remainingMins > 0 ? ` (${remainingMins}m)` : ""}`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Instagram-style Icon Action Bar + Likes Counter */}
      <div className="pt-2.5 space-y-1.5 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              disabled={liking}
              onClick={handleToggleLike}
              aria-label="Suka foto"
              className="text-slate-800 hover:text-rose-600 transition cursor-pointer disabled:opacity-60"
            >
              <Heart
                className={`w-6 h-6 transition-transform duration-200 ${
                  likePop ? "scale-125" : "scale-100"
                } ${likedByMe ? "fill-rose-500 text-rose-500" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={() => inputRef.current?.focus()}
              aria-label="Tulis komentar"
              className="text-slate-800 hover:text-emerald-700 transition cursor-pointer"
            >
              <MessageCircle className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label="Bagikan foto"
              className="text-slate-800 hover:text-emerald-700 transition cursor-pointer"
              title="Bagikan / salin link foto"
            >
              <Send className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#25D366]/12 hover:bg-[#25D366]/20 border border-[#25D366]/35 text-[#128C7E] text-[11px] font-extrabold transition cursor-pointer"
              title="Bagikan foto ini ke WhatsApp / Status WA"
            >
              <span>Kirim WA</span>
            </button>
          </div>

          {visitor && (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-[11px] font-mono font-bold text-slate-700"
              title="ID otomatis perangkat Anda"
            >
              <Smartphone className="w-3 h-3 text-emerald-700 shrink-0" />
              <span>{visitor.name}</span>
            </span>
          )}
        </div>

        <div className="flex items-center justify-between text-xs">
          <p className="font-extrabold text-slate-950 tabular-nums">
            {likeCount.toLocaleString("id-ID")} suka
            <span className="font-medium text-slate-400 mx-1.5">•</span>
            <span className="font-semibold text-slate-600">
              {comments.length} komentar
            </span>
          </p>
          {deleteWindowMinutes > 0 && (
            <span className="text-[10px] text-slate-400">
              Hapus maks. {deleteWindowMinutes} mnt
            </span>
          )}
        </div>
      </div>

      {/* Instagram-style Bottom Comment Input — Langsung Aktif Tanpa Login (Maks 100 Karakter) */}
      <div className="pt-2 shrink-0">
        <form onSubmit={handleSubmitComment} className="space-y-1">
          <div className="relative flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 focus-within:bg-white focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/15 px-3 py-1.5 transition overflow-hidden">
            {postingComment && (
              <div className="absolute inset-0 z-10 bg-emerald-50/95 backdrop-blur-xs flex items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce" />
                </span>
                <span className="text-xs font-extrabold text-emerald-800">
                  Mengirim komentar...
                </span>
              </div>
            )}
            {!postingComment && actionFeedback && (
              <div
                className={`absolute inset-0 z-10 flex items-center justify-center gap-1.5 animate-in fade-in zoom-in-95 duration-200 ${
                  actionFeedback.type === "sent"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-900 text-white"
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white/20 flex items-center justify-center text-[10px] font-extrabold animate-bounce">
                  ✓
                </span>
                <span className="text-xs font-extrabold">
                  {actionFeedback.text}
                </span>
              </div>
            )}
            <div
              className={`w-6 h-6 rounded-full bg-gradient-to-br ${getAvatarGradient(
                deviceLabel
              )} text-white text-[9px] font-extrabold flex items-center justify-center shrink-0 uppercase`}
            >
              {deviceLabel.replace(/^user-/i, "").slice(0, 2) || "U"}
            </div>
            <input
              ref={inputRef}
              type="text"
              maxLength={100}
              value={commentText}
              onChange={(e) => {
                setCommentText(e.target.value);
                if (commentError) setCommentError(null);
              }}
              placeholder={
                visitor
                  ? `Tulis komentar sebagai ${visitor.name}...`
                  : "Tulis komentar (maks. 100 karakter)..."
              }
              className="flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={postingComment || !commentText.trim()}
              className="text-xs font-extrabold text-emerald-700 hover:text-emerald-900 disabled:text-slate-300 transition cursor-pointer shrink-0 px-1.5"
            >
              Kirim
            </button>
          </div>
          {(commentError || commentText.length > 0) && (
            <div className="flex items-center justify-between text-[10px] px-2">
              {commentError ? (
                <span className="text-rose-600 font-semibold">
                  {commentError}
                </span>
              ) : (
                <span />
              )}
              <span
                className={`font-mono ${
                  commentText.length >= 90
                    ? "text-amber-600 font-bold"
                    : "text-slate-400"
                }`}
              >
                {commentText.length}/100
              </span>
            </div>
          )}
        </form>
      </div>

      {/* Modal Konfirmasi Hapus Komentar (Countdown 5 Detik pada Tombol Lanjutkan) */}
      {pendingDeleteId && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingDeleteId(null)}
        >
          <div
            className="w-full max-w-xs bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-extrabold text-slate-950">
                Yakin hapus komentar ini?
              </h4>
              <p className="text-xs text-slate-500">
                Tindakan ini tidak dapat dibatalkan setelah dihapus.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleteCountdown > 0}
                onClick={() => {
                  const idToDelete = pendingDeleteId;
                  setPendingDeleteId(null);
                  void handleDeleteComment(idToDelete);
                }}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-extrabold transition cursor-pointer disabled:cursor-not-allowed"
              >
                {deleteCountdown > 0
                  ? `Lanjutkan (${deleteCountdown})`
                  : "Lanjutkan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
