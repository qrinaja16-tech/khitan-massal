import { formatRupiah, formatWibDateTimeShort } from "@/lib/format";

export interface DigitalReceiptPayload {
  orderId: string;
  queueCode: string;
  participantName?: string | null;
  amount: number;
  paidAtIso: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Merender Struk Digital Resmi Adverta Media menjadi gambar PNG tajam (720x1020)
 * lalu memicu unduhan otomatis ke perangkat pengguna.
 */
export async function downloadDigitalReceiptPng(
  payload: DigitalReceiptPayload
): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  try {
    const W = 720;
    const H = 1020;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    // Latar belakang lembut
    ctx.fillStyle = "#F1F5F9";
    ctx.fillRect(0, 0, W, H);

    // Kartu utama putih
    const cardX = 36;
    const cardY = 36;
    const cardW = W - 72;
    const cardH = H - 72;

    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.10)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.restore();

    // Border tipis kartu
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header gelap Adverta Media
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, 200, 32);
    ctx.clip();
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 200);
    grad.addColorStop(0, "#0F172A");
    grad.addColorStop(1, "#064E3B");
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardW, 200);
    ctx.restore();

    // Kotak bawah header agar sudut bawah header lurus
    const gradBottom = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 200);
    gradBottom.addColorStop(0, "#0F172A");
    gradBottom.addColorStop(1, "#064E3B");
    ctx.fillStyle = gradBottom;
    ctx.fillRect(cardX, cardY + 160, cardW, 40);

    // Monogram Logo Adverta Media (minimalis geometris)
    const logoX = cardX + 36;
    const logoY = cardY + 38;
    drawRoundedRect(ctx, logoX, logoY, 64, 64, 16);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.fillStyle = "#0F172A";
    ctx.font = "900 34px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("A", logoX + 32, logoY + 34);

    // Judul Header
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 28px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("ADVERTA MEDIA", logoX + 82, logoY + 30);

    ctx.fillStyle = "#A7F3D0";
    ctx.font = "600 17px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("Dokumentasi Khitan Massal Al Fatih 2026", logoX + 82, logoY + 56);

    // Badge STRUK DIGITAL LUNAS
    const badgeY = cardY + 126;
    drawRoundedRect(ctx, cardX + 36, badgeY, cardW - 72, 48, 14);
    ctx.fillStyle = "rgba(16, 185, 129, 0.22)";
    ctx.fill();
    ctx.strokeStyle = "rgba(110, 231, 183, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#ECFDF5";
    ctx.font = "800 18px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("✓  STRUK DIGITAL RESMI • PEMBAYARAN LUNAS", W / 2, badgeY + 24);

    // Nominal Total Menonjol
    let y = cardY + 242;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#64748B";
    ctx.font = "700 16px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("TOTAL DIBAYAR", W / 2, y);

    y += 52;
    ctx.fillStyle = "#065F46";
    ctx.font = "900 48px system-ui, -apple-system, Segoe UI, sans-serif";
    const totalLabel =
      payload.amount <= 0 ? "Rp 0 (GRATIS)" : formatRupiah(payload.amount);
    ctx.fillText(totalLabel, W / 2, y);

    // Garis putus-putus
    y += 38;
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 36, y);
    ctx.lineTo(cardX + cardW - 36, y);
    ctx.stroke();
    ctx.restore();

    // Detail Transaksi
    const itemLabel = payload.participantName
      ? `#${payload.queueCode} • ${payload.participantName}`
      : `Peserta #${payload.queueCode}`;
    const waktuLabel = `${formatWibDateTimeShort(payload.paidAtIso)} WIB`;
    const metodeLabel =
      payload.amount <= 0 ? "Gratis Masa Hari-H" : "QRIS Midtrans (Otomatis)";

    const rows: Array<[string, string, boolean?]> = [
      ["Status", "LUNAS / TERVERIFIKASI", true],
      ["Nomor Order", payload.orderId || "LUNAS"],
      ["Peserta", itemLabel],
      ["Produk", "File Foto HD Tanpa Watermark (.JPG)"],
      ["Metode Bayar", metodeLabel],
      ["Waktu Bayar", waktuLabel],
    ];

    y += 46;
    const leftX = cardX + 40;
    const rightX = cardX + cardW - 40;
    const maxValWidth = 370;

    for (const [label, value, highlight] of rows) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#64748B";
      ctx.font = "600 18px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillText(label, leftX, y);

      ctx.textAlign = "right";
      ctx.fillStyle = highlight ? "#059669" : "#0F172A";
      ctx.font = highlight
        ? "800 18px system-ui, -apple-system, Segoe UI, sans-serif"
        : "700 18px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillText(truncateText(ctx, value, maxValWidth), rightX, y);

      y += 48;
    }

    // Garis putus-putus bawah
    y += 8;
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 36, y);
    ctx.lineTo(cardX + cardW - 36, y);
    ctx.stroke();
    ctx.restore();

    // Kotak Catatan / Info Resmi
    y += 30;
    drawRoundedRect(ctx, cardX + 36, y, cardW - 72, 112, 18);
    ctx.fillStyle = "#F8FAFC";
    ctx.fill();
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#334155";
    ctx.font = "700 16px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("Terima kasih atas kepercayaan Anda kepada Adverta Media.", W / 2, y + 38);

    ctx.fillStyle = "#64748B";
    ctx.font = "600 15px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("Struk digital ini adalah bukti pembayaran yang sah.", W / 2, y + 64);

    ctx.fillStyle = "#047857";
    ctx.font = "700 15px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("Layanan WA: 0851-7687-1609  •  adverta-khitan.vercel.app", W / 2, y + 92);

    // Convert to PNG Blob & Download
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png")
    );
    if (!blob) return false;

    const safeOrder = (payload.orderId || "LUNAS")
      .replace(/[^a-zA-Z0-9_-]+/g, "")
      .slice(0, 32);
    const safeCode = (payload.queueCode || "FOTO").replace(/[^a-zA-Z0-9_-]+/g, "");
    const fileName = `Struk-Adverta-${safeCode}-${safeOrder}.png`;

    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    return true;
  } catch {
    return false;
  }
}
