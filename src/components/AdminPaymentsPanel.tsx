"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import type { PhotoDto } from "@/types/photobooth";
import { formatRupiah, formatWibDateTimeShort } from "@/lib/format";

interface PaymentOrderRow {
  id: string;
  orderId: string;
  photoId: string;
  queueCode: string;
  participantName: string;
  amount: number;
  status: "PENDING" | "PAID" | "EXPIRED" | "FAILED";
  paidAt: string | null;
  createdAt: string;
}

interface PaymentSummary {
  totalOrders: number;
  paidCount: number;
  pendingCount: number;
  totalPhotosSold: number;
  totalRevenue: number;
}

interface AdminPaymentsPanelProps {
  photos: PhotoDto[];
}

export function AdminPaymentsPanel({ photos }: AdminPaymentsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<PaymentOrderRow[]>([]);
  const [summary, setSummary] = useState<PaymentSummary>({
    totalOrders: 0,
    paidCount: 0,
    pendingCount: 0,
    totalPhotosSold: 0,
    totalRevenue: 0,
  });
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPhotoId, setNewPhotoId] = useState(photos[0]?.id ?? "");
  const [newAmount, setNewAmount] = useState<number>(25000);
  const [newStatus, setNewStatus] = useState<
    "PAID" | "PENDING" | "EXPIRED" | "FAILED"
  >("PAID");
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.participantName.toLowerCase().includes(q) ||
        o.queueCode.toLowerCase().includes(q) ||
        o.orderId.toLowerCase().includes(q)
    );
  }, [orders, searchQuery]);

  const handleBulkDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Hapus ${selectedIds.length} transaksi yang dipilih?`)) return;
    setBulkDeleting(true);
    try {
      await fetch(
        `/api/admin/payments?ids=${encodeURIComponent(selectedIds.join(","))}`,
        { method: "DELETE" }
      );
      setSelectedIds([]);
      await loadPayments();
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteAllExpired = async () => {
    if (!confirm("Hapus semua transaksi berstatus EXPIRED & FAILED?")) return;
    setBulkDeleting(true);
    try {
      await fetch("/api/admin/payments?mode=expired", { method: "DELETE" });
      setSelectedIds([]);
      await loadPayments();
    } finally {
      setBulkDeleting(false);
    }
  };

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/payments", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.orders)) setOrders(data.orders);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhotoId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          photoId: newPhotoId,
          amount: Number(newAmount),
          status: newStatus,
        }),
      });
      if (res.ok) {
        setShowAddForm(false);
        await loadPayments();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (
    id: string,
    status: PaymentOrderRow["status"]
  ) => {
    await fetch("/api/admin/payments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    await loadPayments();
  };

  const handleDelete = async (id: string, orderId: string) => {
    if (!confirm(`Hapus riwayat transaksi ${orderId}?`)) return;
    await fetch(`/api/admin/payments?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await loadPayments();
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-950">
              Pemasukan &amp; Riwayat Payment Gateway
            </h3>
            <p className="text-[11px] text-slate-500">
              Pantau foto terjual, total pemasukan, dan kelola transaksi QRIS/Manual
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPayments()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!newPhotoId && photos[0]?.id) setNewPhotoId(photos[0].id);
              setShowAddForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Manual</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Pemasukan & Foto Terjual */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/80 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
            <span>Total Pemasukan</span>
            <Wallet className="w-3.5 h-3.5" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-emerald-950 mt-1 tabular-nums">
            {formatRupiah(summary.totalRevenue)}
          </p>
        </div>
        <div className="rounded-xl bg-blue-50/70 border border-blue-200/80 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-blue-800">
            <span>Foto Terjual</span>
            <ImageIcon className="w-3.5 h-3.5" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-blue-950 mt-1 tabular-nums">
            {summary.totalPhotosSold}{" "}
            <span className="text-xs font-semibold">Foto</span>
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
            <span>Transaksi Lunas</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {summary.paidCount}
          </p>
        </div>
        <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-800">
            <span>Menunggu Bayar</span>
            <Clock className="w-3.5 h-3.5" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-amber-950 mt-1 tabular-nums">
            {summary.pendingCount}
          </p>
        </div>
      </div>

      {/* Form Tambah Transaksi Manual */}
      {showAddForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
        >
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Peserta / Foto
            </label>
            <select
              value={newPhotoId}
              onChange={(e) => setNewPhotoId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
            >
              {photos.slice(0, 60).map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.queueCode} — {p.participantName || "Tanpa Nama"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Nominal (Rp)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              value={newAmount}
              onChange={(e) => setNewAmount(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Status
            </label>
            <select
              value={newStatus}
              onChange={(e) =>
                setNewStatus(e.target.value as PaymentOrderRow["status"])
              }
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
            >
              <option value="PAID">PAID (Lunas)</option>
              <option value="PENDING">PENDING</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="FAILED">FAILED</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Simpan Transaksi"}
          </button>
        </form>
      )}

      {/* Search Nama Foto + Hapus Massal */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama peserta, kode foto, atau Order ID..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium outline-none focus:bg-white focus:border-emerald-600"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={() => void handleBulkDeleteSelected()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Terpilih ({selectedIds.length})</span>
            </button>
          )}
          <button
            type="button"
            disabled={bulkDeleting}
            onClick={() => void handleDeleteAllExpired()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Semua EXPIRED</span>
          </button>
        </div>
      </div>

      {/* Tabel Riwayat Payment Gateway */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-3 py-2.5 w-8">
                <input
                  type="checkbox"
                  aria-label="Pilih semua transaksi"
                  checked={
                    filteredOrders.length > 0 &&
                    filteredOrders.every((o) => selectedIds.includes(o.id))
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds(filteredOrders.map((o) => o.id));
                    } else {
                      setSelectedIds([]);
                    }
                  }}
                  className="rounded border-slate-300 cursor-pointer"
                />
              </th>
              <th className="px-3 py-2.5">Order ID</th>
              <th className="px-3 py-2.5">Peserta</th>
              <th className="px-3 py-2.5">Nominal</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Waktu</th>
              <th className="px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredOrders.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-3 py-6 text-center text-slate-400 font-medium"
                >
                  <CreditCard className="w-5 h-5 mx-auto mb-1 opacity-50" />
                  Belum ada riwayat transaksi yang cocok.
                </td>
              </tr>
            ) : (
              filteredOrders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Pilih ${o.orderId}`}
                      checked={selectedIds.includes(o.id)}
                      onChange={(e) => {
                        setSelectedIds((prev) =>
                          e.target.checked
                            ? [...prev, o.id]
                            : prev.filter((id) => id !== o.id)
                        );
                      }}
                      className="rounded border-slate-300 cursor-pointer"
                    />
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] font-bold text-slate-800 whitespace-nowrap">
                    {o.orderId}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                    {o.participantName}{" "}
                    <span className="text-[10px] text-slate-400 font-mono">
                      #{o.queueCode}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-extrabold text-emerald-800 tabular-nums whitespace-nowrap">
                    {formatRupiah(o.amount)}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <select
                      value={o.status}
                      onChange={(e) =>
                        void handleStatusChange(
                          o.id,
                          e.target.value as PaymentOrderRow["status"]
                        )
                      }
                      className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer ${
                        o.status === "PAID"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : o.status === "PENDING"
                            ? "bg-amber-50 border-amber-200 text-amber-800"
                            : "bg-rose-50 border-rose-200 text-rose-700"
                      }`}
                    >
                      <option value="PAID">PAID</option>
                      <option value="PENDING">PENDING</option>
                      <option value="EXPIRED">EXPIRED</option>
                      <option value="FAILED">FAILED</option>
                    </select>
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-slate-500 whitespace-nowrap">
                    {formatWibDateTimeShort(o.createdAt)} WIB
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => void handleDelete(o.id, o.orderId)}
                      title="Hapus transaksi"
                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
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
