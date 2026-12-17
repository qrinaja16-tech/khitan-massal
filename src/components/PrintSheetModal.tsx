"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ExternalLink,
  Printer,
  QrCode,
  RefreshCw,
  Scissors,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import type { PhotoDto } from "@/types/photobooth";
import {
  canvasToJpgBlob,
  clampQrSizePercent,
  createQrCanvas,
  DEFAULT_A5_QR_SIZE_PERCENT,
  DEFAULT_TWIBBON_TRANSFORM,
  loadHtmlImage,
  MAX_A5_QR_SIZE_PERCENT,
  MIN_A5_QR_SIZE_PERCENT,
  OFFICIAL_PRINT_TWIBBON_URL,
  renderTwibbonCanvas,
} from "@/lib/twibbon";
import {
  buildParticipantQrUrl,
  getParticipantSlug,
} from "@/lib/participant-url";

export type PaperPrintMode = "A4_2UP" | "A5_1UP";

interface DetectedPrinter {
  name: string;
  status: number;
  isDefault: boolean;
  portName?: string;
}

interface PrintSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  photos: PhotoDto[];
  initialPhotoId?: string | null;
  initialShowQr?: boolean;
  initialQrSizePercent?: number;
  onMarkPrinted?: (photoIds: string[]) => Promise<void>;
}

