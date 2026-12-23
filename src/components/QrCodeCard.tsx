"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, Printer } from "lucide-react";
import { getPublicAppBaseUrl } from "@/lib/participant-url";
import { AdvertaLogoMark } from "@/components/AdvertaLogoMark";

interface QrCodeCardProps {
  targetUrl?: string;
  compact?: boolean;
}

export function QrCodeCard({ targetUrl, compact = false }: QrCodeCardProps) {
  const resolvedUrl = useMemo(
    () => targetUrl || `${getPublicAppBaseUrl()}/`,
    [targetUrl]
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!resolvedUrl) return;
    let active = true;
    QRCode.toDataURL(resolvedUrl, {
      width: 600,
      margin: 2,
      errorCorrectionLevel: "H",
      color: {
        dark: "#0F172A",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [resolvedUrl]);

  const handleCopy = async () => {
    if (!resolvedUrl) return;
    await navigator.clipboard.writeText(resolvedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = "QR-Khitan-Massal-Al-Fatih-26Des2026.png";
    link.click();
  };

  return (
    <div
      className={`bg-white border-2 border-[#047857]/25 rounded-2xl shadow-sm ${
        compact ? "p-5" : "p-6 sm:p-8"
      }`}
    >
      {/* 2 Logo Resmi: Yayasan Al Fatih + Adverta Media */}
      <div className="flex flex-col items-center text-center space-y-3 mb-4">
        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-2xl bg-slate-50 border border-slate-200/90">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-alfatih.jpg"
            alt="Logo Yayasan Cahaya Teladan Al Fatih"
            className="w-11 h-11 rounded-xl object-cover border border-slate-200 bg-white"
          />
          <span className="text-slate-300 font-bold text-sm">×</span>
          <div className="w-11 h-11 rounded-xl bg-slate-950 text-white p-2 flex items-center justify-center">
            <AdvertaLogoMark className="w-full h-full" />
          </div>
        </div>

        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 uppercase">
            Scan untuk Lihat Foto-Foto
          </h2>
          <p className="text-xs sm:text-sm text-[#065F46] font-bold">
            Khitan Massal Al Fatih • Sabtu, 26 Desember 2026
          </p>
        </div>
      </div>

      <div className="my-4 flex flex-col items-center justify-center bg-[#ECFDF5]/60 border-2 border-dashed border-[#047857]/40 rounded-2xl p-6 text-center">
        {qrDataUrl ? (
          <div className="relative inline-block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrDataUrl}
              alt="QR Code Scan untuk Lihat Foto-Foto Khitan Massal Al Fatih"
              className="w-60 h-60 sm:w-72 sm:h-72 rounded-xl bg-white p-3 border border-[#047857]/20 shadow-xs"
            />
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white p-1.5 shadow-md flex items-center justify-center">
              <div className="w-full h-full rounded-xl bg-slate-950 text-white p-2 flex items-center justify-center">
                <AdvertaLogoMark className="w-full h-full" />
              </div>
            </div>
          </div>
        ) : (
          <div className="w-60 h-60 flex items-center justify-center text-sm text-slate-400">
            Membuat QR Code...
          </div>
        )}
        <p className="mt-3 text-xs font-extrabold text-slate-900">
          Yayasan Cahaya Teladan Al Fatih × Adverta Media
        </p>
        <p className="mt-0.5 text-[11px] font-mono text-slate-600 break-all max-w-xs">
          {resolvedUrl}
        </p>
        <div className="mt-3 pt-3 border-t border-emerald-200/80 w-full flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-bold text-emerald-900">
          <span>1. Scan QR</span>
          <span>•</span>
          <span>2. Cari Nama Anak</span>
          <span>•</span>
          <span>3. Pilih &amp; Unduh HD</span>
        </div>
      </div>

      {!compact && (
        <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#FEF3C7]/70 border border-[#D97706]/25 text-[#78350F] text-[11px] font-semibold print:hidden">
          Tips Pasang Poster: Cetak halaman ini & tempel di 3 titik strategis —{" "}
          <span className="font-bold">Meja Registrasi</span>,{" "}
          <span className="font-bold">Area Tunggu Orang Tua</span>, dan{" "}
          <span className="font-bold">Meja Pengambilan Foto</span>.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 print:hidden">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 text-emerald-600" />
              Tersalin
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              Salin Link
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleDownloadQr}
          disabled={!qrDataUrl}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Unduh QR
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Cetak Poster
        </button>
      </div>
    </div>
  );
}
