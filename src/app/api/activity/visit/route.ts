import { NextResponse } from "next/server";
import { recordActivity } from "@/lib/activity";
import { getCurrentSession } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const session = await getCurrentSession();
    await recordActivity({
      action: "Buka Galeri Publik",
      category: "VISIT",
      actor: session?.name || "Pengunjung Publik",
      role: session?.role || "USER",
      detail: "Membuka halaman utama galeri foto Khitan Massal",
      request,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
