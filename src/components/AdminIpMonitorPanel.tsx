"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Check,
  Globe,
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Tag,
} from "lucide-react";
import { formatWibDateTimeShort } from "@/lib/format";

const IP_LABELS_STORAGE_KEY = "lensa26_admin_ip_labels_v1";

function loadIpLabels(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(IP_LABELS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveIpLabels(map: Record<string, string>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(IP_LABELS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

interface IpMonitorRow {
  ipAddress: string;
  totalEvents: number;
  failedLogins: number;
  paymentEvents: number;
  lastAction: string;
  lastActor: string;
  lastDetail: string;
  deviceInfo: string;
  lastSeen: string;
  status: "BLOCKED" | "SUSPICIOUS" | "BUYER" | "NORMAL";
  isBlocked: boolean;
  isSuspicious: boolean;
  isBuyer: boolean;
}

export function AdminIpMonitorPanel() {
  const [loading, setLoading] = useState(true);
  const [ips, setIps] = useState<IpMonitorRow[]>([]);
  const [summary, setSummary] = useState({
    totalIps: 0,
    suspiciousCount: 0,
    buyerCount: 0,
    blockedCount: 0,
  });
  const [filter, setFilter] = useState<
    "ALL" | "SUSPICIOUS" | "BUYER" | "BLOCKED"
  >("ALL");
  const [query, setQuery] = useState("");
  const [busyIp, setBusyIp] = useState<string | null>(null);
  const [ipLabels, setIpLabels] = useState<Record<string, string>>({});
  const [editingIp, setEditingIp] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");

  useEffect(() => {
    setIpLabels(loadIpLabels());
  }, []);

  const handleSaveLabel = (ipAddress: string) => {
    const trimmed = editingLabel.trim();
    const next = { ...ipLabels };
    if (trimmed) {
      next[ipAddress] = trimmed;
    } else {
      delete next[ipAddress];
    }
    setIpLabels(next);
    saveIpLabels(next);
    setEditingIp(null);
    setEditingLabel("");
  };

  const loadIps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/ip-monitor", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.ips)) setIps(data.ips);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIps();
  }, [loadIps]);

  const toggleBlockIp = async (ipAddress: string, currentlyBlocked: boolean) => {
    setBusyIp(ipAddress);
    try {
      if (currentlyBlocked) {
        await fetch(
          `/api/admin/blocked-ips?ip=${encodeURIComponent(ipAddress)}`,
          { method: "DELETE" }
        );
      } else {
        await fetch("/api/admin/blocked-ips", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ipAddress,
            reason: "Diblokir dari Monitor IP Admin",
          }),
        });
      }
      await loadIps();
    } finally {
      setBusyIp(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ips.filter((row) => {
      if (filter === "SUSPICIOUS" && !row.isSuspicious) return false;
      if (filter === "BUYER" && !row.isBuyer) return false;
      if (filter === "BLOCKED" && !row.isBlocked) return false;
      if (!q) return true;
      return (
        row.ipAddress.toLowerCase().includes(q) ||
        (ipLabels[row.ipAddress] || "").toLowerCase().includes(q) ||
        row.lastActor.toLowerCase().includes(q) ||
        row.lastAction.toLowerCase().includes(q) ||
        row.lastDetail.toLowerCase().includes(q)
      );
    });
  }, [ips, filter, query, ipLabels]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-slate-950 text-emerald-400 flex items-center justify-center">
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-950">
              Monitor IP &amp; Keamanan Real-time
            </h3>
            <p className="text-[11px] text-slate-500">
              Pantau IP pengunjung, IP pembeli QRIS, dan deteksi otomatis IP mencurigakan
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadIps()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* 4 Kartu Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
            <span>Total IP Terdeteksi</span>
            <Globe className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <p className="text-xl font-extrabold text-slate-950 mt-1 tabular-nums">
            {summary.totalIps}
          </p>
        </div>
        <div className="rounded-xl bg-amber-50/90 border border-amber-200 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-800">
            <span>IP Mencurigakan</span>
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <p className="text-xl font-extrabold text-amber-950 mt-1 tabular-nums">
            {summary.suspiciousCount}
          </p>
        </div>
        <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
            <span>IP Pembeli</span>
            <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <p className="text-xl font-extrabold text-emerald-950 mt-1 tabular-nums">
            {summary.buyerCount}
          </p>
        </div>
        <div className="rounded-xl bg-rose-50/90 border border-rose-200 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-rose-800">
            <span>IP Diblokir</span>
            <Ban className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <p className="text-xl font-extrabold text-rose-950 mt-1 tabular-nums">
            {summary.blockedCount}
          </p>
        </div>
      </div>

      {/* Filter & Cari */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["ALL", `Semua (${summary.totalIps})`],
              ["SUSPICIOUS", `Mencurigakan (${summary.suspiciousCount})`],
              ["BUYER", `Pembeli (${summary.buyerCount})`],
              ["BLOCKED", `Diblokir (${summary.blockedCount})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                filter === id
                  ? "bg-slate-950 text-white"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari IP / nama / aktivitas..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium outline-none focus:bg-white focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Tabel Monitor IP */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-3 py-2.5">Alamat IP</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Aktivitas Terakhir</th>
              <th className="px-3 py-2.5">Statistik</th>
              <th className="px-3 py-2.5">Terakhir Aktif</th>
              <th className="px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-6 text-center text-slate-400 font-medium"
                >
                  Tidak ada data IP yang cocok.
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr key={row.ipAddress} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <div className="font-mono font-extrabold text-slate-900">
                      {row.ipAddress}
                    </div>
                    {editingIp === row.ipAddress ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveLabel(row.ipAddress);
                        }}
                        className="mt-1 flex items-center gap-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          maxLength={40}
                          value={editingLabel}
                          onChange={(e) => setEditingLabel(e.target.value)}
                          placeholder="Misal: HP Panitia Budi"
                          className="w-36 px-2 py-0.5 rounded-md border border-emerald-500 text-[11px] font-sans text-slate-900 outline-none bg-white"
                        />
                        <button
                          type="submit"
                          className="p-1 rounded-md bg-emerald-600 text-white cursor-pointer"
                          title="Simpan nama IP"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </form>
                    ) : (
                      <div className="mt-0.5 flex items-center gap-1.5">
                        {ipLabels[row.ipAddress] ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-800 text-[10px] font-bold">
                            <Tag className="w-2.5 h-2.5" />
                            {ipLabels[row.ipAddress]}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIp(row.ipAddress);
                            setEditingLabel(ipLabels[row.ipAddress] || "");
                          }}
                          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-400 hover:text-emerald-700 cursor-pointer"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                          <span>
                            {ipLabels[row.ipAddress] ? "Ubah" : "Beri Nama"}
                          </span>
                        </button>
                      </div>
                    )}
                    <p className="text-[10px] font-sans font-normal text-slate-400 truncate max-w-[180px] mt-0.5">
                      {row.deviceInfo}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        row.status === "BLOCKED"
                          ? "bg-rose-50 border-rose-200 text-rose-700"
                          : row.status === "SUSPICIOUS"
                            ? "bg-amber-50 border-amber-200 text-amber-800"
                            : row.status === "BUYER"
                              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                              : "bg-slate-100 border-slate-200 text-slate-600"
                      }`}
                    >
                      {row.status === "BLOCKED"
                        ? "DIBLOKIR"
                        : row.status === "SUSPICIOUS"
                          ? "MENCURIGAKAN"
                          : row.status === "BUYER"
                            ? "PEMBELI"
                            : "AMAN"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 max-w-[260px]">
                    <p className="font-bold text-slate-800 truncate">
                      {row.lastAction}{" "}
                      <span className="font-normal text-slate-500">
                        • {row.lastActor}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {row.lastDetail}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-slate-600 font-semibold">
                    <span>{row.totalEvents} aksi</span>
                    {row.failedLogins > 0 && (
                      <span className="ml-1.5 text-rose-600 font-extrabold">
                        • {row.failedLogins}x gagal
                      </span>
                    )}
                    {row.paymentEvents > 0 && (
                      <span className="ml-1.5 text-emerald-700 font-extrabold">
                        • {row.paymentEvents}x beli
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-slate-500 whitespace-nowrap">
                    {formatWibDateTimeShort(row.lastSeen)} WIB
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      disabled={busyIp === row.ipAddress}
                      onClick={() =>
                        void toggleBlockIp(row.ipAddress, row.isBlocked)
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer disabled:opacity-50 ${
                        row.isBlocked
                          ? "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800"
                          : "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700"
                      }`}
                    >
                      {row.isBlocked ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Buka Blokir
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5" />
                          Blokir IP
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
