import { z } from "zod";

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
    .max(100, "Input login terlalu panjang."),
  password: z
    .string()
    .min(6, "Password minimal 6 karakter.")
    .max(128, "Password terlalu panjang."),
});

export const participantNameSchema = z
  .string()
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
    .max(25)
    .optional()
    .default("")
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
