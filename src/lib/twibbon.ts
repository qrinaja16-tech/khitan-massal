import QRCode from "qrcode";

export type TwibbonPresetId =
  | "biru-full"
  | "gala-navy"
  | "teal-modern"
  | "klasik-putih"
  | string;

export interface TwibbonPreset {
  id: TwibbonPresetId;
  label: string;
  primaryColor: string;
  accentColor: string;
  textColor: string;
  badgeBg: string;
  badgeText: string;
  qrColor?: string;
}

export const TWIBBON_PRESETS: TwibbonPreset[] = [
  {
    id: "biru-full",
    label: "Biru Full (Tanpa Hitam)",
    primaryColor: "#0284C7",
    accentColor: "#38BDF8",
    textColor: "#FFFFFF",
    badgeBg: "#0369A1",
    badgeText: "#FFFFFF",
    qrColor: "#0369A1",
  },
  {
    id: "gala-navy",
    label: "Al Fatih Emerald",
    primaryColor: "#065F46",
    accentColor: "#D97706",
    textColor: "#FFFFFF",
    badgeBg: "#047857",
    badgeText: "#FFFFFF",
    qrColor: "#0F172A",
  },
  {
    id: "teal-modern",
    label: "Gala Navy",
    primaryColor: "#1E3A8A",
    accentColor: "#10B981",
    textColor: "#FFFFFF",
    badgeBg: "#059669",
    badgeText: "#FFFFFF",
    qrColor: "#0F172A",
  },
  {
    id: "klasik-putih",
    label: "Klasik Putih",
    primaryColor: "#FFFFFF",
    accentColor: "#0284C7",
    textColor: "#0369A1",
    badgeBg: "#0284C7",
    badgeText: "#FFFFFF",
    qrColor: "#0369A1",
  },
];

export interface TwibbonTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
}

export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1440;

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Gagal memuat gambar: ${src}`));
    img.src = src;
  });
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

export async function createQrCanvas(
  text: string,
  darkColor = "#0F172A"
): Promise<HTMLCanvasElement> {
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, text, {
    width: 140,
    margin: 1,
    color: {
      dark: darkColor,
      light: "#FFFFFF",
    },
  });
  return qrCanvas;
}

export function drawPresetTwibbonOverlay(
  ctx: CanvasRenderingContext2D,
  presetOrId: string | TwibbonPreset,
  queueCode: string,
  participantName?: string | null,
  cachedQrCanvas?: HTMLCanvasElement | null,
  includeQrAndInfo = true
) {
  const preset =
    typeof presetOrId === "string"
      ? TWIBBON_PRESETS.find((p) => p.id === presetOrId) ?? TWIBBON_PRESETS[0]
      : presetOrId;

  const w = CANVAS_WIDTH;
  const h = CANVAS_HEIGHT;
  const sideBorder = 34;
  const topBorder = 40;
  const bottomBarHeight = 224;

  ctx.save();
  ctx.fillStyle = preset.primaryColor;

  ctx.fillRect(0, 0, w, topBorder);
  ctx.fillRect(0, 0, sideBorder, h);
  ctx.fillRect(w - sideBorder, 0, sideBorder, h);
  ctx.fillRect(0, h - bottomBarHeight, w, bottomBarHeight);

  const innerX = sideBorder;
  const innerY = topBorder;
  const innerW = w - sideBorder * 2;
  const innerH = h - topBorder - bottomBarHeight;

  ctx.strokeStyle =
    preset.id === "klasik-putih" ? "#CBD5E1" : "rgba(255,255,255,0.28)";
  ctx.lineWidth = 4;
  ctx.strokeRect(innerX + 2, innerY + 2, innerW - 4, innerH - 4);

  // Decorative accent stripe
  ctx.fillStyle = preset.accentColor;
  ctx.fillRect(sideBorder, h - bottomBarHeight, innerW, 8);

  if (includeQrAndInfo) {
    // Event & Location Typography on Left
    ctx.fillStyle = preset.textColor;
    ctx.textBaseline = "middle";

    ctx.font = "800 36px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("KHITAN MASSAL GRATIS", 62, h - 162);

    ctx.font = "600 24px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.globalAlpha = preset.id === "klasik-putih" ? 0.8 : 0.92;
    ctx.fillText(
      "Yayasan Cahaya Teladan Al Fatih • Paiton, Probolinggo",
      62,
      h - 114
    );

    ctx.font = "700 24px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.globalAlpha = 1;
    const identityLine = participantName
      ? `26 Des 2026  •  #${queueCode} — ${participantName}`
      : `26 Des 2026  •  #${queueCode}`;
    ctx.fillText(identityLine, 62, h - 68);

    // Scannable QR Code in Bottom-Right (uses cached canvas for 60fps slider)
    if (cachedQrCanvas) {
      const qrSize = 138;
      const qrBoxX = w - 62 - qrSize - 12;
      const qrBoxY = h - bottomBarHeight + 36;

      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, qrBoxX, qrBoxY, qrSize + 12, qrSize + 12, 14);
      ctx.fill();

      ctx.drawImage(cachedQrCanvas, qrBoxX + 6, qrBoxY + 6, qrSize, qrSize);
    }
  }

  ctx.restore();
}

export function renderTwibbonCanvas(options: {
  canvas: HTMLCanvasElement;
  photoImg: HTMLImageElement;
  presetId: string | TwibbonPreset;
  customFrameImg?: HTMLImageElement | null;
  sessionBadgeText: string;
  queueCode: string;
  participantName?: string | null;
  cachedQrCanvas?: HTMLCanvasElement | null;
  includeQrAndInfo?: boolean;
  transform: TwibbonTransform;
}): void {
  const {
    canvas,
    photoImg,
    presetId,
    customFrameImg,
    queueCode,
    participantName,
    cachedQrCanvas,
    includeQrAndInfo = true,
    transform,
  } = options;

  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.save();
  ctx.translate(
    CANVAS_WIDTH / 2 + transform.offsetX,
    CANVAS_HEIGHT / 2 + transform.offsetY
  );
  ctx.rotate((transform.rotationDeg * Math.PI) / 180);

  const isRotated90 = Math.abs(transform.rotationDeg % 180) === 90;
  const imgW = isRotated90 ? photoImg.naturalHeight : photoImg.naturalWidth;
  const imgH = isRotated90 ? photoImg.naturalWidth : photoImg.naturalHeight;

  const coverScale = Math.max(CANVAS_WIDTH / imgW, CANVAS_HEIGHT / imgH);
  const finalScale = coverScale * transform.zoom;

  const drawW = photoImg.naturalWidth * finalScale;
  const drawH = photoImg.naturalHeight * finalScale;

  ctx.drawImage(photoImg, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (customFrameImg) {
    ctx.drawImage(customFrameImg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    if (includeQrAndInfo && cachedQrCanvas) {
      const qrSize = 116;
      const boxX = CANVAS_WIDTH - 48 - qrSize - 12;
      const boxY = CANVAS_HEIGHT - 48 - qrSize - 12;

      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      drawRoundedRect(ctx, boxX, boxY, qrSize + 12, qrSize + 12, 12);
      ctx.fill();
      ctx.drawImage(cachedQrCanvas, boxX + 6, boxY + 6, qrSize, qrSize);
      ctx.restore();
    }
  } else {
    drawPresetTwibbonOverlay(
      ctx,
      presetId,
      queueCode,
      participantName,
      cachedQrCanvas,
      includeQrAndInfo
    );
  }
}

export function canvasToJpgBlob(
  canvas: HTMLCanvasElement,
  quality = 0.94
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Gagal mengekspor canvas ke format JPG."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality
    );
  });
}
