import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { requireRole } from "@/lib/auth";

const execFileAsync = promisify(execFile);

function mapPrinterErrorState(errorCode: number, workOffline: boolean): string {
  if (workOffline) return "Printer Offline / Kabel Terlepas";
  switch (errorCode) {
    case 4:
      return "Kertas Habis (Paper Out)";
    case 5:
      return "Kertas Macet (Paper Jam)";
    case 6:
      return "Tinta Habis / Rendah";
    case 7:
      return "Pintu Printer Terbuka";
    case 8:
      return "Printer Offline";
    default:
      return "";
  }
}

export async function GET(request: Request) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
    }

    if (process.platform !== "win32") {
      return NextResponse.json({
        supported: false,
        printerState: null,
        jobs: [],
      });
    }

    const { searchParams } = new URL(request.url);
    const printerName = (searchParams.get("printerName") || "").trim();
    if (!printerName) {
      return NextResponse.json({
        supported: true,
        printerState: null,
        jobs: [],
      });
    }

    const psScript = `
$target = $env:LENSA_PRINTER_NAME
$p = Get-CimInstance -ClassName Win32_Printer -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq $target } | Select-Object -First 1
$jobs = @(Get-CimInstance -ClassName Win32_PrintJob -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "$target,*" } | ForEach-Object {
  [PSCustomObject]@{
    JobId = $_.JobId
    Document = $_.Document
    JobStatus = if ($_.JobStatus) { $_.JobStatus } else { $_.Status }
    TotalPages = $_.TotalPages
    PagesPrinted = $_.PagesPrinted
  }
})
[PSCustomObject]@{
  Printer = if ($p) {
    [PSCustomObject]@{
      Name = $p.Name
      PortName = $p.PortName
      WorkOffline = [bool]$p.WorkOffline
      PrinterStatus = $p.PrinterStatus
      DetectedErrorState = $p.DetectedErrorState
    }
  } else { $null }
  Jobs = $jobs
} | ConvertTo-Json -Depth 4 -Compress
`;

    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      {
        timeout: 10000,
        env: {
          ...process.env,
          LENSA_PRINTER_NAME: printerName,
        },
      }
    );

    const trimmed = stdout.trim();
    if (!trimmed) {
      return NextResponse.json({
        supported: true,
        printerState: null,
        jobs: [],
      });
    }

    const parsed = JSON.parse(trimmed) as {
      Printer?: {
        Name: string;
        PortName?: string;
        WorkOffline?: boolean;
        PrinterStatus?: number;
        DetectedErrorState?: number;
      } | null;
      Jobs?: Array<{
        JobId: number;
        Document?: string;
        JobStatus?: string;
        TotalPages?: number;
        PagesPrinted?: number;
      }> | null;
    };

    const p = parsed.Printer;
    const jobsRaw = Array.isArray(parsed.Jobs) ? parsed.Jobs : [];

    const errorMsg = p
      ? mapPrinterErrorState(
          Number(p.DetectedErrorState || 0),
          Boolean(p.WorkOffline)
        )
      : "";

    let statusText = "Siap Cetak";
    if (errorMsg) {
      statusText = errorMsg;
    } else if (jobsRaw.length > 0 || p?.PrinterStatus === 4) {
      statusText = "Sedang Mencetak";
    }

    return NextResponse.json({
      supported: true,
      printerState: p
        ? {
            name: p.Name,
            portName: p.PortName || "",
            workOffline: Boolean(p.WorkOffline),
            statusText,
            hasError: Boolean(errorMsg),
          }
        : null,
      jobs: jobsRaw.map((j) => ({
        jobId: j.JobId,
        document: j.Document || "Lembar Foto Lensa26",
        jobStatus: j.JobStatus || "Printing",
        totalPages: Number(j.TotalPages || 1),
        pagesPrinted: Number(j.PagesPrinted || 0),
      })),
    });
  } catch (error) {
    console.error("GET /api/printers/jobs error:", error);
    return NextResponse.json(
      {
        supported: true,
        printerState: null,
        jobs: [],
      },
      { status: 200 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
    }

    if (process.platform !== "win32") {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const printerName = (searchParams.get("printerName") || "").trim();
    const jobIdStr = (searchParams.get("jobId") || "").trim();
    const jobId = Number(jobIdStr);

    if (!printerName || !Number.isInteger(jobId) || jobId <= 0) {
      return NextResponse.json(
        { error: "Parameter printerName dan jobId tidak valid." },
        { status: 400 }
      );
    }

    const psScript = `
$target = $env:LENSA_PRINTER_NAME
$jid = [int]$env:LENSA_JOB_ID
Get-CimInstance -ClassName Win32_PrintJob -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -like "$target,*" -and $_.JobId -eq $jid } |
  Remove-CimInstance -ErrorAction SilentlyContinue
`;

    await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      {
        timeout: 10000,
        env: {
          ...process.env,
          LENSA_PRINTER_NAME: printerName,
          LENSA_JOB_ID: String(jobId),
        },
      }
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/printers/jobs error:", error);
    return NextResponse.json(
      { error: "Gagal membatalkan antrean cetak." },
      { status: 500 }
    );
  }
}
