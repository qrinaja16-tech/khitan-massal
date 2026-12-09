"use client";

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";

/**
 * Mengaktifkan perlindungan anti-save / anti-screenshot di sisi klien:
 * - Memblokir Ctrl+S, Ctrl+P, Ctrl+U, Ctrl+Shift+S, dan PrintScreen
 * - Mengaburkan konten foto sementara saat PrintScreen ditekan atau tab kehilangan fokus
 */
export function useAntiCaptureShield() {
  const [privacyBlur, setPrivacyBlur] = useState(false);
  const [shieldNotice, setShieldNotice] = useState<string | null>(null);

  useEffect(() => {
    let noticeTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerShieldWarning = (msg: string, blurMs = 2200) => {
      setPrivacyBlur(true);
      setShieldNotice(msg);
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        setPrivacyBlur(false);
        setShieldNotice(null);
      }, blurMs);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.key === "PrintScreen") {
        e.preventDefault();
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText("").catch(() => {});
        }
        triggerShieldWarning(
          "Screenshot dinonaktifkan. Silakan bayar via QRIS untuk mengunduh foto HD asli."
        );
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        (key === "s" || key === "p" || key === "u")
      ) {
        e.preventDefault();
        triggerShieldWarning(
          "Simpan/cetak langsung dinonaktifkan. Gunakan pembayaran QRIS untuk mengunduh HD."
        );
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === "s" || key === "3" || key === "4")) {
        e.preventDefault();
        triggerShieldWarning(
          "Tangkapan layar dilindungi. Selesaikan pembayaran QRIS untuk mendapatkan file HD."
        );
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen") {
        triggerShieldWarning(
          "Screenshot dinonaktifkan. Silakan bayar via QRIS untuk mengunduh foto HD asli."
        );
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setPrivacyBlur(true);
      } else {
        setTimeout(() => setPrivacyBlur(false), 350);
      }
    };

    const handleWindowBlur = () => {
      setPrivacyBlur(true);
    };

    const handleWindowFocus = () => {
      setTimeout(() => setPrivacyBlur(false), 250);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (noticeTimer) clearTimeout(noticeTimer);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return { privacyBlur, shieldNotice };
}

interface ProtectedImageBoxProps {
  src: string;
  alt: string;
  watermarkLabel?: string;
  className?: string;
  imgClassName?: string;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  obscured?: boolean;
  showLockBadge?: boolean;
}

export function ProtectedImageBox({
  src,
  alt,
  watermarkLabel = "LENSA26 PREVIEW",
  className = "",
  imgClassName = "w-full h-full object-cover",
  loading = "lazy",
  fetchPriority,
  obscured = false,
  showLockBadge = true,
}: ProtectedImageBoxProps) {
  return (
    <div
      className={`relative overflow-hidden select-none print:hidden ${className}`}
      style={{
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        userSelect: "none",
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding="async"
        fetchPriority={fetchPriority}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        className={`pointer-events-none select-none transition-all duration-200 ${imgClassName} ${
          obscured ? "blur-2xl scale-105 opacity-25" : ""
        }`}
      />

      {/* Single Elegant Diagonal Center Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <span className="-rotate-45 whitespace-nowrap text-xl sm:text-2xl md:text-3xl font-bold tracking-widest uppercase text-white/25 drop-shadow-lg [text-shadow:0_2px_10px_rgba(0,0,0,0.45)]">
          {watermarkLabel}
        </span>
      </div>

      {/* Shield transparan anti klik kanan / tekan lama HP */}
      <div
        aria-hidden="true"
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        className="absolute inset-0 bg-transparent"
      />

      {showLockBadge && (
        <div className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/60 text-white text-[10px] font-bold backdrop-blur-xs">
          <Lock className="w-2.5 h-2.5 text-amber-300" />
          Preview
        </div>
      )}

      {obscured && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-white text-xs font-bold text-center px-4">
          Konten Dilindungi • Selesaikan Pembayaran QRIS untuk HD
        </div>
      )}
    </div>
  );
}
