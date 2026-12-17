import { prisma } from "@/lib/prisma";
import { getPhotoDownloadPrice } from "@/lib/midtrans";
import {
  DEFAULT_FREE_UNTIL_ISO,
  getEffectivePhotoPrice,
  isFreeWindowActive,
} from "@/lib/pricing";

export const DEFAULT_UMUM_CLOSED_MESSAGE =
  "Mohon maaf, pendaftaran Khitan Massal Gratis saat ini telah ditutup. Terima kasih atas antusiasme Bapak/Ibu.";

export interface AppSettingsDto {
  photoPrice: number;
  effectivePhotoPrice: number;
  freeUntilEnabled: boolean;
  freeUntilAt: string | null;
  isFreeWindowActive: boolean;
  medicalWhatsapp: string;
  umumIsOpen: boolean;
  umumRegisteredCount: number;
  umumQuota: number;
  umumAdmin1Name: string;
  umumAdmin1Phone: string;
  umumAdmin2Name: string;
  umumAdmin2Phone: string;
  umumClosedMessage: string;
  commentDeleteWindowMinutes: number;
}

interface RawCachedSettings {
  photoPrice: number;
  medicalWhatsapp: string;
  freeUntilEnabled: boolean;
  freeUntilAt: string | null;
  umumIsOpen: boolean;
  umumRegisteredCount: number;
  umumQuota: number;
  umumAdmin1Name: string;
  umumAdmin1Phone: string;
  umumAdmin2Name: string;
  umumAdmin2Phone: string;
  umumClosedMessage: string;
  commentDeleteWindowMinutes: number;
}

const CACHE_TTL_MS = 5000;
let cachedSettings: { value: RawCachedSettings; expiresAt: number } | null =
  null;

function getDefaultMedicalWa(): string {
  const raw = (process.env.NEXT_PUBLIC_MEDICAL_WA || "6281234567890").replace(
    /\D/g,
    ""
  );
  return raw.length >= 8 ? raw : "6281234567890";
}

function enrichSettings(raw: RawCachedSettings): AppSettingsDto {
  const nowMs = Date.now();
  const freeActive = isFreeWindowActive(raw, nowMs);
  const effectivePhotoPrice = getEffectivePhotoPrice(raw, nowMs);
  return {
    photoPrice: raw.photoPrice,
    effectivePhotoPrice,
    freeUntilEnabled: raw.freeUntilEnabled,
    freeUntilAt: raw.freeUntilAt,
    isFreeWindowActive: freeActive,
    medicalWhatsapp: raw.medicalWhatsapp,
    umumIsOpen: raw.umumIsOpen,
    umumRegisteredCount: raw.umumRegisteredCount,
    umumQuota: raw.umumQuota,
    umumAdmin1Name: raw.umumAdmin1Name,
    umumAdmin1Phone: raw.umumAdmin1Phone,
    umumAdmin2Name: raw.umumAdmin2Name,
    umumAdmin2Phone: raw.umumAdmin2Phone,
    umumClosedMessage: raw.umumClosedMessage,
    commentDeleteWindowMinutes: raw.commentDeleteWindowMinutes,
  };
}

