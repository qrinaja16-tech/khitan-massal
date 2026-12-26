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
  const [layoutMode, setLayoutMode] = useState<
    "POSTER_1" | "A5_2UP" | "CARDS_16"
  >("POSTER_1");

  useEffect(() => {
    if (!resolvedUrl) return;
    let active = true;
    QRCode.toDataURL(resolvedUrl, {
      width: 1400,
      margin: 2,
      errorCorrectionLevel: "H",
      color: {
        dark: "#000000",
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

  const buildPosterA4DataUrl = async (): Promise<string | null> => {
    if (!qrDataUrl) return null;
    // Render poster ukuran A4 asli 300 DPI (Portrait 2480x3508, atau Landscape 3508x2480 untuk A5 2-up)
    const W = layoutMode === "A5_2UP" ? 3508 : 2480;
    const H = layoutMode === "A5_2UP" ? 2480 : 3508;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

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

    // Helper gambar logo Adverta Media vektor tajam (bukan teks "/I")
    const drawAdvertaMark = (x: number, y: number, size: number) => {
      ctx.save();
      ctx.fillStyle = "#000000";
      drawRoundedRect(x, y, size, size, size * 0.22);
      ctx.fill();
      ctx.translate(x + size * 0.16, y + size * 0.16);
      const s = (size * 0.68) / 128;
      ctx.scale(s, s);
      ctx.fillStyle = "#FFFFFF";
      // Bentuk /I resmi AdvertaLogoMark
      ctx.beginPath();
      ctx.moveTo(70, 22);
      ctx.lineTo(70, 66);
      ctx.lineTo(50, 106);
      ctx.lineTo(28, 106);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(78, 22, 22, 84);
      ctx.restore();
    };

    // MODE A5 2-UP (1 LEMBAR A4 LANDSCAPE DIBAGI 2 POSTER A5)
    if (layoutMode === "A5_2UP") {
      const halfW = W / 2;
      // Garis potong tengah vertikal putus-putus
      ctx.save();
      ctx.setLineDash([18, 14]);
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(halfW, 40);
      ctx.lineTo(halfW, H - 40);
      ctx.stroke();
      ctx.restore();

      for (let side = 0; side < 2; side++) {
        const ox = side * halfW;
        const pad = 70;
        const cw = halfW - pad * 2;
        const ch = H - pad * 2;
        const cx = ox + pad;
        const cy = pad;
        const midX = ox + halfW / 2;

        // Bingkai luar A5
        ctx.strokeStyle = "#CBD5E1";
        ctx.lineWidth = 6;
        drawRoundedRect(cx, cy, cw, ch, 44);
        ctx.stroke();

        // 2 Logo Resmi
        ctx.fillStyle = "#F8FAFC";
        ctx.strokeStyle = "#CBD5E1";
        ctx.lineWidth = 4;
        drawRoundedRect(midX - 185, cy + 75, 370, 145, 32);
        ctx.fill();
        ctx.stroke();

        if (logoAlfatih) {
          ctx.save();
          drawRoundedRect(midX - 148, cy + 94, 108, 108, 20);
          ctx.clip();
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(midX - 148, cy + 94, 108, 108);
          ctx.drawImage(logoAlfatih, midX - 148, cy + 94, 108, 108);
          ctx.restore();
        }
        ctx.fillStyle = "#64748B";
        ctx.font = "700 40px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("×", midX, cy + 162);
        drawAdvertaMark(midX + 40, cy + 94, 108);

        // Tipografi
        ctx.fillStyle = "#475569";
        ctx.font = "800 30px sans-serif";
        ctx.fillText("GALERI FOTO RESMI • REAL-TIME HD", midX, cy + 300);

        ctx.fillStyle = "#000000";
        ctx.font = "900 84px sans-serif";
        ctx.fillText("SCAN UNTUK LIHAT", midX, cy + 415);
        ctx.fillText("FOTO-FOTO", midX, cy + 510);

        ctx.fillStyle = "#1E293B";
        ctx.font = "700 32px sans-serif";
        ctx.fillText(
          "Khitan Massal Al Fatih • 26 Desember 2026",
          midX,
          cy + 585
        );

        // QR Code tajam
        const qrBox = 1040;
        const qx = midX - qrBox / 2;
        const qy = cy + 655;
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = 10;
        drawRoundedRect(qx, qy, qrBox, qrBox, 44);
        ctx.fill();
        ctx.stroke();

        if (qrImg) {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(qrImg, qx + 48, qy + 48, qrBox - 96, qrBox - 96);
          ctx.restore();
        }

        const cLogo = 175;
        ctx.fillStyle = "#FFFFFF";
        drawRoundedRect(
          midX - cLogo / 2 - 20,
          qy + qrBox / 2 - cLogo / 2 - 20,
          cLogo + 40,
          cLogo + 40,
          36
        );
        ctx.fill();
        drawAdvertaMark(midX - cLogo / 2, qy + qrBox / 2 - cLogo / 2, cLogo);

        // 3 Langkah
        const steps = [
          ["01", "Scan Google", "Google Lens"],
          ["02", "Cari Nama", "Nama anak"],
          ["03", "Unduh HD", "1–5 pose"],
        ];
        const sW = 440;
        const sH = 190;
        const sGap = 36;
        const sStart = midX - (sW * 3 + sGap * 2) / 2;
        const sY = cy + 1775;
        steps.forEach(([num, t, sub], i) => {
          const sx = sStart + i * (sW + sGap);
          ctx.fillStyle = "#F8FAFC";
          ctx.strokeStyle = "#E2E8F0";
          ctx.lineWidth = 3;
          drawRoundedRect(sx, sY, sW, sH, 24);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#94A3B8";
          ctx.font = "800 24px monospace";
          ctx.fillText(num, sx + sW / 2, sY + 48);
          ctx.fillStyle = "#0F172A";
          ctx.font = "800 34px sans-serif";
          ctx.fillText(t, sx + sW / 2, sY + 106);
          ctx.fillStyle = "#64748B";
          ctx.font = "600 26px sans-serif";
          ctx.fillText(sub, sx + sW / 2, sY + 152);
        });

        // Footer
        ctx.fillStyle = "#0F172A";
        ctx.font = "800 32px sans-serif";
        ctx.fillText(
          "Yayasan Cahaya Teladan Al Fatih × Adverta Media",
          midX,
          cy + 2085
        );
        ctx.fillStyle = "#475569";
        ctx.font = "700 30px monospace";
        ctx.fillText(resolvedUrl, midX, cy + 2145);

        ctx.fillStyle = "#047857";
        ctx.font = "700 28px sans-serif";
        ctx.fillText(
          "Bingung cara scan atau cari foto? Hubungi petugas di lokasi, kami siap membantu!",
          midX,
          cy + 2215
        );
      }
      return canvas.toDataURL("image/png");
    }

    // MODE 16 KARTU (4 KOLOM x 4 BARIS = 16 KARTU PER LEMBAR A4)
    if (layoutMode === "CARDS_16") {
      const cols = 4;
      const rows = 4;
      const pad = 64;
      const cellW = (W - pad * 2) / cols;
      const cellH = (H - pad * 2) / rows;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = pad + c * cellW;
          const y = pad + r * cellH;
          const innerPad = 18;
          const cx = x + innerPad;
          const cy = y + innerPad;
          const cw = cellW - innerPad * 2;
          const ch = cellH - innerPad * 2;

          // Garis potong putus-putus luar
          ctx.save();
          ctx.setLineDash([12, 10]);
          ctx.strokeStyle = "#CBD5E1";
          ctx.lineWidth = 3;
          ctx.strokeRect(x, y, cellW, cellH);
          ctx.restore();

          // Kartu putih bersih elegan (hemat tinta & logo hitam langsung tajam!)
          ctx.fillStyle = "#FFFFFF";
          ctx.strokeStyle = "#CBD5E1";
          ctx.lineWidth = 4;
          drawRoundedRect(cx, cy, cw, ch, 26);
          ctx.fill();
          ctx.stroke();

          // Garis aksen tipis di atas kartu
          ctx.save();
          drawRoundedRect(cx, cy, cw, 16, 24);
          ctx.clip();
          ctx.fillStyle = "#047857";
          ctx.fillRect(cx, cy, cw, 16);
          ctx.restore();

          // 2 Logo resmi di atas background PUTIH bersih (kontras 100%)
          if (logoAlfatih) {
            ctx.save();
            drawRoundedRect(cx + cw / 2 - 76, cy + 32, 54, 54, 12);
            ctx.clip();
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(cx + cw / 2 - 76, cy + 32, 54, 54);
            ctx.drawImage(logoAlfatih, cx + cw / 2 - 76, cy + 32, 54, 54);
            ctx.restore();
          }
          ctx.fillStyle = "#94A3B8";
          ctx.font = "700 24px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("×", cx + cw / 2, cy + 67);
          drawAdvertaMark(cx + cw / 2 + 22, cy + 32, 54);

          ctx.fillStyle = "#64748B";
          ctx.font = "700 20px sans-serif";
          ctx.fillText("KHITAN MASSAL AL FATIH", cx + cw / 2, cy + 120);

          // Judul kartu besar & jelas terbaca
          ctx.fillStyle = "#0F172A";
          ctx.font = "900 36px sans-serif";
          ctx.fillText("CEK FOTO ANAK", cx + cw / 2, cy + 170);

          // QR Code tajam di tengah kartu
          const qrSize = 376;
          const qx = cx + (cw - qrSize) / 2;
          const qy = cy + 194;
          ctx.fillStyle = "#FFFFFF";
          ctx.strokeStyle = "#0F172A";
          ctx.lineWidth = 4;
          drawRoundedRect(qx - 10, qy - 10, qrSize + 20, qrSize + 20, 22);
          ctx.fill();
          ctx.stroke();

          if (qrImg) {
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(qrImg, qx, qy, qrSize, qrSize);
            ctx.restore();
          }

          // Logo Adverta mini di tengah QR
          const miniSize = 68;
          ctx.fillStyle = "#FFFFFF";
          drawRoundedRect(
            cx + cw / 2 - miniSize / 2 - 8,
            qy + qrSize / 2 - miniSize / 2 - 8,
            miniSize + 16,
            miniSize + 16,
            16
          );
          ctx.fill();
          drawAdvertaMark(
            cx + cw / 2 - miniSize / 2,
            qy + qrSize / 2 - miniSize / 2,
            miniSize
          );

          // Pil petunjuk hijau lembut + URL jelas terbaca
          ctx.fillStyle = "#ECFDF5";
          drawRoundedRect(cx + 36, cy + 602, cw - 72, 46, 23);
          ctx.fill();
          ctx.fillStyle = "#065F46";
          ctx.font = "800 23px sans-serif";
          ctx.fillText("Scan Google • Cari Nama Anak", cx + cw / 2, cy + 633);

          ctx.fillStyle = "#0F172A";
          ctx.font = "700 22px monospace";
          ctx.fillText(
            resolvedUrl.replace(/^https?:\/\//, "").replace(/\/$/, ""),
            cx + cw / 2,
            cy + 686
          );

          ctx.fillStyle = "#047857";
          ctx.font = "700 18px sans-serif";
          ctx.fillText("Bingung? Hubungi petugas di lokasi", cx + cw / 2, cy + 722);
        }
      }
      return canvas.toDataURL("image/png");
    }

    // Bingkai luar tegas bersih
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 8;
    drawRoundedRect(80, 80, W - 160, H - 160, 56);
    ctx.stroke();

    // 2. 2 Logo Resmi di atas
    ctx.fillStyle = "#F8FAFC";
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 5;
    drawRoundedRect(W / 2 - 260, 175, 520, 200, 44);
    ctx.fill();
    ctx.stroke();

    if (logoAlfatih) {
      ctx.save();
      drawRoundedRect(W / 2 - 208, 200, 150, 150, 28);
      ctx.clip();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(W / 2 - 208, 200, 150, 150);
      ctx.drawImage(logoAlfatih, W / 2 - 208, 200, 150, 150);
      ctx.restore();
    }

    ctx.fillStyle = "#64748B";
    ctx.font = "700 54px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("×", W / 2, 295);

    drawAdvertaMark(W / 2 + 58, 200, 150);

    // 3. Tipografi Kontras Tinggi Siap Cetak
    ctx.fillStyle = "#475569";
    ctx.font = "800 42px sans-serif";
    ctx.fillText("GALERI FOTO RESMI • REAL-TIME HD", W / 2, 490);

    ctx.fillStyle = "#000000";
    ctx.font = "900 124px sans-serif";
    ctx.fillText("SCAN UNTUK LIHAT", W / 2, 655);
    ctx.fillText("FOTO-FOTO", W / 2, 795);

    ctx.fillStyle = "#1E293B";
    ctx.font = "700 46px sans-serif";
    ctx.fillText(
      "Khitan Massal Yayasan Cahaya Teladan Al Fatih • 26 Desember 2026",
      W / 2,
      900
    );

    // Garis pemisah tegas
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(W / 2 - 180, 960, 360, 8);

    // 4. Area QR Code Besar Ultra-Tajam (imageSmoothingEnabled = false)
    const qrBoxSize = 1520;
    const qrBoxX = (W - qrBoxSize) / 2;
    const qrBoxY = 1050;

    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 14;
    drawRoundedRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 56);
    ctx.fill();
    ctx.stroke();

    if (qrImg) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(qrImg, qrBoxX + 60, qrBoxY + 60, qrBoxSize - 120, qrBoxSize - 120);
      ctx.restore();
    }

    // Logo Adverta vektor tajam di tengah QR
    const centerLogoSize = 250;
    const cx = W / 2 - centerLogoSize / 2;
    const cy = qrBoxY + qrBoxSize / 2 - centerLogoSize / 2;
    ctx.fillStyle = "#FFFFFF";
    drawRoundedRect(cx - 28, cy - 28, centerLogoSize + 56, centerLogoSize + 56, 52);
    ctx.fill();
    drawAdvertaMark(cx, cy, centerLogoSize);

    // 5. 3 Langkah Minimalis
    const steps = [
      ["01", "Scan Google", "Buka Google Lens"],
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

    ctx.fillStyle = "#047857";
    ctx.font = "700 36px sans-serif";
    ctx.fillText(
      "Bingung cara scan atau cari foto? Silakan hubungi petugas di lokasi, kami siap membantu!",
      W / 2,
      3345
    );

    return canvas.toDataURL("image/png");
  };

  const handleDownloadQr = async () => {
    const dataUrl = await buildPosterA4DataUrl();
    if (!dataUrl) return;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download =
      layoutMode === "CARDS_16"
        ? "Kartu-QR-16in1-A4-Al-Fatih.png"
        : layoutMode === "A5_2UP"
          ? "Poster-QR-A5-2up-A4-Al-Fatih.png"
          : "Poster-A4-QR-Khitan-Massal-Al-Fatih.png";
    link.click();
  };

  const handlePrintA4 = async () => {
    const dataUrl = await buildPosterA4DataUrl();
    if (!dataUrl) {
      window.print();
      return;
    }
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      window.print();
      return;
    }
    const isLandscape = layoutMode === "A5_2UP";
    doc.open();
    doc.write(`<!doctype html><html><head><title>Poster QR</title><style>
      @page { size: ${isLandscape ? "A4 landscape" : "A4 portrait"}; margin: 0; }
      html, body { margin: 0; padding: 0; width: ${isLandscape ? "297mm" : "210mm"}; height: ${isLandscape ? "210mm" : "297mm"}; overflow: hidden; background: #fff; }
      img { width: 100%; height: 100%; object-fit: contain; display: block; }
    </style></head><body><img src="${dataUrl}" /></body></html>`);
    doc.close();
    const img = doc.querySelector("img");
    const triggerPrint = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1500);
    };
    if (img && !img.complete) {
      img.onload = triggerPrint;
    } else {
      setTimeout(triggerPrint, 150);
    }
  };

  return (
    <div className="relative overflow-hidden rounded-3xl bg-white border border-slate-200 shadow-lg flex flex-col justify-between print:w-[210mm] print:min-h-[297mm] print:rounded-none print:border-0 print:shadow-none">
      {/* Switcher Mode: Poster A4 (1 Besar) vs Kartu Bagi 16 (4x4 di 1 A4) */}
      <div className="print:hidden px-5 pt-4 pb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70">
        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
          <button
            type="button"
            onClick={() => setLayoutMode("POSTER_1")}
            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              layoutMode === "POSTER_1"
                ? "bg-slate-950 text-white"
                : "text-slate-600 hover:text-slate-950"
            }`}
          >
            Poster A4 (1 Besar)
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode("A5_2UP")}
            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              layoutMode === "A5_2UP"
                ? "bg-amber-600 text-white"
                : "text-slate-600 hover:text-slate-950"
            }`}
          >
            Poster A5 (2 di 1 A4)
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode("CARDS_16")}
            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              layoutMode === "CARDS_16"
                ? "bg-emerald-700 text-white"
                : "text-slate-600 hover:text-slate-950"
            }`}
          >
            Kartu Bagi 16 (4×4)
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handlePrintA4()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>
            {layoutMode === "CARDS_16"
              ? "Cetak 16 Kartu (A4)"
              : layoutMode === "A5_2UP"
                ? "Cetak 2 Poster A5 (A4)"
                : "Cetak A4"}
          </span>
        </button>
      </div>

      {layoutMode === "A5_2UP" ? (
        <div className="p-4 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[0, 1].map((side) => (
              <div
                key={side}
                className="rounded-2xl border-2 border-dashed border-slate-300 p-2 bg-white"
              >
                <div className="rounded-xl border border-slate-200 p-4 flex flex-col items-center text-center space-y-2.5 bg-white">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-50 border border-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/logo-alfatih.jpg"
                      alt="Al Fatih"
                      className="w-7 h-7 rounded-lg object-cover bg-white border border-slate-200"
                    />
                    <span className="text-slate-400 text-xs font-bold">×</span>
                    <div className="w-7 h-7 rounded-lg bg-slate-950 text-white p-1 flex items-center justify-center">
                      <AdvertaLogoMark className="w-full h-full" />
                    </div>
                  </div>
                  <div>
                    <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                      Galeri Foto Resmi • Real-time HD
                    </p>
                    <h3 className="text-base font-black text-slate-950 uppercase leading-tight mt-0.5">
                      Scan untuk Lihat Foto-Foto
                    </h3>
                    <p className="text-[10px] font-semibold text-slate-500">
                      Khitan Massal Al Fatih • 26 Des 2026
                    </p>
                  </div>
                  {qrDataUrl && (
                    <div className="relative p-2.5 rounded-2xl border-2 border-slate-950 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrDataUrl}
                        alt="QR A5"
                        className="w-40 h-40 object-contain"
                      />
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-xl bg-white p-1 shadow flex items-center justify-center">
                        <div className="w-full h-full rounded-lg bg-slate-950 text-white p-1.5 flex items-center justify-center">
                          <AdvertaLogoMark className="w-full h-full" />
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5 w-full text-[9px]">
                    <div className="rounded-lg bg-slate-50 border border-slate-200 py-1.5">
                      <p className="font-extrabold text-slate-900">01 Scan Google</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 py-1.5">
                      <p className="font-extrabold text-slate-900">02 Cari</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 py-1.5">
                      <p className="font-extrabold text-slate-900">03 Unduh</p>
                    </div>
                  </div>
                  <p className="text-[9px] font-mono font-bold text-slate-600">
                    {resolvedUrl}
                  </p>
                  <p className="text-[9px] font-bold text-emerald-700">
                    Bingung cara scan atau cari foto? Hubungi petugas di lokasi, kami siap membantu!
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 print:hidden">
            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Unduh 2 Poster A5 (.PNG 300 DPI)
            </button>
            <button
              type="button"
              onClick={() => void handlePrintA4()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-extrabold transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Cetak 2 Poster A5 ke Printer (A4)
            </button>
          </div>
        </div>
      ) : layoutMode === "CARDS_16" ? (
        <div className="p-4 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {Array.from({ length: 16 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-dashed border-slate-300 p-1 bg-white"
              >
                <div className="rounded-lg border border-slate-300 overflow-hidden flex flex-col items-center text-center bg-white">
                  <div className="w-full h-1 bg-emerald-700" />
                  <div className="w-full pt-1.5 px-1 flex flex-col items-center gap-0.5">
                    <div className="flex items-center gap-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/logo-alfatih.jpg"
                        alt="Al Fatih"
                        className="w-4 h-4 rounded object-cover bg-white border border-slate-200"
                      />
                      <span className="text-[8px] text-slate-400">×</span>
                      <div className="w-4 h-4 rounded bg-slate-950 text-white p-0.5 flex items-center justify-center">
                        <AdvertaLogoMark className="w-full h-full" />
                      </div>
                    </div>
                    <span className="text-[6px] font-bold text-slate-500 tracking-wider">
                      KHITAN MASSAL AL FATIH
                    </span>
                  </div>
                  <p className="text-[8.5px] font-black text-slate-950 mt-0.5">
                    CEK FOTO ANAK
                  </p>
                  {qrDataUrl && (
                    <div className="relative my-1 w-16 h-16 p-0.5 rounded-md border border-slate-900 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrDataUrl}
                        alt="QR"
                        className="w-full h-full object-contain"
                      />
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded bg-white p-0.5 flex items-center justify-center">
                        <div className="w-full h-full rounded-[2px] bg-slate-950 text-white p-0.5 flex items-center justify-center">
                          <AdvertaLogoMark className="w-full h-full" />
                        </div>
                      </div>
                    </div>
                  )}
                  <p className="text-[6.5px] font-extrabold text-emerald-800 bg-emerald-50 rounded-full px-1.5 py-0.5 leading-tight">
                    Scan Google • Cari Nama
                  </p>
                  <p className="text-[6px] font-mono font-bold text-slate-700 pb-1.5 pt-0.5 truncate max-w-full px-1">
                    adverta-khitan.vercel.app
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 print:hidden">
            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Unduh 16 Kartu A4 (.PNG 300 DPI)
            </button>
            <button
              type="button"
              onClick={() => void handlePrintA4()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-extrabold transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Cetak 16 Kartu ke Printer (A4)
            </button>
          </div>
        </div>
      ) : (
      <>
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
              ["01", "Scan Google", "Buka Google Lens"],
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
            <p className="mt-2 text-xs font-bold text-emerald-700">
              Bingung cara scan atau cari foto? Silakan hubungi petugas di lokasi, kami siap membantu!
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
            onClick={() => void handlePrintA4()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak Poster
          </button>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
