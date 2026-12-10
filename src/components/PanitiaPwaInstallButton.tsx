"use client";

import { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface PanitiaPwaInstallButtonProps {
  compact?: boolean;
}

export function PanitiaPwaInstallButton({
  compact = false,
}: PanitiaPwaInstallButtonProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Deteksi apakah sudah berjalan sebagai aplikasi PWA terinstall
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean(
        (window.navigator as Navigator & { standalone?: boolean }).standalone
      );

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDetected = /iphone|ipad|ipod/.test(ua);

    const initTimer = setTimeout(() => {
      if (standalone) setIsInstalled(true);
      if (iosDetected) setIsIos(true);
    }, 0);

    // Daftarkan Service Worker KHUSUS scope /panitia (tidak menyentuh halaman utama /)
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw-panitia.js", { scope: "/panitia" })
        .catch(() => {
          // Abaikan jika browser membatasi SW
        });
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowIosGuide(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      clearTimeout(initTimer);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (isInstalled) return null;

  // Tampilkan tombol jika browser mendukung prompt native ATAU di iOS Safari
  const canShow = Boolean(deferredPrompt) || isIos;
  if (!canShow) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => null);
      if (choice?.outcome === "accepted") {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIos) {
      setShowIosGuide((v) => !v);
    }
  };

  return (
    <div className={compact ? "relative" : "space-y-2"}>
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className={
          compact
            ? "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-emerald-800 text-white text-[11px] font-bold shadow-xs transition cursor-pointer shrink-0"
            : "w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition cursor-pointer"
        }
      >
        {compact ? (
          <Download className="w-3.5 h-3.5" />
        ) : (
          <Smartphone className="w-4 h-4" />
        )}
        <span>{compact ? "Install App" : "Install Aplikasi Panitia"}</span>
      </button>

      {showIosGuide && isIos && (
        <div
          className={
            compact
              ? "absolute right-0 top-11 z-50 w-64 rounded-2xl bg-slate-900 text-white p-3.5 shadow-xl border border-slate-700 text-[11px] space-y-1.5"
              : "rounded-xl bg-slate-900 text-white p-3 text-[11px] space-y-1.5"
          }
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-emerald-300">
              Cara Install di iPhone / iPad
            </span>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-slate-200 leading-relaxed">
            1. Ketuk ikon <strong>Share (↑)</strong> di menu bawah Safari.
          </p>
          <p className="text-slate-200 leading-relaxed">
            2. Pilih <strong>Tambah ke Layar Utama</strong> (<em>Add to Home Screen</em>).
          </p>
        </div>
      )}
    </div>
  );
}
