"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, Printer, QrCode } from "lucide-react";
import { getPublicAppBaseUrl } from "@/lib/participant-url";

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
      <div className="flex items-center gap-2.5 mb-3">
        <div className="w-10 h-10 rounded-xl bg-[#047857] text-white flex items-center justify-center shrink-0">
          <QrCode className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Scan di Sini untuk Unduh Foto JPG GRATIS!
          </h2>
          <p className="text-xs text-[#065F46] font-semibold">
            Khitan Massal Al Fatih • Sabtu, 26 Desember 2026 • Paiton, Probolinggo
          </p>
        </div>
      </div>

      <div className="my-5 flex flex-col items-center justify-center bg-[#ECFDF5]/60 border-2 border-dashed border-[#047857]/40 rounded-2xl p-6 text-center">
        {qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={qrDataUrl}
            alt="QR Code Galeri Foto Khitan Massal Al Fatih 26 Desember 2026"
            className="w-56 h-56 sm:w-64 sm:h-64 rounded-xl bg-white p-2.5 border border-[#047857]/20 shadow-xs"
          />
        ) : (
          <div className="w-56 h-56 flex items-center justify-center text-sm text-slate-400">
            Membuat QR Code...
          </div>
        )}
        <p className="mt-3 text-xs font-bold text-slate-800">
          Yayasan Cahaya Teladan Al Fatih (TK - SDT - PAUD)
        </p>
        <p className="mt-0.5 text-[11px] font-mono text-slate-600 break-all max-w-xs">
          {resolvedUrl}
        </p>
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
