export function formatWibTime(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(date);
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
