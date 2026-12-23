"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  Frame,
  Gift,
  Heart,
  Image as ImageIcon,
  Layers,
  Lock,
  Printer,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  TrendingUp,
  X,
} from "lucide-react";
import type { PhotoDto } from "@/types/photobooth";
import { formatRupiah } from "@/lib/format";

interface PortraitSlide {
  id: string;
  url: string;
  label: string;
  likes: number;
}

interface ParticipantAlbum {
  code: string;
  name: string;
  badge: string;
  ordersCount: number;
  slides: PortraitSlide[];
}

// Foto online berkualitas tinggi (Unsplash) agar langsung hidup & mewah saat dijalankan di lokal
const ONLINE_DEMO_ALBUMS: ParticipantAlbum[] = [
  {
    code: "KHT-014",
    name: "Ananda Muhammad Al-Fatih",
    badge: "Top Favorit #1",
    ordersCount: 18,
    slides: [
      {
        id: "demo-fatih-1",
        url: "https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?auto=format&fit=crop&w=900&q=85",
        label: "Potret Utama • Senyum Ceria",
        likes: 42,
      },
      {
        id: "demo-fatih-2",
        url: "https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=900&q=85",
        label: "Momen Bersama Keluarga",
        likes: 31,
      },
      {
        id: "demo-fatih-3",
        url: "https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=900&q=85",
        label: "Pose Gagah • Siap Cetak",
        likes: 27,
      },
    ],
  },
  {
    code: "KHT-021",
    name: "Ananda Rayyan Pratama",
    badge: "Paling Banyak Dicetak",
    ordersCount: 14,
    slides: [
      {
        id: "demo-rayyan-1",
        url: "https://images.unsplash.com/photo-1513279922550-250c2129b13a?auto=format&fit=crop&w=900&q=85",
        label: "Potret Ekspresi Bahagia",
        likes: 36,
      },
      {
        id: "demo-rayyan-2",
        url: "https://images.unsplash.com/photo-1503919545889-aef636e10ad4?auto=format&fit=crop&w=900&q=85",
        label: "Momen Doa & Syukur",
        likes: 24,
      },
      {
        id: "demo-rayyan-3",
        url: "https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=900&q=85",
        label: "Potret Close-Up HD",
        likes: 29,
      },
    ],
  },
  {
    code: "KHT-008",
    name: "Ananda Arkanza Putra",
    badge: "Pilihan Editor",
    ordersCount: 11,
    slides: [
      {
        id: "demo-arkan-1",
        url: "https://images.unsplash.com/photo-1519340241574-2cec6aef0c01?auto=format&fit=crop&w=900&q=85",
        label: "Potret Studio Elegan",
        likes: 28,
      },
      {
        id: "demo-arkan-2",
        url: "https://images.unsplash.com/photo-1476234251651-f353703a034d?auto=format&fit=crop&w=900&q=85",
        label: "Momen Hangat Keluarga",
        likes: 19,
      },
      {
        id: "demo-arkan-3",
        url: "https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?auto=format&fit=crop&w=900&q=85",
        label: "Senyum Penuh Semangat",
        likes: 22,
      },
    ],
  },
];

const LIVE_SOCIAL_PROOF = [
  {
    buyer: "Orang tua Ananda Al-Fatih",
    item: "Paket Favorit (1 Cetak + 5 Soft File)",
    time: "Baru saja",
  },
  {
    buyer: "Orang tua Ananda Rayyan",
    item: "Paket Hemat 10 Soft File (Rp 30.000)",
    time: "2 menit lalu",
  },
  {
    buyer: "Orang tua Ananda Arkanza",
    item: "2x Cetak Premium di Tempat",
    time: "4 menit lalu",
  },
  {
    buyer: "Orang tua Ananda Zaki",
    item: "Paket Favorit (1 Cetak + 5 Soft File)",
    time: "6 menit lalu",
  },
];

interface LuxuryPhotoStorefrontProps {
  photos: PhotoDto[];
}

