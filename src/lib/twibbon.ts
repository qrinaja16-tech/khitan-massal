import QRCode from "qrcode";

export type TwibbonVariant = "publish" | "print";

export const OFFICIAL_PUBLISH_TWIBBON_URL = "/twibbon/twibbon-portrait.png";
export const OFFICIAL_PRINT_TWIBBON_URL = "/twibbon/twibbon-a5.png";

// Exact ratios matching the official PNG assets:
// twibbon-portrait.png: 639 x 1011 (0.6320) -> 1080 x 1708 (0.6323)
export const PUBLISH_CANVAS_WIDTH = 1080;
export const PUBLISH_CANVAS_HEIGHT = 1708;

// twibbon-a5.png: 721 x 1024 (0.7041 ≈ ISO A5 148x210mm) -> 1480 x 2100 (0.7048)
export const PRINT_A5_CANVAS_WIDTH = 1480;
export const PRINT_A5_CANVAS_HEIGHT = 2100;

export const MIN_A5_QR_SIZE_PERCENT = 10;
export const MAX_A5_QR_SIZE_PERCENT = 28;
export const DEFAULT_A5_QR_SIZE_PERCENT = 16;

export interface TwibbonTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
}

export const DEFAULT_TWIBBON_TRANSFORM: TwibbonTransform = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  rotationDeg: 0,
};

export function clampQrSizePercent(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_A5_QR_SIZE_PERCENT;
  }
  return Math.min(
    MAX_A5_QR_SIZE_PERCENT,
    Math.max(MIN_A5_QR_SIZE_PERCENT, Math.round(value))
  );
}

export function getTwibbonCanvasSize(variant: TwibbonVariant): {
  width: number;
  height: number;
} {
  if (variant === "print") {
    return {
      width: PRINT_A5_CANVAS_WIDTH,
      height: PRINT_A5_CANVAS_HEIGHT,
    };
  }
  return {
    width: PUBLISH_CANVAS_WIDTH,
    height: PUBLISH_CANVAS_HEIGHT,
  };
}

export function getOfficialTwibbonUrl(variant: TwibbonVariant): string {
  return variant === "print"
    ? OFFICIAL_PRINT_TWIBBON_URL
    : OFFICIAL_PUBLISH_TWIBBON_URL;
}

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
    width: 480,
    margin: 1,
    errorCorrectionLevel: "M",
    color: {
      dark: darkColor,
      light: "#FFFFFF",
    },
  });
  return qrCanvas;
}

export function renderTwibbonCanvas(options: {
  canvas: HTMLCanvasElement;
  photoImg: HTMLImageElement;
  frameImg?: HTMLImageElement | null;
  variant?: TwibbonVariant;
  cachedQrCanvas?: HTMLCanvasElement | null;
  includeQr?: boolean;
  qrSizePercent?: number;
  transform: TwibbonTransform;
}): void {
  const {
    canvas,
    photoImg,
    frameImg,
    variant = "publish",
    cachedQrCanvas,
    includeQr = false,
    qrSizePercent = DEFAULT_A5_QR_SIZE_PERCENT,
    transform,
  } = options;

  const { width, height } = getTwibbonCanvasSize(variant);
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  // Scale offsets proportionally so slider edits look identical between Publish (1080w) and Print A5 (1480w)
  const offsetScale = width / PUBLISH_CANVAS_WIDTH;

  ctx.save();
  ctx.translate(
    width / 2 + transform.offsetX * offsetScale,
    height / 2 + transform.offsetY * offsetScale
  );
  ctx.rotate((transform.rotationDeg * Math.PI) / 180);

  const isRotated90 = Math.abs(transform.rotationDeg % 180) === 90;
  const imgW = isRotated90 ? photoImg.naturalHeight : photoImg.naturalWidth;
  const imgH = isRotated90 ? photoImg.naturalWidth : photoImg.naturalHeight;

  const coverScale = Math.max(width / imgW, height / imgH);
  const finalScale = coverScale * transform.zoom;

  const drawW = photoImg.naturalWidth * finalScale;
  const drawH = photoImg.naturalHeight * finalScale;

  ctx.drawImage(photoImg, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (frameImg) {
    ctx.drawImage(frameImg, 0, 0, width, height);
  }

  // QR Code KHUSUS untuk versi Print A5 saja, di POJOK KIRI BAWAH dengan Quiet Zone putih tajam
  // dan ukuran dinamis (10% - 28% lebar kertas A5). Tidak pernah tampil pada Publish Portrait.
  if (variant === "print" && includeQr && cachedQrCanvas) {
    const pct = clampQrSizePercent(qrSizePercent);
    const boxSize = Math.round(width * (pct / 100));
    const pad = Math.max(12, Math.round(boxSize * 0.1));
    const qrInner = boxSize - pad * 2;
    const marginX = Math.round(width * 0.03);
    const marginBottom = Math.round(height * 0.022);
    const boxX = marginX;
    const boxY = height - boxSize - marginBottom;

    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.22)";
    ctx.shadowBlur = Math.round(width * 0.012);
    ctx.shadowOffsetY = Math.round(width * 0.004);
    ctx.fillStyle = "#FFFFFF";
    drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, Math.round(boxSize * 0.09));
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = Math.max(3, Math.round(width * 0.0025));
    ctx.stroke();

    // Disable smoothing so QR modules stay razor-sharp & crystal clear when printed
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cachedQrCanvas, boxX + pad, boxY + pad, qrInner, qrInner);
    ctx.restore();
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