async function composePrintSheetJpg(options: {
  paperMode: PaperPrintMode;
  photo1RawUrl: string;
  photo1QrUrl?: string;
  photo2RawUrl?: string;
  photo2QrUrl?: string;
  showCutGuides: boolean;
  showPersonalQr: boolean;
  qrSizePercent: number;
}): Promise<Blob> {
  const {
    paperMode,
    photo1RawUrl,
    photo1QrUrl,
    photo2RawUrl,
    photo2QrUrl,
    showCutGuides,
    showPersonalQr,
    qrSizePercent,
  } = options;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak tersedia.");

  // High-res print canvas (~210-300 DPI)
  if (paperMode === "A4_2UP") {
    canvas.width = 2480;
    canvas.height = 1754;
  } else {
    canvas.width = 1748;
    canvas.height = 2480;
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Always compose printed output with Official A5 Print Twibbon
  const printFrameImg = await loadHtmlImage(OFFICIAL_PRINT_TWIBBON_URL);

  const drawSlot = async (
    rawUrl: string,
    qrUrl: string | undefined,
    x: number,
    y: number,
    w: number,
    h: number
  ) => {
    const rawImg = await loadHtmlImage(rawUrl);
    const qrCanvas =
      showPersonalQr && qrUrl ? await createQrCanvas(qrUrl, "#0F172A") : null;

    const a5Canvas = document.createElement("canvas");
    renderTwibbonCanvas({
      canvas: a5Canvas,
      photoImg: rawImg,
      frameImg: printFrameImg,
      variant: "print",
      cachedQrCanvas: qrCanvas,
      includeQr: Boolean(showPersonalQr && qrCanvas),
      qrSizePercent: clampQrSizePercent(qrSizePercent),
      transform: DEFAULT_TWIBBON_TRANSFORM,
    });

    const scale = Math.min(w / a5Canvas.width, h / a5Canvas.height);
    const drawW = a5Canvas.width * scale;
    const drawH = a5Canvas.height * scale;
    const drawX = x + (w - drawW) / 2;
    const drawY = y + (h - drawH) / 2;
    ctx.drawImage(a5Canvas, drawX, drawY, drawW, drawH);

    if (showCutGuides) {
      ctx.save();
      ctx.strokeStyle = "#94A3B8";
      ctx.lineWidth = 3;
      ctx.setLineDash([16, 12]);
      ctx.strokeRect(drawX - 4, drawY - 4, drawW + 8, drawH + 8);
      ctx.restore();
    }
  };

  const margin = 70;
  if (paperMode === "A4_2UP") {
    const gap = 70;
    const slotW = (canvas.width - margin * 2 - gap) / 2;
    const slotH = canvas.height - margin * 2;
    await drawSlot(photo1RawUrl, photo1QrUrl, margin, margin, slotW, slotH);
    if (photo2RawUrl) {
      await drawSlot(
        photo2RawUrl,
        photo2QrUrl,
        margin + slotW + gap,
        margin,
        slotW,
        slotH
      );
    }
  } else {
    const slotW = canvas.width - margin * 2;
    const slotH = canvas.height - margin * 2;
    await drawSlot(photo1RawUrl, photo1QrUrl, margin, margin, slotW, slotH);
  }

  return canvasToJpgBlob(canvas, 0.95);
}

export function PrintSheetModal({
  isOpen,
  onClose,
  photos,
  initialPhotoId,
  initialShowQr = true,
  initialQrSizePercent = DEFAULT_A5_QR_SIZE_PERCENT,
  onMarkPrinted,
}: PrintSheetModalProps) {
  const [paperMode, setPaperMode] = useState<PaperPrintMode>("A4_2UP");
  const [showCutGuides, setShowCutGuides] = useState(true);
  const [showPersonalQr, setShowPersonalQr] = useState(initialShowQr);
  const [qrSizePercent, setQrSizePercent] = useState<number>(
    clampQrSizePercent(initialQrSizePercent)
  );
  const [slot1Id, setSlot1Id] = useState<string>("");
  const [slot2Id, setSlot2Id] = useState<string>("");
  const [slotSearch, setSlotSearch] = useState<string>("");
  const [markingPrinted, setMarkingPrinted] = useState(false);
  const wasOpenRef = useRef(false);

  // Detected Windows Printers
  const [printers, setPrinters] = useState<DetectedPrinter[]>([]);
  const [printerSupported, setPrinterSupported] = useState(true);
  const [selectedPrinter, setSelectedPrinter] = useState<string>("");
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [printingDirect, setPrintingDirect] = useState(false);
  const [printStage, setPrintStage] = useState<
    "idle" | "composing" | "sending" | "printing" | "done" | "error"
  >("idle");
  const [printerState, setPrinterState] = useState<{
    name: string;
    portName: string;
    workOffline: boolean;
    statusText: string;
    hasError: boolean;
  } | null>(null);
  const [spoolerJobs, setSpoolerJobs] = useState<
    Array<{
      jobId: number;
      document: string;
      jobStatus: string;
      totalPages: number;
      pagesPrinted: number;
    }>
  >([]);
  const [printFeedback, setPrintFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const printablePhotos = useMemo(() => {
    return [...photos].sort((a, b) => {
      const scoreA =
        (a.status === "SIAP_CETAK" ? 2 : 0) + (a.twibbonUrl ? 1 : 0);
      const scoreB =
        (b.status === "SIAP_CETAK" ? 2 : 0) + (b.twibbonUrl ? 1 : 0);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return (
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    });
  }, [photos]);

  const fetchPrinters = useCallback(async () => {
    setLoadingPrinters(true);
    try {
      const res = await fetch("/api/printers", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setPrinterSupported(Boolean(data.supported));
      if (Array.isArray(data.printers)) {
        setPrinters(data.printers);
        setSelectedPrinter((prev) => {
          if (prev && data.printers.some((p: DetectedPrinter) => p.name === prev)) {
            return prev;
          }
          const epsonL385 = data.printers.find((p: DetectedPrinter) => {
            const lower = p.name.toLowerCase();
            return lower.includes("l385") || lower.includes("l-385");
          });
          const epsonOrPhysical =
            epsonL385 ||
            data.printers.find(
              (p: DetectedPrinter) =>
                !p.name.toLowerCase().includes("onenote") &&
                !p.name.toLowerCase().includes("pdf")
            );
          const def = data.printers.find((p: DetectedPrinter) => p.isDefault);
          return epsonOrPhysical?.name || def?.name || data.printers[0]?.name || "";
        });
      }
    } catch {
      // Ignore printer read failure
    } finally {
      setLoadingPrinters(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }

    // Only initialize slots once when modal opens so user's selection is never overwritten by polling
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setPrintFeedback(null);
      fetchPrinters();

      const first =
        printablePhotos.find((p) => p.id === initialPhotoId) ??
        printablePhotos[0];
      const second =
        printablePhotos.find((p) => p.id !== first?.id) ?? first;

      setSlot1Id(first?.id || "");
      setSlot2Id(second?.id || "");
      setShowPersonalQr(initialShowQr);
      setQrSizePercent(clampQrSizePercent(initialQrSizePercent));
    }
  }, [
    isOpen,
    initialPhotoId,
    initialShowQr,
    initialQrSizePercent,
    printablePhotos,
    fetchPrinters,
  ]);

  const filteredSlotPhotos = useMemo(() => {
    const q = slotSearch.trim().toLowerCase();
    if (!q) return printablePhotos;
    return printablePhotos.filter(
      (p) =>
        p.queueCode.toLowerCase().includes(q) ||
        (p.participantName?.toLowerCase().includes(q) ?? false)
    );
  }, [printablePhotos, slotSearch]);

  const fetchPrintJobs = useCallback(async (printerName: string) => {
    if (!printerName) return;
    try {
      const res = await fetch(
        `/api/printers/jobs?printerName=${encodeURIComponent(printerName)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.printerState !== undefined) setPrinterState(data.printerState);
      if (Array.isArray(data.jobs)) setSpoolerJobs(data.jobs);
    } catch {
      // Ignore transient spooler errors
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !selectedPrinter || !printerSupported) return;
    const initialTimer = setTimeout(() => {
      void fetchPrintJobs(selectedPrinter);
    }, 0);
    const intervalMs = printingDirect || spoolerJobs.length > 0 ? 1500 : 4500;
    const timer = setInterval(() => {
      void fetchPrintJobs(selectedPrinter);
    }, intervalMs);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(timer);
    };
  }, [
    isOpen,
    selectedPrinter,
    printerSupported,
    printingDirect,
    spoolerJobs.length,
    fetchPrintJobs,
  ]);

  if (!isOpen) return null;

  const photo1 = printablePhotos.find((p) => p.id === slot1Id) ?? null;
  const photo2 = printablePhotos.find((p) => p.id === slot2Id) ?? null;

  const handleCancelSpoolerJob = async (jobId: number) => {
    if (!selectedPrinter) return;
    try {
      await fetch(
        `/api/printers/jobs?printerName=${encodeURIComponent(
          selectedPrinter
        )}&jobId=${jobId}`,
        { method: "DELETE" }
      );
      await fetchPrintJobs(selectedPrinter);
    } catch {
      // Ignore
    }
  };

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleDirectPrint = async () => {
    if (!photo1 || !selectedPrinter) return;
    setPrintingDirect(true);
    setPrintStage("composing");
    setPrintFeedback(null);

    try {
      const blob = await composePrintSheetJpg({
        paperMode,
        photo1RawUrl: photo1.rawUrl,
        photo1QrUrl: buildParticipantQrUrl(photo1),
        photo2RawUrl:
          paperMode === "A4_2UP" && photo2 ? photo2.rawUrl : undefined,
        photo2QrUrl:
          paperMode === "A4_2UP" && photo2
            ? buildParticipantQrUrl(photo2)
            : undefined,
        showCutGuides,
        showPersonalQr,
        qrSizePercent,
      });

      setPrintStage("sending");
      const formData = new FormData();
      formData.append(
        "file",
        new File([blob], `print-${paperMode}.jpg`, { type: "image/jpeg" })
      );
      formData.append("printerName", selectedPrinter);
      formData.append("paperMode", paperMode);

      const res = await fetch("/api/printers", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setPrintStage("error");
        setPrintFeedback({
          type: "error",
          text: data.error || "Gagal mengirim cetak ke printer.",
        });
        return;
      }

      setPrintStage("printing");
      void fetchPrintJobs(selectedPrinter);

      setPrintStage("done");
      setPrintFeedback({
        type: "success",
        text: `Berhasil dikirim ke printer "${selectedPrinter}" (${paperMode === "A4_2UP" ? "A4 • 2 Foto" : "A5 • 1 Foto"
          })!`,
      });

      if (onMarkPrinted) {
        const printedIds =
          paperMode === "A4_2UP"
            ? Array.from(new Set([slot1Id, slot2Id].filter(Boolean)))
            : [slot1Id].filter(Boolean);
        if (printedIds.length > 0) {
          await onMarkPrinted(printedIds);
        }
      }
    } catch {
      setPrintStage("error");
      setPrintFeedback({
        type: "error",
        text: "Terjadi kesalahan saat menyiapkan lembar cetak.",
      });
    } finally {
      setPrintingDirect(false);
    }
  };

  const handleMarkSelectedPrinted = async () => {
    if (!onMarkPrinted) return;
    const ids =
      paperMode === "A4_2UP"
        ? Array.from(new Set([slot1Id, slot2Id].filter(Boolean)))
        : [slot1Id].filter(Boolean);
    if (ids.length === 0) return;

    setMarkingPrinted(true);
    try {
      await onMarkPrinted(ids);
      onClose();
    } finally {
      setMarkingPrinted(false);
    }
  };

  return (
    <>
      {/* Dynamic @page rule for browser print fallback */}
      <style>{`
        @media print {
          @page {
            size: ${paperMode === "A4_2UP" ? "A4 landscape" : "A5 portrait"};
            margin: 6mm;
          }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* Interactive Modal (hidden during actual browser print) */}
      <div
        className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
        onClick={onClose}
      >
        <div
          className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-5"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                Cetak ke Printer (Baca Printer Terpasang)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Otomatis merender <strong>Twibbon Resmi A5</strong> ke kertas A5
                (1 foto) atau A4 Landscape (2 foto A5 berdampingan).
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Detected Printer Selector */}
          {printerSupported && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="detected-printer-select"
                  className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4 text-blue-900" />
                  Printer Terdeteksi di Sistem ({printers.length}) • Target: EPSON L-385
                </label>
                <button
                  type="button"
                  onClick={fetchPrinters}
                  disabled={loadingPrinters}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-900 hover:underline cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${loadingPrinters ? "animate-spin" : ""}`}
                  />
                  Refresh Printer
                </button>
              </div>

              <select
                id="detected-printer-select"
                value={selectedPrinter}
                onChange={(e) => setSelectedPrinter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900"
              >
                {printers.length === 0 ? (
                  <option value="">Tidak ada printer terdeteksi</option>
                ) : (
                  printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                      {p.portName ? ` [${p.portName}]` : ""}
                      {p.isDefault ? " (Default)" : ""}
                    </option>
                  ))
                )}
              </select>

              {/* Live Print Spooler Status Monitor (EPSON Status UI/UX) */}
              {selectedPrinter && (
                <div className="mt-2.5 bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          printerState?.hasError
                            ? "bg-red-500"
                            : spoolerJobs.length > 0 || printingDirect
                            ? "bg-blue-600 animate-pulse"
                            : "bg-emerald-500"
                        }`}
                      />
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {printerState?.name || selectedPrinter}
                      </span>
                      {printerState?.portName && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-bold text-slate-600">
                          {printerState.portName}
                        </span>
                      )}
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        printerState?.hasError
                          ? "bg-red-50 border-red-200 text-red-700"
                          : spoolerJobs.length > 0 || printingDirect
                          ? "bg-blue-50 border-blue-200 text-blue-800"
                          : "bg-emerald-50 border-emerald-200 text-emerald-700"
                      }`}
                    >
                      {printerState?.statusText || "Siap Cetak"}
                    </span>
                  </div>

                  {/* Progress Bar & Paper Info */}
                  {(printingDirect ||
                    printStage !== "idle" ||
                    spoolerJobs.length > 0) && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                        <span>
                          {printStage === "composing"
                            ? "1/4 Menyiapkan Lembar JPG..."
                            : printStage === "sending"
                            ? "2/4 Mengirim ke Windows Spooler..."
                            : spoolerJobs.length > 0 || printStage === "printing"
                            ? `3/4 Sedang Mencetak (Page ${
                                spoolerJobs[0]?.pagesPrinted ?? 0
                              }/${spoolerJobs[0]?.totalPages ?? 1})`
                            : printStage === "done"
                            ? "4/4 Selesai Dikirim ke Printer ✓"
                            : printStage === "error"
                            ? "Gagal Mencetak"
                            : "Siap"}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {paperMode === "A4_2UP"
                            ? "A4 297×210 mm"
                            : "A5 148×210 mm"}
                        </span>
                      </div>

                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            printStage === "error"
                              ? "bg-red-500 w-full"
                              : printStage === "done" &&
                                spoolerJobs.length === 0
                              ? "bg-emerald-600 w-full"
                              : spoolerJobs.length > 0 ||
                                printStage === "printing"
                              ? "bg-blue-700 w-4/5 animate-pulse"
                              : printStage === "sending"
                              ? "bg-blue-600 w-3/5"
                              : "bg-blue-500 w-1/4"
                          }`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Active Spooler Queue List */}
                  {spoolerJobs.length > 0 && (
                    <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Antrean Print Spooler ({spoolerJobs.length})
                      </p>
                      {spoolerJobs.map((job) => (
                        <div
                          key={job.jobId}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate">
                              #{job.jobId} • {job.document}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              Status: {job.jobStatus} • Page {job.pagesPrinted}/
                              {job.totalPages}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCancelSpoolerJob(job.jobId)}
                            className="px-2 py-1 rounded-md bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[10px] font-bold shrink-0 cursor-pointer"
                          >
                            Batalkan
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {printFeedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${printFeedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
                }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{printFeedback.text}</span>
            </div>
          )}

          {/* Paper Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPaperMode("A4_2UP")}
              className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${paperMode === "A4_2UP"
                ? "border-blue-900 bg-blue-50/70 ring-2 ring-blue-900/10"
                : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
            >
              <p className="text-xs font-extrabold text-slate-900">
                2 File dalam 1 Kertas A4
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                A4 Landscape (297 × 210 mm) • 2 foto potret berdampingan
              </p>
            </button>

            <button
              type="button"
              onClick={() => setPaperMode("A5_1UP")}
              className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${paperMode === "A5_1UP"
                ? "border-blue-900 bg-blue-50/70 ring-2 ring-blue-900/10"
                : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
            >
              <p className="text-xs font-extrabold text-slate-900">
                1 File dalam 1 Kertas A5
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                A5 Portrait (148 × 210 mm) • 1 foto potret penuh
              </p>
            </button>
          </div>

          {/* Slot Search + Scrollable Photo Pickers */}
          <div className="space-y-3">
            <input
              type="search"
              value={slotSearch}
              onChange={(e) => setSlotSearch(e.target.value)}
              placeholder="Cari nomor antrean atau nama anak untuk dicetak..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
            />

            <div
              className={`grid gap-3 ${
                paperMode === "A4_2UP"
                  ? "grid-cols-1 sm:grid-cols-2"
                  : "grid-cols-1"
              }`}
            >
              {/* Slot 1 Scrollable List */}
              <div className="border border-slate-200 rounded-2xl p-2.5 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-slate-700">
                    {paperMode === "A4_2UP"
                      ? "Slot Foto Kiri (Slot 1)"
                      : "Pilih Foto A5"}
                  </span>
                  {photo1 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        photo1.status === "SELESAI_CETAK"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}
                    >
                      {photo1.status === "SELESAI_CETAK"
                        ? "Sudah Dicetak ✓"
                        : "Belum Dicetak"}
                    </span>
                  )}
                </div>

                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {filteredSlotPhotos.map((p) => {
                    const selected = p.id === slot1Id;
                    const isPrinted = p.status === "SELESAI_CETAK";
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSlot1Id(p.id)}
                        className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition cursor-pointer ${
                          selected
                            ? "border-blue-900 bg-blue-50 ring-1 ring-blue-900/20"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={p.twibbonUrl || p.rawUrl}
                          alt={`#${p.queueCode}`}
                          className="w-9 h-11 rounded-md object-cover bg-slate-100 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            #{p.queueCode}.JPG
                            {p.participantName ? ` • ${p.participantName}` : ""}
                          </p>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                              isPrinted
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {isPrinted ? "Sudah Dicetak ✓" : "Belum Dicetak"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Slot 2 Scrollable List */}
              {paperMode === "A4_2UP" && (
                <div className="border border-slate-200 rounded-2xl p-2.5 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-slate-700">
                      Slot Foto Kanan (Slot 2)
                    </span>
                    {photo2 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          photo2.status === "SELESAI_CETAK"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {photo2.status === "SELESAI_CETAK"
                          ? "Sudah Dicetak ✓"
                          : "Belum Dicetak"}
                      </span>
                    )}
                  </div>

                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {filteredSlotPhotos.map((p) => {
                      const selected = p.id === slot2Id;
                      const isPrinted = p.status === "SELESAI_CETAK";
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSlot2Id(p.id)}
                          className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition cursor-pointer ${
                            selected
                              ? "border-blue-900 bg-blue-50 ring-1 ring-blue-900/20"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.twibbonUrl || p.rawUrl}
                            alt={`#${p.queueCode}`}
                            className="w-9 h-11 rounded-md object-cover bg-slate-100 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-extrabold text-slate-900 truncate">
                              #{p.queueCode}.JPG
                              {p.participantName
                                ? ` • ${p.participantName}`
                                : ""}
                            </p>
                            <span
                              className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                isPrinted
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-amber-50 text-amber-700"
                              }`}
                            >
                              {isPrinted ? "Sudah Dicetak ✓" : "Belum Dicetak"}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Cut Guide & Personal QR Toggles + QR Size Slider (Khusus A5 Pojok Kiri Bawah) */}
          <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-2xl p-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCutGuides}
                  onChange={(e) => setShowCutGuides(e.target.checked)}
                  className="rounded accent-blue-900"
                />
                <Scissors className="w-3.5 h-3.5 text-slate-500" />
                Tampilkan garis bantu potong (penggaris &amp; cutter)
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPersonalQr}
                  onChange={(e) => setShowPersonalQr(e.target.checked)}
                  className="rounded accent-blue-900"
                />
                <QrCode className="w-3.5 h-3.5 text-blue-900" />
                Tampilkan QR Code di Pojok Kiri Bawah (Khusus A5)
              </label>
            </div>

            {showPersonalQr && (
              <div className="pt-2 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                    <span>Ukuran QR Code (Pojok Kiri Bawah A5)</span>
                    <span className="font-mono text-blue-900">
                      {qrSizePercent}% (~{Math.round((148 * qrSizePercent) / 100)} mm)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={MIN_A5_QR_SIZE_PERCENT}
                    max={MAX_A5_QR_SIZE_PERCENT}
                    step={1}
                    value={qrSizePercent}
                    onChange={(e) => setQrSizePercent(Number(e.target.value))}
                    className="w-full accent-blue-900 h-1.5"
                  />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {[
                    { label: "Kecil", val: 12 },
                    { label: "Standar", val: 16 },
                    { label: "Besar", val: 22 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setQrSizePercent(opt.val)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                        qrSizePercent === opt.val
                          ? "border-blue-900 bg-blue-900 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Visual Preview of Paper Sheet (uses Official A5 Print Twibbon) */}
          <div className="bg-slate-100 border border-slate-200 rounded-2xl p-4 flex items-center justify-center">
            {paperMode === "A4_2UP" ? (
              <div className="w-full max-w-xl aspect-[297/210] bg-white shadow-md rounded-lg p-3 grid grid-cols-2 gap-3 border border-slate-200">
                {[photo1, photo2].map((p, idx) => (
                  <div
                    key={idx}
                    className={`relative w-full h-full flex items-center justify-center overflow-hidden ${showCutGuides
                      ? "border border-dashed border-slate-400 p-1"
                      : ""
                      }`}
                  >
                    {p ? (
                      <div className="relative h-full aspect-[721/1024] max-w-full overflow-hidden bg-white">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={p.rawUrl}
                          alt={`Slot ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={OFFICIAL_PRINT_TWIBBON_URL}
                          alt="Twibbon Resmi A5"
                          className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                        />
                        {showPersonalQr && (
                          <div
                            style={{ width: `${qrSizePercent}%` }}
                            className="absolute bottom-[2%] left-[3%] bg-white px-[1.4%] py-[1.2%] rounded-md shadow-md border border-slate-300 flex flex-col items-center gap-[2px]"
                          >
                            <span
                              style={{
                                fontSize: `${Math.max(5, Math.round(qrSizePercent * 0.34))}px`,
                              }}
                              className="font-extrabold text-slate-900 leading-none tracking-tight whitespace-nowrap"
                            >
                              BUTUH FOTO?
                            </span>
                            <div className="w-full aspect-square">
                              <QRCodeSVG
                                value={buildParticipantQrUrl(p)}
                                level="M"
                                bgColor="#FFFFFF"
                                fgColor="#0F172A"
                                includeMargin={false}
                                className="w-full h-full"
                              />
                            </div>
                            <span
                              style={{
                                fontSize: `${Math.max(5, Math.round(qrSizePercent * 0.32))}px`,
                              }}
                              className="w-full text-center py-[2px] rounded bg-emerald-700 text-white font-extrabold leading-none tracking-tight whitespace-nowrap"
                            >
                              SCAN DI SINI
                            </span>
                          </div>
                        )}
                        <a
                          href={`/${getParticipantSlug(p)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900/75 hover:bg-slate-900 text-white text-[10px] font-semibold"
                        >
                          <ExternalLink className="w-2.5 h-2.5" />
                          Tes QR
                        </a>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Kosong</span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="w-full max-w-[260px] aspect-[148/210] bg-white shadow-md rounded-lg p-3 flex items-center justify-center border border-slate-200">
                <div
                  className={`relative w-full h-full flex items-center justify-center overflow-hidden ${showCutGuides
                    ? "border border-dashed border-slate-400 p-1"
                    : ""
                    }`}
                >
                  {photo1 ? (
                    <div className="relative h-full aspect-[721/1024] max-w-full overflow-hidden bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo1.rawUrl}
                        alt="Slot A5"
                        className="w-full h-full object-cover"
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={OFFICIAL_PRINT_TWIBBON_URL}
                        alt="Twibbon Resmi A5"
                        className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                      />
                      {showPersonalQr && (
                        <div
                          style={{ width: `${qrSizePercent}%` }}
                          className="absolute bottom-[2%] left-[3%] bg-white px-[1.4%] py-[1.2%] rounded-md shadow-md border border-slate-300 flex flex-col items-center gap-[2px]"
                        >
                          <span
                            style={{
                              fontSize: `${Math.max(5, Math.round(qrSizePercent * 0.34))}px`,
                            }}
                            className="font-extrabold text-slate-900 leading-none tracking-tight whitespace-nowrap"
                          >
                            BUTUH FOTO?
                          </span>
                          <div className="w-full aspect-square">
                            <QRCodeSVG
                              value={buildParticipantQrUrl(photo1)}
                              level="M"
                              bgColor="#FFFFFF"
                              fgColor="#0F172A"
                              includeMargin={false}
                              className="w-full h-full"
                            />
                          </div>
                          <span
                            style={{
                              fontSize: `${Math.max(5, Math.round(qrSizePercent * 0.32))}px`,
                            }}
                            className="w-full text-center py-[2px] rounded bg-emerald-700 text-white font-extrabold leading-none tracking-tight whitespace-nowrap"
                          >
                            SCAN DI SINI
                          </span>
                        </div>
                      )}
                      <a
                        href={`/${getParticipantSlug(photo1)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900/75 hover:bg-slate-900 text-white text-[10px] font-semibold"
                      >
                        <ExternalLink className="w-2.5 h-2.5" />
                        Tes QR
                      </a>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">Kosong</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            {onMarkPrinted && (
              <button
                type="button"
                disabled={markingPrinted}
                onClick={handleMarkSelectedPrinted}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {markingPrinted ? "Menyimpan..." : "Tandai Selesai Cetak"}
              </button>
            )}

            <button
              type="button"
              onClick={handleBrowserPrint}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Dialog Print Browser
            </button>

            {printerSupported && (
              <button
                type="button"
                disabled={printingDirect || !selectedPrinter || !photo1}
                onClick={handleDirectPrint}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold shadow-sm transition disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {printingDirect
                  ? "Mengirim ke Printer..."
                  : `Cetak Langsung (${paperMode === "A4_2UP" ? "A4 • 2 Foto" : "A5 • 1 Foto"})`}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Actual Printable Area (only visible when printing via browser dialog — always uses Official A5 Twibbon) */}
      <div className="hidden print:flex fixed inset-0 bg-white items-center justify-center z-[9999]">
        {paperMode === "A4_2UP" ? (
          <div className="w-full h-full grid grid-cols-2 gap-4 items-center justify-items-center">
            {[photo1, photo2].map((p, idx) => (
              <div
                key={idx}
                className={`relative w-full h-full flex items-center justify-center ${showCutGuides ? "border border-dashed border-slate-400 p-1" : ""
                  }`}
              >
                {p && (
                  <div className="relative h-full aspect-[721/1024] max-w-full overflow-hidden bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.rawUrl}
                      alt={`Print Slot ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={OFFICIAL_PRINT_TWIBBON_URL}
                      alt="Twibbon Resmi A5"
                      className="absolute inset-0 w-full h-full object-fill"
                    />
                    {showPersonalQr && (
                      <div
                        style={{ width: `${qrSizePercent}%` }}
                        className="absolute bottom-[2%] left-[3%] bg-white px-[1.5%] py-[1.2%] rounded-lg border border-slate-300 flex flex-col items-center gap-0.5"
                      >
                        <span
                          style={{
                            fontSize: `${Math.max(7, Math.round(qrSizePercent * 0.52))}px`,
                          }}
                          className="font-extrabold text-slate-900 leading-none whitespace-nowrap"
                        >
                          BUTUH FOTO?
                        </span>
                        <div className="w-full aspect-square">
                          <QRCodeSVG
                            value={buildParticipantQrUrl(p)}
                            level="M"
                            bgColor="#FFFFFF"
                            fgColor="#0F172A"
                            includeMargin={false}
                            className="w-full h-full"
                          />
                        </div>
                        <span
                          style={{
                            fontSize: `${Math.max(7, Math.round(qrSizePercent * 0.48))}px`,
                          }}
                          className="w-full text-center py-0.5 rounded bg-emerald-700 text-white font-extrabold leading-none whitespace-nowrap"
                        >
                          SCAN DI SINI
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div
            className={`relative w-full h-full flex items-center justify-center ${showCutGuides ? "border border-dashed border-slate-400 p-1" : ""
              }`}
          >
            {photo1 && (
              <div className="relative h-full aspect-[721/1024] max-w-full overflow-hidden bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo1.rawUrl}
                  alt="Print Slot A5"
                  className="w-full h-full object-cover"
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={OFFICIAL_PRINT_TWIBBON_URL}
                  alt="Twibbon Resmi A5"
                  className="absolute inset-0 w-full h-full object-fill"
                />
                {showPersonalQr && (
                  <div
                    style={{ width: `${qrSizePercent}%` }}
                    className="absolute bottom-[2%] left-[3%] bg-white px-[1.5%] py-[1.2%] rounded-lg border border-slate-300 flex flex-col items-center gap-0.5"
                  >
                    <span
                      style={{
                        fontSize: `${Math.max(8, Math.round(qrSizePercent * 0.58))}px`,
                      }}
                      className="font-extrabold text-slate-900 leading-none whitespace-nowrap"
                    >
                      BUTUH FOTO?
                    </span>
                    <div className="w-full aspect-square">
                      <QRCodeSVG
                        value={buildParticipantQrUrl(photo1)}
                        level="M"
                        bgColor="#FFFFFF"
                        fgColor="#0F172A"
                        includeMargin={false}
                        className="w-full h-full"
                      />
                    </div>
                    <span
                      style={{
                        fontSize: `${Math.max(8, Math.round(qrSizePercent * 0.54))}px`,
                      }}
                      className="w-full text-center py-0.5 rounded bg-emerald-700 text-white font-extrabold leading-none whitespace-nowrap"
                    >
                      SCAN DI SINI
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
