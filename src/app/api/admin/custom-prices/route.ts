import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { getCustomPriceMap, saveCustomPriceMap } from "@/lib/custom-prices";

const updateSchema = z.object({
  key: z.string().trim().min(1).max(120),
  singlePrice: z.number().int().min(0).max(5_000_000).nullable().optional(),
  bundlePrice: z.number().int().min(0).max(5_000_000).nullable().optional(),
});

export async function GET() {
  const prices = await getCustomPriceMap();
  return NextResponse.json({ prices }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Input harga tidak valid." }, { status: 400 });
  }

  const key = parsed.data.key.trim().replace(/\s+/g, " ").toLowerCase();
  const map = await getCustomPriceMap();

  const hasSingle =
    typeof parsed.data.singlePrice === "number" &&
    Number.isFinite(parsed.data.singlePrice);
  const hasBundle =
    typeof parsed.data.bundlePrice === "number" &&
    Number.isFinite(parsed.data.bundlePrice);

  if (!hasSingle && !hasBundle) {
    delete map[key];
  } else {
    map[key] = {
      ...(hasSingle ? { singlePrice: parsed.data.singlePrice as number } : {}),
      ...(hasBundle ? { bundlePrice: parsed.data.bundlePrice as number } : {}),
    };
  }

  await saveCustomPriceMap(map);
  return NextResponse.json({ prices: map });
}
