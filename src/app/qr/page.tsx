import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { QrCodeCard } from "@/components/QrCodeCard";

export default function QrPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-4">
        <div className="flex items-center justify-between print:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Galeri
          </Link>
          <span className="text-xs font-medium text-slate-400">
            Lensa26 Event QR
          </span>
        </div>

        <QrCodeCard />

        <p className="text-center text-xs text-slate-500">
          Cetak atau tampilkan QR Code ini di area photo booth agar pengunjung
          dapat langsung mengunduh file foto JPG mereka.
        </p>
      </div>
    </div>
  );
}
