import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

// Cek realtime: apakah nomor/ID panitia terdaftar & aktif?
export async function GET(request: NextRequest) {
  const raw = (request.nextUrl.searchParams.get("id") || "").trim();
  const digits = raw.replace(/\D/g, "");
  const phone = digits.startsWith("62") ? `0${digits.slice(2)}` : digits;
  if (phone.length < 6 || phone.length > 15) {
    return NextResponse.json({ exists: false, valid: false }, { headers: CORS_HEADERS });
  }
  try {
    const user = await prisma.user.findFirst({
      where: { role: { in: ["PANITIA", "ADMIN"] }, OR: [{ phone }, { username: raw }] },
      select: { role: true, panitiaJob: true },
    });
    const disabled = !!user && user.role === "PANITIA" && user.panitiaJob === "NONE";
    return NextResponse.json(
      { exists: !!user && !disabled, disabled, valid: true },
      { headers: CORS_HEADERS }
    );
  } catch {
    return NextResponse.json({ error: "Gagal memeriksa." }, { status: 500, headers: CORS_HEADERS });
  }
}
