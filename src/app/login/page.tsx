"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  LogIn,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { AdvertaLogoMark } from "@/components/AdvertaLogoMark";
import {
  containsHtmlOrPhpPayload,
  isPhoneLikeInput,
} from "@/lib/validations";

const LOCKOUT_STORAGE_KEY = "adverta_login_locked_until_v1";

function formatCountdown(totalSec: number): string {
  const sec = Math.max(0, totalSec);
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(remSec).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(remSec).padStart(2, "0")}`;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");
  const requiredRole = searchParams.get("required");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lockSeconds, setLockSeconds] = useState<number>(0);

  // Pulihkan countdown lockout jika halaman direfresh saat masih terkunci
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(LOCKOUT_STORAGE_KEY);
        if (!saved) return;
        const lockedUntil = Number.parseInt(saved, 10);
        if (Number.isFinite(lockedUntil) && lockedUntil > Date.now()) {
          setLockSeconds(Math.ceil((lockedUntil - Date.now()) / 1000));
        } else {
          sessionStorage.removeItem(LOCKOUT_STORAGE_KEY);
        }
      } catch {
        // Ignore sessionStorage restriction
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const tick = setInterval(() => {
      setLockSeconds((prev) => {
        if (prev <= 1) {
          try {
            sessionStorage.removeItem(LOCKOUT_STORAGE_KEY);
          } catch {
            // Ignore
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [lockSeconds]);

  const handleUsernameChange = (val: string) => {
    if (containsHtmlOrPhpPayload(val)) {
      setError("Input ditolak: file atau kode HTML/PHP tidak diizinkan.");
      return;
    }
    // Jika user mengetik nomor telepon (hanya angka/simbol telepon), batasi maks 15 angka
    if (isPhoneLikeInput(val)) {
      const digits = val.replace(/\D/g, "");
      if (digits.length > 15) {
        setError("Nomor telepon maksimal 15 angka.");
        return;
      }
    }
    setError(null);
    setUsername(val.slice(0, 100));
  };

  const handlePasswordChange = (val: string) => {
    if (containsHtmlOrPhpPayload(val)) {
      setError("Password ditolak: file atau kode HTML/PHP tidak diizinkan.");
      return;
    }
    if (val.length > 20) {
      setError("Password maksimal 20 karakter.");
      return;
    }
    setError(null);
    setPassword(val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockSeconds > 0) return;

    if (containsHtmlOrPhpPayload(username) || containsHtmlOrPhpPayload(password)) {
      setError("Input ditolak: file atau kode HTML/PHP tidak diizinkan.");
      return;
    }
    if (isPhoneLikeInput(username) && username.replace(/\D/g, "").length > 15) {
      setError("Nomor telepon maksimal 15 angka.");
      return;
    }
    if (password.length > 20) {
      setError("Password maksimal 20 karakter.");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 && typeof data.retryAfterSec === "number") {
          const waitSec = Math.max(1, Math.ceil(data.retryAfterSec));
          setLockSeconds(waitSec);
          const lockedUntil =
            typeof data.lockedUntil === "number"
              ? data.lockedUntil
              : Date.now() + waitSec * 1000;
          try {
            sessionStorage.setItem(LOCKOUT_STORAGE_KEY, String(lockedUntil));
          } catch {
            // Ignore
          }
        }
        setError(data.error || "Gagal masuk. Periksa username & password.");
        setLoading(false);
        return;
      }

      try {
        sessionStorage.removeItem(LOCKOUT_STORAGE_KEY);
      } catch {
        // Ignore
      }

      const role = data.user?.role;
      if (
        nextPath &&
        (nextPath.startsWith("/admin") || nextPath.startsWith("/panitia"))
      ) {
        if (nextPath.startsWith("/admin") && role !== "ADMIN") {
          setError("Akun ini bukan Admin. Silakan masuk dengan akun Admin.");
          setLoading(false);
          return;
        }
        router.push(nextPath);
        router.refresh();
        return;
      }

      if (role === "ADMIN") {
        router.push("/admin");
      } else if (role === "PANITIA") {
        router.push("/panitia");
      } else {
        router.push("/");
      }
      router.refresh();
    } catch {
      setError("Koneksi ke server gagal.");
      setLoading(false);
    }
  };

  const phoneDigitsCount = isPhoneLikeInput(username)
    ? username.replace(/\D/g, "").length
    : null;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Galeri Publik
          </Link>
          <span className="text-xs font-semibold text-slate-400">
            26 Des 2026
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-xs p-2">
              <AdvertaLogoMark className="w-full h-full" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                Adverta Media
              </h1>
              <p className="text-xs text-slate-500">
                Portal Petugas — Panitia Outdoor &amp; Admin Indoor
              </p>
            </div>
          </div>

          {requiredRole && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              Halaman tersebut memerlukan akses peran{" "}
              <span className="font-bold">{requiredRole}</span>.
            </div>
          )}

          {lockSeconds > 0 && (
            <div className="mb-4 px-3.5 py-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Login dikunci sementara karena salah berulang.</span>
              </div>
              <span className="font-mono text-sm font-extrabold tabular-nums px-2 py-0.5 rounded-lg bg-white border border-amber-200 text-amber-900 shrink-0">
                {formatCountdown(lockSeconds)}
              </span>
            </div>
          )}

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="username"
                  className="block text-xs font-bold text-slate-700"
                >
                  Email / No. Telepon / Username
                </label>
                {phoneDigitsCount !== null && (
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {phoneDigitsCount}/15 angka
                  </span>
                )}
              </div>
              <input
                id="username"
                type="text"
                required
                maxLength={100}
                autoComplete="username"
                disabled={lockSeconds > 0}
                value={username}
                onChange={(e) => handleUsernameChange(e.target.value)}
                placeholder="Contoh: email@gmail.com atau 085176871609"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-xs font-bold text-slate-700"
                >
                  Password
                </label>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {password.length}/20
                </span>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  maxLength={20}
                  autoComplete="current-password"
                  disabled={lockSeconds > 0}
                  value={password}
                  onChange={(e) => handlePasswordChange(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 disabled:bg-slate-100 disabled:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Tampilkan atau sembunyikan password"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || lockSeconds > 0}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-sm font-bold transition disabled:opacity-60 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {lockSeconds > 0
                ? `Tunggu ${formatCountdown(lockSeconds)}`
                : loading
                  ? "Memverifikasi..."
                  : "Masuk ke Sistem"}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
            <p className="font-semibold text-slate-600">Keamanan &amp; Akses:</p>
            <p>
              • <span className="font-semibold">Panitia Outdoor</span>: Capture
              kamera &amp; upload foto JPG ke antrean.
            </p>
            <p>
              • <span className="font-semibold">Admin Indoor</span>: Editor
              twibbon canvas, cetak fisik, &amp; manajemen sesi.
            </p>
            <p className="text-[10px] text-slate-400 pt-1">
              Dilindungi proteksi anti-HTML/PHP &amp; rate limit bertingkat (1 →
              5 → 10 → 30 → 60 menit).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
          Memuat halaman login...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
