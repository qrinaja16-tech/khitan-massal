import { z } from "zod";

/**
 * Mendeteksi payload, tag, atau nama file HTML & PHP (XSS / code injection).
 */
export function containsHtmlOrPhpPayload(input: string): boolean {
  if (!input) return false;
  const lower = input.toLowerCase();
  if (/[<>]/.test(input)) return true;
  if (/[\u0000-\u001F\u007F]/.test(input)) return true;
  if (/<\?|\?>/i.test(input)) return true;
  if (/\.(?:php\d?|phtml|phar|html?|xhtml|shtml|svg)\b/i.test(lower)) return true;
  if (/(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/i.test(lower)) return true;
  if (/\bon(?:error|load|click|mouseover|focus|submit|input)\s*=/i.test(lower)) {
    return true;
  }
  if (/<!doctype|<script|<iframe|<object|<embed|<\?php/i.test(lower)) return true;
  return false;
}

/**
 * Mengecek apakah string login berbentuk nomor telepon (hanya angka, +, -, spasi, tanda kurung).
 */
export function isPhoneLikeInput(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return /^[\d+\-\s()]+$/.test(trimmed) && /\d/.test(trimmed);
}

/**
 * Menghapus tag HTML, karakter kontrol, dan karakter berisiko XSS.
 */
export function sanitizePlainText(input: string): string {
  return input
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[<>`"'\\;]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const loginInputSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Email / No. Telepon / Username minimal 3 karakter.")
    .max(100, "Input login terlalu panjang.")
    .refine((val) => !containsHtmlOrPhpPayload(val), {
      message: "Input ditolak: file atau kode HTML/PHP tidak diizinkan.",
    })
    .refine(
      (val) => {
        if (!isPhoneLikeInput(val)) return true;
        const digits = val.replace(/\D/g, "");
        return digits.length <= 15;
      },
      {
        message: "Nomor telepon maksimal 15 angka.",
      }
    ),
  password: z
    .string()
    .min(6, "Password minimal 6 karakter.")
    .max(20, "Password maksimal 20 karakter.")
    .refine((val) => !containsHtmlOrPhpPayload(val), {
      message: "Password ditolak: file atau kode HTML/PHP tidak diizinkan.",
    }),
});

export const staffPhoneSchema = z
  .string()
  .trim()
  .refine((val) => !containsHtmlOrPhpPayload(val), {
    message: "Nomor telepon ditolak: file atau kode HTML/PHP tidak diizinkan.",
  })
  .refine((val) => /^[\d+\-\s()]+$/.test(val), {
    message: "Nomor telepon hanya boleh berisi angka.",
  })
  .refine(
    (val) => {
      const digits = val.replace(/\D/g, "");
      return digits.length >= 8 && digits.length <= 15;
    },
    {
      message: "Nomor telepon harus terdiri dari 8 sampai maksimal 15 angka.",
    }
  );

export const staffPasswordSchema = z
  .string()
  .min(6, "Password minimal 6 karakter.")
  .max(20, "Password maksimal 20 karakter.")
  .refine((val) => !containsHtmlOrPhpPayload(val), {
    message: "Password ditolak: file atau kode HTML/PHP tidak diizinkan.",
  });

export const participantNameSchema = z
  .string()
  .refine((val) => !containsHtmlOrPhpPayload(val), {
    message: "Nama anak tidak boleh mengandung kode atau file HTML/PHP.",
  })
  .transform((val) => sanitizePlainText(val))
  .refine((val) => val.length <= 50, {
    message: "Nama anak maksimal 50 karakter.",
  })
  .refine((val) => val.length === 0 || /^[a-zA-Z0-9\s.'-]+$/.test(val), {
    message:
      "Nama anak hanya boleh berisi huruf, angka, spasi, titik, atau tanda hubung.",
  });

export const uploadMetadataSchema = z.object({
  participantName: participantNameSchema.optional().default(""),
  parentWhatsapp: z
    .string()
    .trim()
    .max(20)
    .optional()
    .default("")
    .refine((val) => !containsHtmlOrPhpPayload(val), {
      message: "Nomor WhatsApp tidak boleh mengandung kode HTML/PHP.",
    })
    .refine(
      (val) => {
        const digits = val.replace(/\D/g, "");
        return digits.length <= 15;
      },
      {
        message: "Nomor WhatsApp maksimal 15 angka.",
      }
    )
    .transform((val) => {
      const digits = val.replace(/\D/g, "");
      if (digits.length < 8) return null;
      return digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
    }),
  sessionId: z.string().trim().max(64).optional(),
  deviceLabel: z
    .string()
    .optional()
    .default("Outdoor • Kamera / HP")
    .transform(
      (val) => sanitizePlainText(val).slice(0, 80) || "Outdoor • Kamera / HP"
    ),
});

const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "galeri",
  "login",
  "panitia",
  "qr",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
]);

/**
 * Validasi ketat slug URL (Anti-SQL Injection & Path Traversal):
 * Hanya mengizinkan huruf kecil a-z, angka 0-9, dan tanda hubung tunggal.
 */
export const participantSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Format slug tidak valid.")
  .refine((val) => !RESERVED_SLUGS.has(val), "Slug dicadangkan sistem.");

/**
 * Menghasilkan slug URL unik tanpa bentrok nama ganda.
 * Contoh: ("Budi Santoso", 45) -> "budi-santoso-045"
 * URL publik: https://khitan-massal.vercel.app/budi-santoso-045
 */
export function generateParticipantSlug(
  participantName: string | null | undefined,
  queueNumber: number
): string {
  const paddedNum = String(queueNumber).padStart(3, "0");
  const base = sanitizePlainText(participantName || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);

  return base ? `${base}-${paddedNum}` : `peserta-${paddedNum}`;
}