export async function getAppSettings(
  forceFresh = false
): Promise<AppSettingsDto> {
  if (!forceFresh && cachedSettings && cachedSettings.expiresAt > Date.now()) {
    return enrichSettings(cachedSettings.value);
  }

  const defaultPrice = getPhotoDownloadPrice();
  const defaultWa = getDefaultMedicalWa();
  const defaultFreeUntilDate = new Date(DEFAULT_FREE_UNTIL_ISO);

  try {
    let row = await prisma.appSetting.findUnique({
      where: { id: "default" },
    });

    if (!row) {
      row = await prisma.appSetting.upsert({
        where: { id: "default" },
        update: {},
        create: {
          id: "default",
          photoPrice: defaultPrice,
          medicalWhatsapp: defaultWa,
          freeUntilEnabled: true,
          freeUntilAt: defaultFreeUntilDate,
          umumIsOpen: true,
          umumRegisteredCount: 82,
          umumQuota: 150,
          umumAdmin1Name: "Bu Tia",
          umumAdmin1Phone: "6283111659962",
          umumAdmin2Name: "Bu Laila",
          umumAdmin2Phone: "6281336946176",
          umumClosedMessage: DEFAULT_UMUM_CLOSED_MESSAGE,
          commentDeleteWindowMinutes: 10,
        },
      });
    }

    const raw: RawCachedSettings = {
      photoPrice: row.photoPrice,
      medicalWhatsapp: row.medicalWhatsapp,
      freeUntilEnabled: row.freeUntilEnabled,
      freeUntilAt: row.freeUntilAt
        ? row.freeUntilAt.toISOString()
        : DEFAULT_FREE_UNTIL_ISO,
      umumIsOpen: row.umumIsOpen,
      umumRegisteredCount: row.umumRegisteredCount,
      umumQuota: row.umumQuota,
      umumAdmin1Name: row.umumAdmin1Name || "Bu Tia",
      umumAdmin1Phone: row.umumAdmin1Phone || "6283111659962",
      umumAdmin2Name: row.umumAdmin2Name || "Bu Laila",
      umumAdmin2Phone: row.umumAdmin2Phone || "6281336946176",
      umumClosedMessage: row.umumClosedMessage || DEFAULT_UMUM_CLOSED_MESSAGE,
      commentDeleteWindowMinutes:
        typeof row.commentDeleteWindowMinutes === "number"
          ? row.commentDeleteWindowMinutes
          : 10,
    };

    cachedSettings = { value: raw, expiresAt: Date.now() + CACHE_TTL_MS };
    return enrichSettings(raw);
  } catch {
    if (cachedSettings) return enrichSettings(cachedSettings.value);
    return enrichSettings({
      photoPrice: defaultPrice,
      medicalWhatsapp: defaultWa,
      freeUntilEnabled: true,
      freeUntilAt: DEFAULT_FREE_UNTIL_ISO,
      umumIsOpen: true,
      umumRegisteredCount: 82,
      umumQuota: 150,
      umumAdmin1Name: "Bu Tia",
      umumAdmin1Phone: "6283111659962",
      umumAdmin2Name: "Bu Laila",
      umumAdmin2Phone: "6281336946176",
      umumClosedMessage: DEFAULT_UMUM_CLOSED_MESSAGE,
      commentDeleteWindowMinutes: 10,
    });
  }
}

