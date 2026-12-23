import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { QrCodeCard } from "@/components/QrCodeCard";

export default function QrPage() {
  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 print:p-0 print:bg-white">
      <style>{`@media print { @page { size: A4 portrait; margin: 0; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <div className="w-full max-w-[210mm] space-y-4 print:space-y-0">
        <div className="flex items-center justify-between print:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Galeri
          </Link>
          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
            Format Poster A4 Siap Cetak
          </span>
        </div>

        <QrCodeCard />

        <p className="text-center text-xs text-slate-500 print:hidden">
          Klik tombol Cetak Poster di atas untuk mencetak langsung dalam ukuran kertas A4.
        </p>
      </div>
    </div>
  );
}
