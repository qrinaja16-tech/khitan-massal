"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, RotateCcw, Search, Tag } from "lucide-react";
import type { PhotoDto } from "@/types/photobooth";
import { formatRupiah } from "@/lib/format";

interface CustomPriceEntry {
  singlePrice?: number;
  bundlePrice?: number;
}

interface AdminCustomPricePanelProps {
  photos: PhotoDto[];
}

export function AdminCustomPricePanel({ photos }: AdminCustomPricePanelProps) {
  const [priceMap, setPriceMap] = useState<Record<string, CustomPriceEntry>>({});
  const [drafts, setDrafts] = useState<
    Record<string, { single: string; bundle: string }>
  >({});
  const [query, setQuery] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);

  const loadPrices = useCallback(async () => {
    const res = await fetch("/api/admin/custom-prices", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const map = (data.prices ?? {}) as Record<string, CustomPriceEntry>;
    setPriceMap(map);
    const nextDrafts: Record<string, { single: string; bundle: string }> = {};
    for (const [k, v] of Object.entries(map)) {
      nextDrafts[k] = {
        single: v.singlePrice !== undefined ? String(v.singlePrice) : "",
        bundle: v.bundlePrice !== undefined ? String(v.bundlePrice) : "",
      };
    }
    setDrafts(nextDrafts);
  }, []);

  useEffect(() => {
    void loadPrices();
  }, [loadPrices]);

  const albums = useMemo(() => {
    const map = new Map<string, PhotoDto[]>();
    for (const p of photos) {
      const key = (p.participantName || p.queueCode)
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase();
      const list = map.get(key) ?? [];
      list.push(p);
      map.set(key, list);
    }
    const q = query.trim().toLowerCase();
    return Array.from(map.entries()).filter(([k, list]) => {
      if (!q) return true;
      return (
        k.includes(q) ||
        list.some((p) => p.queueCode.toLowerCase().includes(q))
      );
    });
  }, [photos, query]);

  const handleSave = async (key: string, reset = false) => {
    setSavingKey(key);
    try {
      const draft = drafts[key] ?? { single: "", bundle: "" };
      const singlePrice =
        !reset && draft.single.trim() !== "" ? Number(draft.single) : null;
      const bundlePrice =
        !reset && draft.bundle.trim() !== "" ? Number(draft.bundle) : null;

      const res = await fetch("/api/admin/custom-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, singlePrice, bundlePrice }),
      });
      if (res.ok) {
        const data = await res.json();
        setPriceMap(data.prices ?? {});
        if (reset) {
          setDrafts((prev) => ({ ...prev, [key]: { single: "", bundle: "" } }));
        }
        setSavedKey(key);
        setTimeout(() => setSavedKey(null), 1800);
      }
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <Tag className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-950">
              Harga Khusus Per Album / Per Foto
            </h3>
            <p className="text-[11px] text-slate-500">
              Kosongkan untuk ikut Harga General (Rp 8.000 / Rp 25.000), atau isi nominal khusus (bisa Rp 0 untuk gratis).
            </p>
          </div>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama album / kode foto..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium outline-none focus:bg-white focus:border-emerald-600"
          />
        </div>
      </div>

      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-[420px] overflow-y-auto">
        {albums.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            Tidak ada album/foto yang cocok.
          </p>
        ) : (
          albums.map(([key, list]) => {
            const first = list[0];
            const activeCustom = priceMap[key];
            const draft = drafts[key] ?? {
              single:
                activeCustom?.singlePrice !== undefined
                  ? String(activeCustom.singlePrice)
                  : "",
              bundle:
                activeCustom?.bundlePrice !== undefined
                  ? String(activeCustom.bundlePrice)
                  : "",
            };
            const isCustom = Boolean(activeCustom);
            return (
              <div
                key={key}
                className="p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={first.twibbonUrl || first.rawUrl}
                    alt={first.queueCode}
                    className="w-10 h-12 rounded-lg object-cover bg-slate-100 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        {first.participantName || `Peserta #${first.queueCode}`}
                      </p>
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold text-slate-600 shrink-0">
                        {list.length} Foto
                      </span>
                      {isCustom && (
                        <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">
                          Harga Khusus
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {isCustom
                        ? `Aktif: 1 Foto ${
                            activeCustom.singlePrice !== undefined
                              ? formatRupiah(activeCustom.singlePrice)
                              : "General"
                          }${
                            list.length > 1
                              ? ` • 1 Album ${
                                  activeCustom.bundlePrice !== undefined
                                    ? formatRupiah(activeCustom.bundlePrice)
                                    : "General"
                                }`
                              : ""
                          }`
                        : "Mengikuti Harga General"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="w-28">
                    <label className="block text-[9px] font-bold text-slate-500 mb-0.5">
                      1 Foto (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      placeholder="General"
                      value={draft.single}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [key]: { ...draft, single: e.target.value },
                        }))
                      }
                      className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold outline-none focus:border-emerald-600"
                    />
                  </div>
                  {list.length > 1 && (
                    <div className="w-28">
                      <label className="block text-[9px] font-bold text-slate-500 mb-0.5">
                        1 Album (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        placeholder="General"
                        value={draft.bundle}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [key]: { ...draft, bundle: e.target.value },
                          }))
                        }
                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold outline-none focus:border-emerald-600"
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-1 pt-3.5">
                    <button
                      type="button"
                      disabled={savingKey === key}
                      onClick={() => void handleSave(key, false)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3 h-3" />
                      <span>{savedKey === key ? "Tersimpan" : "Simpan"}</span>
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        disabled={savingKey === key}
                        onClick={() => void handleSave(key, true)}
                        title="Reset ke Harga General"
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
