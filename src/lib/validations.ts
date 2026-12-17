import { z } from "zod";

/**
 * Mendeteksi payload, tag, atau nama file HTML & PHP (XSS / code injection).
 */
export function containsHtmlOrPhpPayload(input: string): boolean {
  if (!input) return false;
  const lower = input.toLowerCase();
  if (/[<>]/.test(input)) return true;
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(input)) return true;
  if (/<\?|\?>/i.test(input)) return true;
  if (/\.(?:php\d?|phtml|phar|html?|xhtml|shtml|svg|js|jsp|asp|aspx)\b/i.test(lower)) {
    return true;
  }
  if (/(?:javascript|vbscript|php|file|data\s*:\s*text\/html)\s*:/i.test(lower)) {
    return true;
  }
  if (
    /\bon(?:error|load|click|mouseover|focus|submit|input|change|keyup|keydown)\s*=/i.test(
      lower
    )
  ) {
    return true;
  }
  if (
    /<!doctype|<script|<iframe|<object|<embed|<\?php|\b(?:eval|shell_exec|passthru|proc_open|base64_decode|file_get_contents|system)\s*\(/i.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Mendeteksi pola serangan SQL Injection umum (lapisan tambahan selain Prisma parameterized query).
 */
export function containsSqlInjectionPayload(input: string): boolean {
  if (!input) return false;
  const lower = input.toLowerCase();
  if (/\bunion\s+(?:all\s+)?select\b/i.test(lower)) return true;
  if (/;\s*(?:drop|delete|insert|update|alter|truncate|exec|execute|create|replace)\b/i.test(lower)) {
    return true;
  }
  if (/(?:'|"|`)\s*(?:or|and)\s+(?:'?\d+'?\s*=\s*'?\d+'?|true|1=1)/i.test(lower)) {
    return true;
  }
  if (/\/\*[\s\S]*?\*\/|--\s/.test(lower)) return true;
  if (/\b(?:sleep|benchmark|waitfor\s+delay|information_schema|load_file|into\s+outfile)\b/i.test(lower)) {
    return true;
  }
  return false;
}

/**
 * Filter kata kasar, promosi judol/pinjol, dan link URL asing di kolom komentar.
 */
export function containsSpamOrProfanity(input: string): {
  blocked: boolean;
  reason?: string;
} {
  if (!input) return { blocked: false };
  const lower = input.toLowerCase();

  // Blokir tautan/URL asing & nomor spam
  if (
    /(?:https?:\/\/|www\.|wa\.me\/|bit\.ly\/|tinyurl\.com|t\.me\/|s\.id\/|\b[a-z0-9-]+\.(?:com|net|org|id|xyz|site|online|vip|club|top|shop|store|link|io|co)\b)/i.test(
      lower
    )
  ) {
    return {
      blocked: true,
      reason: "Komentar tidak boleh mengandung tautan atau alamat website.",
    };
  }

  // Blokir spam judol / slot / pinjol
  if (
    /\b(?:slot\s*gacor|judol|judi\s*online|maxwin|zeus\s*slot|scatter|togel|sbobet|pragmatic|pinjol|dana\s*kaget|open\s*bo|vcs|bokep|porno)\b/i.test(
      lower
    )
  ) {
    return {
      blocked: true,
      reason: "Komentar terdeteksi mengandung promosi/spam yang tidak diizinkan.",
    };
  }

  // Blokir kata kasar umum (Indonesia & Inggris)
  if (
    /\b(?:anjing|anjg|anjir|bangsat|bgst|bajingan|kontol|kntl|memek|mmk|ngentot|ngntd|jancok|jancuk|cok|goblok|gblk|tolol|bego|pepek|perek|lonte|asu|kampret|tai|taek|brengsek|keparat|fuck|shit|bitch|asshole)\b/i.test(
      lower
    )
  ) {
    return {
      blocked: true,
      reason: "Mohon gunakan bahasa yang sopan pada kolom komentar acara.",
    };
  }

  return { blocked: false };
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

/**
 * Validasi ketat akun pengunjung (Like & Komen) — Anti SQLi, Anti HTML/XSS, Anti PHP.
 */
export const visitorEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(5, "Email terlalu pendek.")
  .max(100, "Email maksimal 100 karakter.")
  .refine((val) => !containsHtmlOrPhpPayload(val), {
    message: "Email ditolak: kode atau file HTML/PHP tidak diizinkan.",
  })
  .refine((val) => !containsSqlInjectionPayload(val), {
    message: "Email ditolak karena mengandung karakter tidak aman.",
  })
  .email("Masukkan alamat email yang valid (contoh: nama@gmail.com).");

export const visitorNameSchema = z
  .string()
  .trim()
  .min(2, "Nama tampilan minimal 2 karakter.")
  .max(40, "Nama tampilan maksimal 40 karakter.")
  .refine((val) => !containsHtmlOrPhpPayload(val), {
    message: "Nama ditolak: kode atau file HTML/PHP tidak diizinkan.",
  })
  .refine((val) => !containsSqlInjectionPayload(val), {
    message: "Nama ditolak karena mengandung karakter tidak aman.",
  })
  .refine((val) => /^[a-zA-Z0-9\s.'-]+$/.test(val), {
    message:
      "Nama hanya boleh berisi huruf, angka, spasi, titik, atau tanda hubung.",
  });

export const visitorLoginSchema = z.object({
  email: visitorEmailSchema,
  name: z
    .string()
    .trim()
    .max(40, "Nama tampilan maksimal 40 karakter.")
    .optional()
    .default("")
    .refine((val) => val === "" || !containsHtmlOrPhpPayload(val), {
      message: "Nama ditolak: kode atau file HTML/PHP tidak diizinkan.",
    })
    .refine((val) => val === "" || !containsSqlInjectionPayload(val), {
      message: "Nama ditolak karena mengandung karakter tidak aman.",
    })
    .refine((val) => val === "" || (val.length >= 2 && /^[a-zA-Z0-9\s.'-]+$/.test(val)), {
      message:
        "Nama minimal 2 karakter dan hanya boleh huruf, angka, spasi, titik, atau tanda hubung.",
    }),
});

export const visitorUpdateNameSchema = z.object({
  name: visitorNameSchema,
});

export const visitorPasswordSchema = z
  .string()
  .min(6, "Password minimal 6 karakter.")
  .max(20, "Password maksimal 20 karakter.")
  .refine((val) => !containsHtmlOrPhpPayload(val), {
    message: "Password ditolak: file atau kode HTML/PHP tidak diizinkan.",
  })
  .refine((val) => !containsSqlInjectionPayload(val), {
    message: "Password ditolak karena mengandung pola tidak aman.",
  });

export const visitorOtpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Kode OTP harus terdiri dari tepat 6 digit angka.");

export const visitorOtpSendSchema = z.object({
  email: visitorEmailSchema,
  purpose: z.enum(["REGISTER", "RESET"]).optional().default("REGISTER"),
});

export const visitorOtpVerifySchema = z.object({
  email: visitorEmailSchema,
  otp: visitorOtpCodeSchema,
  purpose: z.enum(["REGISTER", "RESET"]).optional().default("REGISTER"),
});

export const visitorRegisterSchema = z.object({
  mode: z.literal("register"),
  email: visitorEmailSchema,
  name: visitorNameSchema,
  password: visitorPasswordSchema,
  verificationToken: z.string().trim().min(20, "Token verifikasi OTP tidak valid."),
});

export const visitorPasswordLoginSchema = z.object({
  mode: z.literal("login"),
  email: visitorEmailSchema,
  password: visitorPasswordSchema,
});

export const visitorResetPasswordSchema = z.object({
  mode: z.literal("reset"),
  email: visitorEmailSchema,
  password: visitorPasswordSchema,
  verificationToken: z.string().trim().min(20, "Token verifikasi OTP tidak valid."),
});

export const photoCommentSchema = z
  .string()
  .trim()
  .min(1, "Komentar tidak boleh kosong.")
  .max(100, "Komentar maksimal 100 karakter.")
  .refine((val) => !containsHtmlOrPhpPayload(val), {
    message: "Komentar ditolak: file atau kode HTML/PHP tidak diizinkan.",
  })
  .refine((val) => !containsSqlInjectionPayload(val), {
    message: "Komentar ditolak karena mengandung pola tidak aman.",
  })
  .superRefine((val, ctx) => {
    const check = containsSpamOrProfanity(val);
    if (check.blocked) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          check.reason ||
          "Komentar mengandung kata atau tautan yang tidak diizinkan.",
      });
    }
  });
