export function formatWibTime(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export function formatWibDateTimeShort(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const datePart = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
  return `${datePart}, ${formatWibTime(date)}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatQueueCode(num: number): string {
  return `A-${String(num).padStart(3, "0")}`;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Optimizes Cloudinary image URLs for fast gallery thumbnails while preserving
 * full-resolution original URLs for downloads and printing.
 */
export function toCloudinaryThumbUrl(url: string, width = 540): string {
  if (!url || !url.includes("res.cloudinary.com") || !url.includes("/upload/")) {
    return url;
  }
  if (url.includes("/upload/w_") || url.includes("/upload/c_limit,w_")) {
    return url;
  }
  return url.replace("/upload/", `/upload/w_${width},q_auto:good,f_jpg/`);
}

/**
 * Menghasilkan URL pratinjau resolusi rendah dari Cloudinary (tanpa pola teks tebal berulang
 * yang menutupi wajah) agar URL HD bersih tetap aman di server.
 */
export function toCloudinaryProtectedPreviewUrl(
  url: string,
  width = 480
): string {
  if (!url || !url.includes("res.cloudinary.com") || !url.includes("/upload/")) {
    return url;
  }
  if (url.includes("/upload/c_limit,w_") || url.includes("/upload/w_")) {
    return url;
  }
  const transform = `c_limit,w_${width},q_55,f_jpg`;
  return url.replace("/upload/", `/upload/${transform}/`);
}

/**
 * Menghasilkan URL JPEG pratinjau ber-watermark "Adverta Media" langsung dari Cloudinary
 * khusus untuk Open Graph / Preview WhatsApp (<150KB, watermark tertanam permanen di piksel).
 */
export function toCloudinaryWatermarkedOgUrl(url: string): string {
  if (!url || !url.includes("res.cloudinary.com") || !url.includes("/upload/")) {
    return url;
  }
  const cleanBase = url.replace(/\/upload\/(?:[^/]+\/)*(v\d+\/)/, "/upload/$1");
  const wmTransform =
    "c_limit,w_630,q_70,f_jpg/co_rgb:ffffff,l_text:Arial_30_bold:%20%20Adverta%20Media%20%20/e_shadow:40,o_38,a_-28/fl_layer_apply,fl_tiled";
  return cleanBase.replace("/upload/", `/upload/${wmTransform}/`);
}
