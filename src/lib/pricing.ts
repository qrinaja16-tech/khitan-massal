/**
 * Default batas masa unduh gratis:
 * Sabtu, 26 Desember 2026 pukul 17:00 WIB (setelahnya otomatis berbayar QRIS).
 */
export const DEFAULT_FREE_UNTIL_ISO = "2026-12-26T17:00:00+07:00";

export interface PricingScheduleInput {
  photoPrice: number;
  freeUntilEnabled: boolean;
  freeUntilAt: string | null;
}

export function isFreeWindowActive(
  input: Pick<PricingScheduleInput, "freeUntilEnabled" | "freeUntilAt">,
  nowMs = Date.now()
): boolean {
  if (!input.freeUntilEnabled || !input.freeUntilAt) return false;
  const deadlineMs = new Date(input.freeUntilAt).getTime();
  if (!Number.isFinite(deadlineMs)) return false;
  return nowMs < deadlineMs;
}

export function getEffectivePhotoPrice(
  input: PricingScheduleInput,
  nowMs = Date.now()
): number {
  if (input.photoPrice <= 0) return 0;
  if (isFreeWindowActive(input, nowMs)) return 0;
  return input.photoPrice;
}

/**
 * Mengubah ISO Date string menjadi format `YYYY-MM-DDTHH:mm` zona WIB (UTC+7)
 * untuk nilai input `<input type="datetime-local" />`.
 */
export function isoToWibDatetimeLocal(iso: string | null): string {
  const targetIso = iso || DEFAULT_FREE_UNTIL_ISO;
  const d = new Date(targetIso);
  if (Number.isNaN(d.getTime())) return "2026-12-26T17:00";
  // Geser ke UTC+7 lalu format komponen UTC-nya
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const yyyy = wib.getUTCFullYear();
  const mm = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(wib.getUTCDate()).padStart(2, "0");
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mi = String(wib.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

/**
 * Mengubah nilai `<input type="datetime-local" />` (dianggap WIB / UTC+7)
 * menjadi string ISO-8601 yang valid dengan offset `+07:00`.
 */
export function wibDatetimeLocalToIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(trimmed)) {
    return null;
  }
  const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const iso = `${withSeconds}+07:00`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Format tampilan tanggal & jam WIB yang ramah dibaca pengunjung (mis. "26 Des 2026, 17:00 WIB").
 */
export function formatWibDateTime(iso: string | null): string {
  if (!iso) return "26 Des 2026, 17:00 WIB";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "26 Des 2026, 17:00 WIB";
  const formatted = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(d);
  return `${formatted.replace(".", ":")} WIB`;
}

export function formatRemainingFreeWindow(
  freeUntilAt: string | null,
  nowMs = Date.now()
): string | null {
  if (!freeUntilAt) return null;
  const diffSec = Math.floor((new Date(freeUntilAt).getTime() - nowMs) / 1000);
  if (diffSec <= 0) return null;
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (days > 0) {
    return `${days} hari ${hours} jam`;
  }
  if (hours > 0) {
    return `${hours} jam ${mins} menit`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
