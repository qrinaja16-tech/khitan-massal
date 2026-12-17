import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/jwt";

function isPublicApiRequest(request: NextRequest): boolean {
  const { pathname, searchParams } = request.nextUrl;
  const method = request.method.toUpperCase();

  if (pathname === "/api/auth/login" || pathname === "/api/auth/logout") {
    return true;
  }
  if (method === "GET" && pathname === "/api/photos") {
    return searchParams.get("scope") !== "all";
  }
  if (
    method === "GET" &&
    /^\/api\/photos\/[^/]+\/download$/.test(pathname)
  ) {
    return true;
  }
  if (method === "POST" && pathname === "/api/activity/visit") {
    return true;
  }
  if (method === "GET" && pathname === "/api/visitor/auth") {
    return true;
  }
  if (
    (method === "GET" || method === "POST" || method === "DELETE") &&
    /^\/api\/photos\/[^/]+\/social$/.test(pathname)
  ) {
    return true;
  }
  if (method === "POST" && pathname === "/api/payments/qris") {
    return true;
  }
  if (method === "GET" && /^\/api\/payments\/[^/]+\/status$/.test(pathname)) {
    return true;
  }
  if (method === "POST" && pathname === "/api/payments/webhook") {
    return true;
  }
  if (method === "GET" && pathname === "/api/settings") {
    return true;
  }
  if (
    (method === "GET" || method === "OPTIONS" || method === "PATCH") &&
    pathname === "/api/umum"
  ) {
    // PATCH diverifikasi langsung di route (cookie Admin atau Bearer token Penyelenggara)
    return true;
  }
  if (
    (method === "POST" || method === "OPTIONS") &&
    (pathname === "/api/umum/visit" || pathname === "/api/umum/organizer/login")
  ) {
    return true;
  }

  return false;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/") && isPublicApiRequest(request)) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  // 1. Proteksi semua rute API terproteksi (Zero-Trust)
  if (pathname.startsWith("/api/")) {
    if (!session) {
      return NextResponse.json(
        { error: "Tidak terautentikasi. Silakan login terlebih dahulu." },
        { status: 401 }
      );
    }

    const adminOnlyApi =
      pathname.startsWith("/api/admin") ||
      pathname.startsWith("/api/users") ||
      pathname.startsWith("/api/printers") ||
      pathname.startsWith("/api/activity") ||
      /^\/api\/photos\/[^/]+\/twibbon$/.test(pathname) ||
      (pathname.startsWith("/api/photos/") && request.method === "DELETE") ||
      (pathname.startsWith("/api/sessions") && request.method !== "GET") ||
      (pathname.startsWith("/api/settings") && request.method !== "GET") ||
      (pathname === "/api/umum" && request.method !== "GET");

    if (adminOnlyApi && session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Akses ditolak. Memerlukan hak Admin." },
        { status: 403 }
      );
    }

    return NextResponse.next();
  }

  // 2. Proteksi halaman /admin (ADMIN only)
  if (pathname.startsWith("/admin")) {
    if (!session || session.role !== "ADMIN") {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      loginUrl.searchParams.set("required", "ADMIN");
      return NextResponse.redirect(loginUrl);
    }
  }

  // 3. Proteksi halaman /panitia (PANITIA atau ADMIN)
  if (pathname.startsWith("/panitia")) {
    if (!session || (session.role !== "PANITIA" && session.role !== "ADMIN")) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      loginUrl.searchParams.set("required", "PANITIA");
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/panitia/:path*", "/api/:path*"],
};