export function LuxuryPhotoStorefront({ photos }: LuxuryPhotoStorefrontProps) {
  // Status acara: true = acara berlangsung (cetak di tempat aktif), false = acara selesai (hanya soft file)
  const [isEventOngoing, setIsEventOngoing] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [printQty, setPrintQty] = useState<number>(0);
  const [activeBundle, setActiveBundle] = useState<
    "NONE" | "FAVORITE_25K" | "HEMAT_10_30K"
  >("NONE");
  const [slideIndexMap, setSlideIndexMap] = useState<Record<string, number>>(
    {}
  );
  const [previewMockup, setPreviewMockup] = useState<{
    url: string;
    name: string;
    mode: "FRAME" | "GREETING";
  } | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);
  const [buyerPhone, setBuyerPhone] = useState("");
  const [proofIndex, setProofIndex] = useState(0);
  const [showProof, setShowProof] = useState(true);

  // Rotate live social proof ticker every 5.5s
  useEffect(() => {
    const timer = setInterval(() => {
      setProofIndex((prev) => (prev + 1) % LIVE_SOCIAL_PROOF.length);
    }, 5500);
    return () => clearInterval(timer);
  }, []);

  // Jika acara selesai, otomatis matikan opsi cetak fisik
  useEffect(() => {
    if (!isEventOngoing) {
      setPrintQty(0);
      if (activeBundle === "FAVORITE_25K") {
        setActiveBundle("NONE");
      }
    }
  }, [isEventOngoing, activeBundle]);

  // Gabungkan foto live dari database (dikelompokkan per peserta) + fallback online agar selalu minimal 3 kartu mewah
  const albums = useMemo<ParticipantAlbum[]>(() => {
    const grouped = new Map<string, ParticipantAlbum>();
    for (const p of photos) {
      const key = p.participantCode || p.participantName;
      const existing = grouped.get(key);
      const slide: PortraitSlide = {
        id: p.id,
        url: p.twibbonUrl || p.rawUrl,
        label: p.session?.shortLabel || "Momen Khitan HD",
        likes: p.likeCount ?? 0,
      };
      if (existing) {
        existing.slides.push(slide);
      } else {
        grouped.set(key, {
          code: p.participantCode,
          name: p.participantName,
          badge: "Galeri Live",
          ordersCount: Math.max(3, (p.likeCount ?? 0) + 4),
          slides: [slide],
        });
      }
    }
    const realAlbums = Array.from(grouped.values());
    if (realAlbums.length >= 3) return realAlbums.slice(0, 6);
    return [...realAlbums, ...ONLINE_DEMO_ALBUMS].slice(0, 6);
  }, [photos]);

  const toggleSelectPhoto = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const stepSlide = (code: string, total: number, delta: number) => {
    setSlideIndexMap((prev) => {
      const curr = prev[code] ?? 0;
      const next = (curr + delta + total) % total;
      return { ...prev, [code]: next };
    });
  };

  // Hitung total harga & penghematan secara real-time
  const pricing = useMemo(() => {
    const count = selectedIds.length;
    const effectivePrintQty = isEventOngoing ? printQty : 0;

    if (activeBundle === "FAVORITE_25K" && isEventOngoing) {
      const extraSoft = Math.max(0, count - 5);
      const total = 25000 + extraSoft * 5000 + effectivePrintQty * 12000;
      const normal = 12000 + Math.max(5, count) * 5000 + effectivePrintQty * 12000;
      return {
        total,
        savings: Math.max(0, normal - total),
        label: "Paket Favorit (1 Cetak + 5 Soft File)",
      };
    }

    if (activeBundle === "HEMAT_10_30K") {
      const extraSoft = Math.max(0, count - 10);
      const total = 30000 + extraSoft * 3000 + effectivePrintQty * 12000;
      const normal = Math.max(10, count) * 5000 + effectivePrintQty * 12000;
      return {
        total,
        savings: Math.max(0, normal - total),
        label: "Paket Hemat 10 Soft File",
      };
    }

    // Otomatis hitung harga terbaik berdasarkan jumlah centang
    if (count >= 10) {
      const softTotal = count * 3000;
      const total = softTotal + effectivePrintQty * 12000;
      const normal = count * 5000 + effectivePrintQty * 12000;
      return {
        total,
        savings: normal - total,
        label: `Otomatis Harga Hemat (${count} Soft File @ Rp 3.000)`,
      };
    }

    const total = count * 5000 + effectivePrintQty * 12000;
    return {
      total,
      savings: 0,
      label:
        count > 0
          ? `${count} Soft File Satuan`
          : effectivePrintQty > 0
            ? `${effectivePrintQty} Cetak di Tempat`
            : "Belum ada pilihan",
    };
  }, [selectedIds.length, printQty, activeBundle, isEventOngoing]);

  const progressPercent = Math.min(100, Math.round((selectedIds.length / 10) * 100));
  const currentProof = LIVE_SOCIAL_PROOF[proofIndex];

  const handleConfirmOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutSuccess(true);
  };

  return (
    <section
      id="paket-bundling"
      className="relative bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white py-14 md:py-20 border-y border-emerald-500/20 overflow-hidden"
    >
      {/* Ambient Luxury Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[780px] h-[360px] rounded-full bg-emerald-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 w-[420px] h-[420px] rounded-full bg-amber-400/10 blur-3xl"
      />

      <div className="relative max-w-7xl mx-auto px-4 md:px-8 space-y-14">
        {/* TOP URGENCY + EVENT STATUS BAR */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 rounded-2xl border border-amber-400/30 bg-amber-400/10 backdrop-blur-md px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
              <Clock className="w-5 h-5" />
            </span>
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                Arsip Resolusi Tinggi Tersimpan 7 Hari
              </p>
              <p className="text-xs text-slate-200/90">
                Amankan momen buah hati hari ini. Kualitas Studio HD siap cetak besar & bagikan ke keluarga.
              </p>
            </div>
          </div>

          {/* Toggle status acara agar mudah dicek di lokal */}
          <div className="flex items-center gap-2 bg-slate-950/70 border border-white/10 rounded-xl p-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsEventOngoing(true)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                isEventOngoing
                  ? "bg-emerald-500 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              Acara Berlangsung (Cetak Aktif)
            </button>
            <button
              type="button"
              onClick={() => setIsEventOngoing(false)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                !isEventOngoing
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              Acara Selesai (Soft File Saja)
            </button>
          </div>
        </div>

        {/* HEADER EDITORIAL */}
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-extrabold uppercase tracking-widest">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Koleksi Eksklusif • Kualitas Studio HD</span>
          </div>
          <h2 className="text-3xl md:text-5xl font-extrabold tracking-tight text-balance">
            Abadikan Momen Terbaik dengan{" "}
            <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-emerald-300 bg-clip-text text-transparent">
              Paket Bundling Hemat
            </span>
          </h2>
          <p className="text-sm md:text-base text-slate-300 leading-relaxed">
            Geser potret buah hati seperti Instagram, centang foto yang disuka,
            dan nikmati harga otomatis lebih hemat.{" "}
            <strong className="text-amber-300">
              Cetak fisik hanya berlaku di tempat selama acara berlangsung.
            </strong>
          </p>
        </div>

        {/* 1. PAKET BUNDLING MEWAH */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Paket 1: Satuan */}
          <div className="rounded-3xl bg-white/[0.04] border border-white/10 p-6 flex flex-col justify-between hover:border-emerald-400/40 transition-all">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                Satuan Fleksibel
              </span>
              <h3 className="text-lg font-extrabold">1 Soft File HD</h3>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-extrabold text-white">Rp 5.000</span>
                <span className="text-xs text-slate-400">/ foto</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Cukup centang 1 foto di galeri potret di bawah. Tanpa watermark, langsung siap unduh.
              </p>
            </div>
            <a
              href="#galeri-potret-swipe"
              className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold transition"
            >
              Centang Foto di Bawah
            </a>
          </div>

          {/* Paket 2: BEST SELLER — 1 Cetak + 5 Soft File = Rp 25.000 */}
          <div
            className={`relative rounded-3xl p-6 flex flex-col justify-between transition-all ${
              isEventOngoing
                ? "bg-gradient-to-b from-emerald-600/30 via-emerald-900/40 to-slate-900 border-2 border-amber-400 shadow-2xl shadow-emerald-950/60"
                : "bg-white/[0.03] border border-white/10 opacity-75"
            }`}
          >
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 text-[11px] font-extrabold uppercase tracking-wider shadow-md flex items-center gap-1 whitespace-nowrap">
              <Crown className="w-3.5 h-3.5" />
              <span>Paling Laris • Best Seller</span>
            </div>

            <div className="space-y-3 pt-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Flame className="w-3.5 h-3.5" />
                Bundling Keluarga
              </span>
              <h3 className="text-lg font-extrabold text-white">
                1 Cetak + 5 Soft File
              </h3>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-amber-300">
                  Rp 25.000
                </span>
                <span className="text-xs line-through text-slate-400">
                  Rp 37.000
                </span>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-200">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>1 Foto Cetak Premium (ambil di tempat)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>5 Soft File HD tanpa watermark</span>
                </li>
                <li className="flex items-center gap-2">
                  <Gift className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Bonus Kartu Ucapan Khitan siap share</span>
                </li>
              </ul>
            </div>

            {isEventOngoing ? (
              <button
                type="button"
                onClick={() =>
                  setActiveBundle((prev) =>
                    prev === "FAVORITE_25K" ? "NONE" : "FAVORITE_25K"
                  )
                }
                className={`mt-6 w-full py-3 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  activeBundle === "FAVORITE_25K"
                    ? "bg-emerald-400 text-slate-950"
                    : "bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-lg shadow-amber-500/20"
                }`}
              >
                {activeBundle === "FAVORITE_25K"
                  ? "✓ Paket Favorit Dipilih"
                  : "Pilih Paket Rp 25.000"}
              </button>
            ) : (
              <div className="mt-6 w-full py-2.5 px-3 rounded-xl bg-slate-800/90 border border-white/10 text-[11px] font-bold text-slate-300 text-center flex items-center justify-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                <span>Acara Selesai — Cetak Hanya di Tempat</span>
              </div>
            )}
          </div>

          {/* Paket 3: Hemat 10 Soft File = Rp 30.000 */}
          <div className="rounded-3xl bg-white/[0.04] border border-emerald-400/30 p-6 flex flex-col justify-between hover:border-emerald-400 transition-all">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                <Layers className="w-3.5 h-3.5" />
                Hemat Rp 20.000
              </span>
              <h3 className="text-lg font-extrabold">Paket 10 Soft File</h3>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-white">
                  Rp 30.000
                </span>
                <span className="text-xs text-emerald-300 font-bold">
                  (Rp 3.000/foto)
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Cocok untuk simpan semua ekspresi anak. Tersedia kapan saja meski acara sudah selesai + Bonus Kartu Ucapan!
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setActiveBundle((prev) =>
                  prev === "HEMAT_10_30K" ? "NONE" : "HEMAT_10_30K"
                )
              }
              className={`mt-6 w-full py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                activeBundle === "HEMAT_10_30K"
                  ? "bg-emerald-400 text-slate-950"
                  : "bg-emerald-600 hover:bg-emerald-500 text-white"
              }`}
            >
              {activeBundle === "HEMAT_10_30K"
                ? "✓ Paket 10 Soft File Dipilih"
                : "Pilih Paket 10 Soft File"}
            </button>
          </div>

          {/* Paket 4: Cetak Langsung */}
          <div
            className={`rounded-3xl p-6 flex flex-col justify-between border transition-all ${
              isEventOngoing
                ? "bg-white/[0.04] border-white/10 hover:border-amber-300/40"
                : "bg-white/[0.02] border-white/10 opacity-70"
            }`}
          >
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Printer className="w-3.5 h-3.5" />
                Khusus di Tempat
              </span>
              <h3 className="text-lg font-extrabold">Cetak Langsung</h3>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-extrabold text-white">
                  Rp 12.000
                </span>
                <span className="text-xs text-slate-400">/ foto</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Kertas foto glossy tebal siap pajang di ruang tamu.{" "}
                <strong className="text-amber-200">
                  Hanya berlaku di lokasi acara.
                </strong>
              </p>
            </div>
            {isEventOngoing ? (
              <div className="mt-6 flex items-center justify-between bg-slate-950/70 border border-white/15 rounded-xl p-1.5">
                <button
                  type="button"
                  onClick={() => setPrintQty((q) => Math.max(0, q - 1))}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 font-bold cursor-pointer"
                >
                  −
                </button>
                <span className="text-xs font-extrabold">
                  {printQty} Lembar Cetak
                </span>
                <button
                  type="button"
                  onClick={() => setPrintQty((q) => q + 1)}
                  className="w-8 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                >
                  +
                </button>
              </div>
            ) : (
              <div className="mt-6 py-2.5 rounded-xl bg-slate-800/90 text-[11px] font-bold text-slate-400 text-center">
                Hanya Soft File (Acara Selesai)
              </div>
            )}
          </div>
        </div>

        {/* 2. TOP LEADERBOARD / SOCIAL PROOF BERKELAS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Top Paket Hari Ini
              </p>
              <p className="text-sm font-extrabold text-white">
                1 Cetak + 5 Soft File (74% Pembeli)
              </p>
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-400/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Top Momen Terfavorit
              </p>
              <p className="text-sm font-extrabold text-white">
                Ananda Al-Fatih • 18x Dipesan
              </p>
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-sky-400/15 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                Jaminan Kualitas Studio
              </p>
              <p className="text-sm font-extrabold text-white">
                Tajam HD • Tanpa Watermark Setelah Lunas
              </p>
            </div>
          </div>
        </div>

        {/* 3. SMART PROGRESS BAR HEMAT OTOMATIS */}
        <div className="rounded-2xl bg-gradient-to-r from-emerald-950/90 to-slate-900 border border-emerald-400/30 p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              {selectedIds.length === 0
                ? "Centang foto di bawah — mulai Rp 5.000/foto atau otomatis hemat Rp 3.000/foto di 10 foto!"
                : selectedIds.length < 5 && isEventOngoing
                  ? `Dipilih ${selectedIds.length} foto (${formatRupiah(selectedIds.length * 5000)}). Tambah ke Paket 1 Cetak + 5 Soft File cuma Rp 25.000!`
                  : selectedIds.length < 10
                    ? `Dipilih ${selectedIds.length} foto. Tambah ${10 - selectedIds.length} foto lagi untuk harga hemat Rp 3.000/foto (Rp 30.000)!`
                    : `Mantap! Harga Hemat Rp 3.000/foto aktif otomatis — Anda hemat ${formatRupiah(selectedIds.length * 2000)}!`}
            </span>
            <span className="font-bold text-slate-300">
              {selectedIds.length} / 10 Foto
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* 4. GALERI POTRET SWIPE ALA INSTAGRAM + NAMA ANAK */}
        <div id="galeri-potret-swipe" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h3 className="text-2xl md:text-3xl font-extrabold text-white">
                Potret Peserta • Geser seperti Instagram
              </h3>
              <p className="text-xs md:text-sm text-slate-300 mt-1">
                Setiap kartu berisi 3 potret pilihan. Cukup centang foto yang diinginkan (Rp 5.000/foto) atau ambil paket bundling.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 bg-amber-400/10 border border-amber-400/20 px-3 py-1.5 rounded-full self-start">
              <Star className="w-3.5 h-3.5 fill-amber-300" />
              <span>Geser kiri / kanan pada foto</span>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {albums.map((album) => {
              const currentIdx = slideIndexMap[album.code] ?? 0;
              const activeSlide =
                album.slides[currentIdx] ?? album.slides[0];
              const isSelected = selectedIds.includes(activeSlide.id);

              return (
                <article
                  key={album.code}
                  className="group rounded-3xl bg-slate-900/90 border border-white/10 hover:border-emerald-400/40 overflow-hidden shadow-xl transition-all flex flex-col"
                >
                  {/* Header Nama Anak ala Instagram */}
                  <div className="px-4 py-3.5 flex items-center justify-between gap-2 border-b border-white/10">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-white truncate">
                        {album.name}
                      </p>
                      <p className="text-[11px] text-emerald-300 font-semibold">
                        {album.code} • {album.badge}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white/10 text-[10px] font-extrabold text-amber-300 shrink-0">
                      {currentIdx + 1} / {album.slides.length}
                    </span>
                  </div>

                  {/* Area Potret Swipeable */}
                  <div className="relative aspect-[4/5] bg-slate-950 overflow-hidden select-none">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeSlide.url}
                      alt={`${album.name} - ${activeSlide.label}`}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />

                    {/* Watermark elegan tipis */}
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="px-4 py-1.5 rounded-full bg-slate-950/35 backdrop-blur-[2px] border border-white/20 text-[11px] font-extrabold tracking-[0.2em] uppercase text-white/75 -rotate-12">
                        ADVERTA • PREVIEW HD
                      </span>
                    </div>

                    {/* Tombol Geser Kiri / Kanan */}
                    {album.slides.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            stepSlide(album.code, album.slides.length, -1)
                          }
                          aria-label="Foto sebelumnya"
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/65 hover:bg-slate-950 text-white flex items-center justify-center backdrop-blur-md border border-white/20 transition cursor-pointer"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            stepSlide(album.code, album.slides.length, 1)
                          }
                          aria-label="Foto berikutnya"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/65 hover:bg-slate-950 text-white flex items-center justify-center backdrop-blur-md border border-white/20 transition cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </>
                    )}

                    {/* Tombol Centang Cepat Rp 5.000 */}
                    <button
                      type="button"
                      onClick={() => toggleSelectPhoto(activeSlide.id)}
                      className={`absolute top-3 right-3 px-3 py-1.5 rounded-full text-xs font-extrabold flex items-center gap-1.5 shadow-lg backdrop-blur-md transition cursor-pointer ${
                        isSelected
                          ? "bg-emerald-400 text-slate-950 scale-105"
                          : "bg-slate-950/75 text-white border border-white/25 hover:bg-emerald-500 hover:text-slate-950"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center ${
                          isSelected ? "bg-slate-950 text-emerald-300" : "border border-white/60"
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                      <span>{isSelected ? "Dipilih" : "Pilih • 5k"}</span>
                    </button>

                    {/* Dots Indikator ala Instagram */}
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/60 backdrop-blur-sm">
                      {album.slides.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          aria-label={`Slide ${idx + 1}`}
                          onClick={() =>
                            setSlideIndexMap((prev) => ({
                              ...prev,
                              [album.code]: idx,
                            }))
                          }
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === currentIdx
                              ? "w-5 bg-amber-300"
                              : "w-1.5 bg-white/45 hover:bg-white/80"
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Footer Kartu: Label + Aksi Preview Cetak & Kartu Ucapan */}
                  <div className="p-4 space-y-3 bg-slate-900">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200 truncate">
                        {activeSlide.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-rose-300 font-bold shrink-0">
                        <Heart className="w-3.5 h-3.5 fill-rose-400 text-rose-400" />
                        {activeSlide.likes}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewMockup({
                            url: activeSlide.url,
                            name: album.name,
                            mode: "FRAME",
                          })
                        }
                        className="py-2 px-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Frame className="w-3.5 h-3.5 text-amber-300" />
                        <span>Preview Cetak</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewMockup({
                            url: activeSlide.url,
                            name: album.name,
                            mode: "GREETING",
                          })
                        }
                        className="py-2 px-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Gift className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Kartu Ucapan</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>

      {/* LIVE SOCIAL PROOF TICKER (Pojok Kiri Bawah) */}
      {showProof && (
        <div className="fixed bottom-24 left-4 z-40 max-w-xs hidden sm:flex items-center gap-3 rounded-2xl bg-slate-900/95 border border-emerald-400/30 shadow-2xl backdrop-blur-md px-3.5 py-2.5 text-white">
          <span className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-emerald-300 truncate">
              {currentProof.buyer}
            </p>
            <p className="text-[11px] text-slate-200 truncate">
              Memesan {currentProof.item}
            </p>
            <p className="text-[10px] text-slate-400">{currentProof.time}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowProof(false)}
            aria-label="Tutup notifikasi"
            className="text-slate-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* FLOATING CART (Keranjang Melayang) */}
      {pricing.total > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[94%] max-w-2xl rounded-2xl bg-slate-950/95 border border-amber-400/40 shadow-2xl shadow-black/60 backdrop-blur-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-300">
                {pricing.label}
              </span>
              {pricing.savings > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold">
                  Hemat {formatRupiah(pricing.savings)}
                </span>
              )}
            </div>
            <p className="text-lg font-extrabold text-amber-300">
              {formatRupiah(pricing.total)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedIds([]);
                setPrintQty(0);
                setActiveBundle("NONE");
              }}
              className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 transition cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                setCheckoutSuccess(false);
                setCheckoutOpen(true);
              }}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 hover:brightness-110 text-slate-950 text-xs font-extrabold shadow-lg transition cursor-pointer"
            >
              Ambil Foto Sekarang →
            </button>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW CETAK 3D / KARTU UCAPAN KHITAN */}
      {previewMockup && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewMockup(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-slate-900 border border-white/15 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-extrabold text-white">
                {previewMockup.mode === "FRAME"
                  ? "Preview Cetak Bingkai Meja (Rp 12.000)"
                  : "Bonus Kartu Ucapan Khitan (Siap Share WA/IG)"}
              </h4>
              <button
                type="button"
                onClick={() => setPreviewMockup(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {previewMockup.mode === "FRAME" ? (
              <div className="rounded-2xl bg-gradient-to-b from-amber-100/10 to-slate-950 p-6 flex flex-col items-center">
                <div className="p-3 bg-white rounded-xl shadow-[0_24px_48px_rgba(0,0,0,0.65)] ring-4 ring-amber-300/60 max-w-[230px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewMockup.url}
                    alt={previewMockup.name}
                    className="w-full aspect-[4/5] object-cover rounded-md"
                  />
                  <p className="text-center text-[11px] font-extrabold text-slate-800 mt-2">
                    {previewMockup.name}
                  </p>
                </div>
                <p className="text-[11px] text-amber-300 font-semibold mt-4 text-center">
                  Kertas foto glossy tebal • Cetak hanya berlaku di tempat selama acara berlangsung.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-gradient-to-br from-emerald-900 via-slate-900 to-emerald-950 border-2 border-amber-400/60 p-5 text-center space-y-3">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  Barakallahu Fiikum
                </p>
                <div className="w-40 h-40 mx-auto rounded-full overflow-hidden ring-4 ring-amber-300 shadow-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewMockup.url}
                    alt={previewMockup.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <p className="text-xs text-emerald-200">
                    Selamat Menempuh Hidup Baru &amp; Menjadi Anak Sholeh
                  </p>
                  <p className="text-lg font-extrabold text-white mt-0.5">
                    {previewMockup.name}
                  </p>
                </div>
                <p className="text-[10px] text-slate-300">
                  Khitan Massal Gratis • Yayasan Cahaya Teladan Al Fatih
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL CHECKOUT PROFESIONAL */}
      {checkoutOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCheckoutOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-slate-900 border border-emerald-400/30 p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {!checkoutSuccess ? (
              <form onSubmit={handleConfirmOrder} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-lg font-extrabold text-white">
                    Konfirmasi Pesanan Foto
                  </h4>
                  <button
                    type="button"
                    onClick={() => setCheckoutOpen(false)}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-2xl bg-slate-950/80 border border-white/10 p-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Paket / Pilihan</span>
                    <span className="font-bold text-white">{pricing.label}</span>
                  </div>
                  {isEventOngoing && printQty > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Cetak di Tempat</span>
                      <span className="font-bold text-amber-300">
                        {printQty} lembar
                      </span>
                    </div>
                  )}
                  {pricing.savings > 0 && (
                    <div className="flex justify-between text-emerald-300">
                      <span>Total Hemat</span>
                      <span className="font-bold">
                        -{formatRupiah(pricing.savings)}
                      </span>
                    </div>
                  )}
                  <div className="border-t border-white/10 pt-2 flex justify-between text-sm font-extrabold">
                    <span>Total Bayar</span>
                    <span className="text-amber-300">
                      {formatRupiah(pricing.total)}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Nomor WhatsApp (untuk kirim link unduh HD)
                  </label>
                  <input
                    type="tel"
                    required
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white focus:border-emerald-400 outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-amber-400 text-slate-950 text-sm font-extrabold shadow-lg cursor-pointer"
                >
                  Lanjut Bayar QRIS • {formatRupiah(pricing.total)}
                </button>
                <p className="text-[11px] text-center text-slate-400 flex items-center justify-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Link unduh HD tanpa watermark otomatis aktif setelah lunas</span>
                </p>
              </form>
            ) : (
              <div className="text-center space-y-4 py-4">
                <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <h4 className="text-xl font-extrabold text-white">
                  Pesanan Siap Diproses!
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Total <strong className="text-amber-300">{formatRupiah(pricing.total)}</strong> untuk{" "}
                  <strong>{buyerPhone}</strong>. Silakan selesaikan pembayaran QRIS agar foto HD tanpa watermark &amp; bonus kartu ucapan langsung terbuka.
                </p>
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
