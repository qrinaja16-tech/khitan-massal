import { prisma } from "@/lib/prisma";
import { getPhotoDownloadPrice } from "@/lib/midtrans";
import {
  DEFAULT_FREE_UNTIL_ISO,
  getEffectivePhotoPrice,
  isFreeWindowActive,
} from "@/lib/pricing";

export interface AppSettingsDto {
  photoPrice: number;
  effectivePhotoPrice: number;
  freeUntilEnabled: boolean;
  freeUntilAt: string | null;
  isFreeWindowActive: boolean;
  medicalWhatsapp: string;
}

interface RawCachedSettings {
  photoPrice: number;
  medicalWhatsapp: string;
  freeUntilEnabled: boolean;
  freeUntilAt: string | null;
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
    });
  }
}

export async function updateAppSettings(input: {
  photoPrice?: number;
  medicalWhatsapp?: string;
  freeUntilEnabled?: boolean;
  freeUntilAt?: string | null;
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

  const saved = await prisma.appSetting.upsert({
    where: { id: "default" },
    update: {
      photoPrice: nextPrice,
      medicalWhatsapp: nextWa,
      freeUntilEnabled: nextFreeEnabled,
      freeUntilAt: nextFreeAtDate,
    },
    create: {
      id: "default",
      photoPrice: nextPrice,
      medicalWhatsapp: nextWa,
      freeUntilEnabled: nextFreeEnabled,
      freeUntilAt: nextFreeAtDate,
    },
  });

  const raw: RawCachedSettings = {
    photoPrice: saved.photoPrice,
    medicalWhatsapp: saved.medicalWhatsapp,
    freeUntilEnabled: saved.freeUntilEnabled,
    freeUntilAt: saved.freeUntilAt ? saved.freeUntilAt.toISOString() : null,
  };

  cachedSettings = { value: raw, expiresAt: Date.now() + CACHE_TTL_MS };
  return enrichSettings(raw);
}
