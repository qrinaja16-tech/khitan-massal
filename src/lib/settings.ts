import { prisma } from "@/lib/prisma";
import { getPhotoDownloadPrice } from "@/lib/midtrans";

export interface AppSettingsDto {
  photoPrice: number;
  medicalWhatsapp: string;
}

const CACHE_TTL_MS = 5000;
let cachedSettings: { value: AppSettingsDto; expiresAt: number } | null = null;

function getDefaultMedicalWa(): string {
  const raw = (process.env.NEXT_PUBLIC_MEDICAL_WA || "6281234567890").replace(
    /\D/g,
    ""
  );
  return raw.length >= 8 ? raw : "6281234567890";
}

export async function getAppSettings(
  forceFresh = false
): Promise<AppSettingsDto> {
  if (!forceFresh && cachedSettings && cachedSettings.expiresAt > Date.now()) {
    return cachedSettings.value;
  }

  const defaultPrice = getPhotoDownloadPrice();
  const defaultWa = getDefaultMedicalWa();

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
        },
      });
    }

    const result: AppSettingsDto = {
      photoPrice: row.photoPrice,
      medicalWhatsapp: row.medicalWhatsapp,
    };
    cachedSettings = { value: result, expiresAt: Date.now() + CACHE_TTL_MS };
    return result;
  } catch {
    if (cachedSettings) return cachedSettings.value;
    return {
      photoPrice: defaultPrice,
      medicalWhatsapp: defaultWa,
    };
  }
}

export async function updateAppSettings(input: {
  photoPrice?: number;
  medicalWhatsapp?: string;
}): Promise<AppSettingsDto> {
  const current = await getAppSettings(true);
  const nextPrice =
    input.photoPrice !== undefined ? input.photoPrice : current.photoPrice;
  const nextWa =
    input.medicalWhatsapp !== undefined
      ? input.medicalWhatsapp
      : current.medicalWhatsapp;

  const saved = await prisma.appSetting.upsert({
    where: { id: "default" },
    update: {
      photoPrice: nextPrice,
      medicalWhatsapp: nextWa,
    },
    create: {
      id: "default",
      photoPrice: nextPrice,
      medicalWhatsapp: nextWa,
    },
  });

  const result: AppSettingsDto = {
    photoPrice: saved.photoPrice,
    medicalWhatsapp: saved.medicalWhatsapp,
  };
  cachedSettings = { value: result, expiresAt: Date.now() + CACHE_TTL_MS };
  return result;
}