export async function updateAppSettings(input: {
  photoPrice?: number;
  medicalWhatsapp?: string;
  freeUntilEnabled?: boolean;
  freeUntilAt?: string | null;
  umumIsOpen?: boolean;
  umumRegisteredCount?: number;
  umumQuota?: number;
  umumAdmin1Name?: string;
  umumAdmin1Phone?: string;
  umumAdmin2Name?: string;
  umumAdmin2Phone?: string;
  umumClosedMessage?: string;
  commentDeleteWindowMinutes?: number;
}): Promise<AppSettingsDto> {
  const current = await getAppSettings(true);
  const nextPrice =
    input.photoPrice !== undefined ? input.photoPrice : current.photoPrice;
  const nextWa =
    input.medicalWhatsapp !== undefined
      ? input.medicalWhatsapp
      : current.medicalWhatsapp;
  const nextFreeEnabled =
    input.freeUntilEnabled !== undefined
      ? input.freeUntilEnabled
      : current.freeUntilEnabled;

  let nextFreeAtDate: Date | null = current.freeUntilAt
    ? new Date(current.freeUntilAt)
    : new Date(DEFAULT_FREE_UNTIL_ISO);

  if (input.freeUntilAt !== undefined) {
    if (input.freeUntilAt === null || input.freeUntilAt === "") {
      nextFreeAtDate = null;
    } else {
      const parsed = new Date(input.freeUntilAt);
      if (!Number.isNaN(parsed.getTime())) {
        nextFreeAtDate = parsed;
      }
    }
  }

  const nextUmumIsOpen =
    input.umumIsOpen !== undefined ? input.umumIsOpen : current.umumIsOpen;
  const nextUmumRegisteredCount =
    input.umumRegisteredCount !== undefined
      ? input.umumRegisteredCount
      : current.umumRegisteredCount;
  const nextUmumQuota =
    input.umumQuota !== undefined ? input.umumQuota : current.umumQuota;
  const nextAdmin1Name =
    input.umumAdmin1Name !== undefined
      ? input.umumAdmin1Name
      : current.umumAdmin1Name;
  const nextAdmin1Phone =
    input.umumAdmin1Phone !== undefined
      ? input.umumAdmin1Phone
      : current.umumAdmin1Phone;
  const nextAdmin2Name =
    input.umumAdmin2Name !== undefined
      ? input.umumAdmin2Name
      : current.umumAdmin2Name;
  const nextAdmin2Phone =
    input.umumAdmin2Phone !== undefined
      ? input.umumAdmin2Phone
      : current.umumAdmin2Phone;
  const nextClosedMsg =
    input.umumClosedMessage !== undefined
      ? input.umumClosedMessage
      : current.umumClosedMessage;
  const nextCommentDeleteMins =
    input.commentDeleteWindowMinutes !== undefined
      ? Math.max(0, Math.min(1440, Math.round(input.commentDeleteWindowMinutes)))
      : current.commentDeleteWindowMinutes;

  const saved = await prisma.appSetting.upsert({
    where: { id: "default" },
    update: {
      photoPrice: nextPrice,
      medicalWhatsapp: nextWa,
      freeUntilEnabled: nextFreeEnabled,
      freeUntilAt: nextFreeAtDate,
      umumIsOpen: nextUmumIsOpen,
      umumRegisteredCount: nextUmumRegisteredCount,
      umumQuota: nextUmumQuota,
      umumAdmin1Name: nextAdmin1Name,
      umumAdmin1Phone: nextAdmin1Phone,
      umumAdmin2Name: nextAdmin2Name,
      umumAdmin2Phone: nextAdmin2Phone,
      umumClosedMessage: nextClosedMsg,
      commentDeleteWindowMinutes: nextCommentDeleteMins,
    },
    create: {
      id: "default",
      photoPrice: nextPrice,
      medicalWhatsapp: nextWa,
      freeUntilEnabled: nextFreeEnabled,
      freeUntilAt: nextFreeAtDate,
      umumIsOpen: nextUmumIsOpen,
      umumRegisteredCount: nextUmumRegisteredCount,
      umumQuota: nextUmumQuota,
      umumAdmin1Name: nextAdmin1Name,
      umumAdmin1Phone: nextAdmin1Phone,
      umumAdmin2Name: nextAdmin2Name,
      umumAdmin2Phone: nextAdmin2Phone,
      umumClosedMessage: nextClosedMsg,
      commentDeleteWindowMinutes: nextCommentDeleteMins,
    },
  });

  const raw: RawCachedSettings = {
    photoPrice: saved.photoPrice,
    medicalWhatsapp: saved.medicalWhatsapp,
    freeUntilEnabled: saved.freeUntilEnabled,
    freeUntilAt: saved.freeUntilAt ? saved.freeUntilAt.toISOString() : null,
    umumIsOpen: saved.umumIsOpen,
    umumRegisteredCount: saved.umumRegisteredCount,
    umumQuota: saved.umumQuota,
    umumAdmin1Name: saved.umumAdmin1Name,
    umumAdmin1Phone: saved.umumAdmin1Phone,
    umumAdmin2Name: saved.umumAdmin2Name,
    umumAdmin2Phone: saved.umumAdmin2Phone,
    umumClosedMessage: saved.umumClosedMessage,
    commentDeleteWindowMinutes: saved.commentDeleteWindowMinutes,
  };

  cachedSettings = { value: raw, expiresAt: Date.now() + CACHE_TTL_MS };
  return enrichSettings(raw);
}
