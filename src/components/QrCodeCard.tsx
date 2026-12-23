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

  const handleDownloadQr = async () => {
    if (!qrDataUrl) return;
    // Render poster ukuran A4 asli 300 DPI (2480 x 3508 px) siap cetak langsung
    const W = 2480;
    const H = 3508;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const loadImg = (src: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const img = new window.Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    const [qrImg, logoAlfatih] = await Promise.all([
      loadImg(qrDataUrl),
      loadImg("/logo-alfatih.jpg"),
    ]);

    // 1. Background putih bersih (Clean Editorial A4)
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, W, H);

    const drawRoundedRect = (
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.closePath();
    };

    // Bingkai tipis elegan sekeliling halaman A4
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 6;
    drawRoundedRect(90, 90, W - 180, H - 180, 56);
    ctx.stroke();

    // 2. 2 Logo Resmi di atas (Clean White Pill)
    ctx.fillStyle = "#F8FAFC";
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 4;
    drawRoundedRect(W / 2 - 250, 190, 500, 190, 40);
    ctx.fill();
    ctx.stroke();

    if (logoAlfatih) {
      ctx.save();
      drawRoundedRect(W / 2 - 200, 215, 140, 140, 26);
      ctx.clip();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(W / 2 - 200, 215, 140, 140);
      ctx.drawImage(logoAlfatih, W / 2 - 200, 215, 140, 140);
      ctx.restore();
    }

    ctx.fillStyle = "#94A3B8";
    ctx.font = "600 50px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("×", W / 2, 302);

    ctx.fillStyle = "#0F172A";
    drawRoundedRect(W / 2 + 60, 215, 140, 140, 26);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 76px sans-serif";
    ctx.fillText("/I", W / 2 + 130, 312);

    // 3. Tipografi Bersih & Tegas
    ctx.fillStyle = "#64748B";
    ctx.font = "700 40px sans-serif";
    ctx.fillText("GALERI FOTO RESMI • REAL-TIME HD", W / 2, 500);

    ctx.fillStyle = "#0F172A";
    ctx.font = "900 118px sans-serif";
    ctx.fillText("SCAN UNTUK LIHAT", W / 2, 665);
    ctx.fillText("FOTO-FOTO", W / 2, 795);

    ctx.fillStyle = "#475569";
    ctx.font = "600 44px sans-serif";
    ctx.fillText(
      "Khitan Massal Yayasan Cahaya Teladan Al Fatih • 26 Desember 2026",
      W / 2,
      900
    );

    // Garis pemisah halus
    ctx.fillStyle = "#E2E8F0";
    ctx.fillRect(W / 2 - 220, 965, 440, 6);

    // 4. Area QR Code Besar Minimalis
    const qrBoxSize = 1480;
    const qrBoxX = (W - qrBoxSize) / 2;
    const qrBoxY = 1070;

    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#0F172A";
    ctx.lineWidth = 10;
    drawRoundedRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 56);
    ctx.fill();
    ctx.stroke();

    if (qrImg) {
      ctx.drawImage(qrImg, qrBoxX + 70, qrBoxY + 70, qrBoxSize - 140, qrBoxSize - 140);
    }

    // Logo Adverta di tengah QR
    const centerLogoSize = 240;
    const cx = W / 2 - centerLogoSize / 2;
    const cy = qrBoxY + qrBoxSize / 2 - centerLogoSize / 2;
    ctx.fillStyle = "#FFFFFF";
    drawRoundedRect(cx - 24, cy - 24, centerLogoSize + 48, centerLogoSize + 48, 48);
    ctx.fill();
    ctx.fillStyle = "#0F172A";
    drawRoundedRect(cx, cy, centerLogoSize, centerLogoSize, 36);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 120px sans-serif";
    ctx.fillText("/I", W / 2, cy + 162);

    // 5. 3 Langkah Minimalis
    const steps = [
      ["01", "Scan QR", "Buka kamera HP"],
      ["02", "Cari Nama", "Ketik nama anak"],
      ["03", "Unduh HD", "Pilih 1–5 pose"],
    ];
    const cardW = 630;
    const cardH = 260;
    const gap = 55;
    const startX = (W - (cardW * 3 + gap * 2)) / 2;
    const cardY = 2720;

    steps.forEach(([num, title, sub], i) => {
      const x = startX + i * (cardW + gap);
      ctx.fillStyle = "#F8FAFC";
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 4;
      drawRoundedRect(x, cardY, cardW, cardH, 32);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#94A3B8";
      ctx.font = "800 34px monospace";
      ctx.fillText(num, x + cardW / 2, cardY + 68);

      ctx.fillStyle = "#0F172A";
      ctx.font = "800 48px sans-serif";
      ctx.fillText(title, x + cardW / 2, cardY + 145);

      ctx.fillStyle = "#64748B";
      ctx.font = "500 36px sans-serif";
      ctx.fillText(sub, x + cardW / 2, cardY + 205);
    });

    // 6. Footer Bersih
    ctx.fillStyle = "#0F172A";
    ctx.font = "800 44px sans-serif";
    ctx.fillText("Yayasan Cahaya Teladan Al Fatih × Adverta Media", W / 2, 3175);
    ctx.fillStyle = "#64748B";
    ctx.font = "600 40px monospace";
    ctx.fillText(resolvedUrl, W / 2, 3255);

    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = "Poster-A4-QR-Khitan-Massal-Al-Fatih.png";
    link.click();
  };

  return (
    <div className="relative overflow-hidden rounded-3xl bg-white border border-slate-200 shadow-lg flex flex-col justify-between print:w-[210mm] print:min-h-[297mm] print:rounded-none print:border-0 print:shadow-none">
      {/* Header Clean White + Slate Profesional */}
      <div className="px-6 pt-8 pb-5 text-center border-b border-slate-100">
        <div className="flex flex-col items-center space-y-3.5">
          {/* 2 Logo Resmi */}
          <div className="inline-flex items-center gap-3 px-4 py-2 rounded-2xl bg-slate-50 border border-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-alfatih.jpg"
              alt="Logo Yayasan Cahaya Teladan Al Fatih"
              className="w-11 h-11 rounded-xl object-cover bg-white border border-slate-200"
            />
            <span className="text-slate-400 font-bold text-sm">×</span>
            <div className="w-11 h-11 rounded-xl bg-slate-950 text-white p-2 flex items-center justify-center">
              <AdvertaLogoMark className="w-full h-full" />
            </div>
          </div>

          <span className="inline-block text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">
            Galeri Foto Resmi • Real-time HD
          </span>

          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 uppercase leading-tight">
            Scan untuk Lihat Foto-Foto
          </h2>

          <p className="text-xs sm:text-sm text-slate-500 font-medium">
            Khitan Massal Yayasan Cahaya Teladan Al Fatih • 26 Desember 2026
          </p>
        </div>
      </div>

      {/* Area QR Code Clean Minimalist */}
      <div className={compact ? "p-5" : "p-6 sm:p-8"}>
        <div className="flex flex-col items-center justify-center rounded-3xl bg-slate-50/70 border border-slate-200/90 p-6 sm:p-8 text-center">
          {qrDataUrl ? (
            <div className="relative inline-block p-4 rounded-3xl bg-white border-2 border-slate-900 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="QR Code Scan untuk Lihat Foto-Foto Khitan Massal Al Fatih"
                className="w-60 h-60 sm:w-72 sm:h-72 rounded-xl"
              />
              <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-white p-1.5 shadow-md flex items-center justify-center">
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

          {/* 3 Langkah Minimalis */}
          <div className="mt-6 grid grid-cols-3 gap-2.5 w-full max-w-md">
            {[
              ["01", "Scan QR", "Buka kamera HP"],
              ["02", "Cari Nama", "Ketik nama anak"],
              ["03", "Unduh HD", "Pilih 1–5 pose"],
            ].map(([num, title, sub]) => (
              <div
                key={num}
                className="rounded-2xl bg-white border border-slate-200/80 px-2.5 py-3"
              >
                <span className="font-mono text-[10px] font-extrabold text-slate-400 block mb-0.5">
                  {num}
                </span>
                <p className="text-xs font-extrabold text-slate-900">{title}</p>
                <p className="text-[10px] text-slate-500">{sub}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-200/80 w-full">
            <p className="text-xs font-extrabold text-slate-900">
              Yayasan Cahaya Teladan Al Fatih × Adverta Media
            </p>
            <p className="mt-0.5 text-[11px] font-mono font-semibold text-slate-500 break-all">
              {resolvedUrl}
            </p>
          </div>
        </div>

        {!compact && (
          <div className="mt-4 mb-4 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold print:hidden">
            Tips Cetak A4: Klik <strong>Cetak Poster</strong> → pilih ukuran{" "}
            <strong>A4</strong> → centang <strong>Background graphics</strong>{" "}
            agar warna emerald &amp; aksen emas ikut tercetak tajam.
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 print:hidden">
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
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Unduh Poster A4 (.PNG)
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak Poster
          </button>
        </div>
      </div>
    </div>
  );
}
