import { prisma } from "@/lib/prisma";

export interface CustomPriceEntry {
  singlePrice?: number;
  bundlePrice?: number;
}

export type CustomPriceMap = Record<string, CustomPriceEntry>;

const CUSTOM_PRICE_ROW_ID = "custom_prices_v1";

export function normalizePriceKey(input: {
  participantName?: string | null;
  queueCode: string;
}): string {
  return (input.participantName || input.queueCode)
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export async function getCustomPriceMap(): Promise<CustomPriceMap> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { id: CUSTOM_PRICE_ROW_ID },
      select: { umumClosedMessage: true },
    });
    if (!row?.umumClosedMessage) return {};
    const parsed = JSON.parse(row.umumClosedMessage);
    return parsed && typeof parsed === "object"
      ? (parsed as CustomPriceMap)
      : {};
  } catch {
    return {};
  }
}

export async function saveCustomPriceMap(map: CustomPriceMap): Promise<void> {
  const serialized = JSON.stringify(map);
  await prisma.appSetting.upsert({
    where: { id: CUSTOM_PRICE_ROW_ID },
    create: {
      id: CUSTOM_PRICE_ROW_ID,
      umumClosedMessage: serialized,
    },
    update: {
      umumClosedMessage: serialized,
    },
  });
}
