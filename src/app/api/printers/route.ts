import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { requireRole } from "@/lib/auth";
import { validateJpgBuffer } from "@/lib/cloudinary";
import { recordActivity } from "@/lib/activity";

const execFileAsync = promisify(execFile);

export interface DetectedPrinter {
  name: string;
  status: number;
  isDefault: boolean;
  portName?: string;
}

async function listWindowsPrinters(): Promise<DetectedPrinter[]> {
  if (process.platform !== "win32") return [];

  const psCmd = `
Add-Type -AssemblyName System.Drawing
$ports = @{}
try {
  Get-CimInstance -ClassName Win32_Printer -ErrorAction SilentlyContinue | ForEach-Object {
    $ports[$_.Name] = @{ Port = $_.PortName; Default = [bool]$_.Default }
  }
} catch {}
$list = @()
foreach ($name in [System.Drawing.Printing.PrinterSettings]::InstalledPrinters) {
  $info = $ports[$name]
  $list += [PSCustomObject]@{
    Name = $name
    PortName = if ($info) { $info.Port } else { "" }
    Default = if ($info) { $info.Default } else { $false }
  }
}
$list | ConvertTo-Json -Compress
`;

  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", psCmd],
    { timeout: 15000 }
  );

  const trimmed = stdout.trim();
  if (!trimmed) return [];

  const parsed = JSON.parse(trimmed) as
    | { Name: string; PortName?: string; Default?: boolean | null }
    | Array<{ Name: string; PortName?: string; Default?: boolean | null }>;

  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr
    .filter((p) => typeof p?.Name === "string" && p.Name.length > 0)
    .map((p) => ({
      name: p.Name,
      status: 0,
      isDefault: Boolean(p.Default),
      portName: typeof p.PortName === "string" ? p.PortName : "",
    }));
}

export async function GET() {
  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat membaca printer." },
        { status: 403 }
      );
    }

    if (process.platform !== "win32") {
      return NextResponse.json({
        supported: false,
        printers: [],
      });
    }

    const printers = await listWindowsPrinters();
    return NextResponse.json({
      supported: true,
      printers,
    });
  } catch (error) {
    console.error("GET /api/printers error:", error);
    return NextResponse.json(
      {
        supported: false,
        printers: [],
        error: "Gagal membaca daftar printer dari sistem.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  let tempFilePath: string | null = null;

  try {
    const admin = await requireRole(["ADMIN"]);
    if (!admin) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat mencetak." },
        { status: 403 }
      );
    }

    if (process.platform !== "win32") {
      return NextResponse.json(
        { error: "Cetak langsung ke printer lokal hanya didukung di Windows." },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const printerName = formData.get("printerName");
    const paperMode = formData.get("paperMode");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File lembar cetak JPG wajib disertakan." },
        { status: 400 }
      );
    }

    if (typeof printerName !== "string" || !printerName.trim()) {
      return NextResponse.json(
        { error: "Nama printer wajib dipilih." },
        { status: 400 }
      );
    }

    if (paperMode !== "A4_2UP" && paperMode !== "A5_1UP") {
      return NextResponse.json(
        { error: "Mode kertas harus A4_2UP atau A5_1UP." },
        { status: 400 }
      );
    }

    // Verify printer exists in Windows Get-Printer list (prevents invalid/injected printer names)
    const installedPrinters = await listWindowsPrinters();
    const matchedPrinter = installedPrinters.find(
      (p) => p.name === printerName.trim()
    );
    if (!matchedPrinter) {
      return NextResponse.json(
        { error: `Printer "${printerName}" tidak ditemukan di sistem.` },
        { status: 404 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    validateJpgBuffer(buffer, file.type);

    const printTmpDir = path.join(process.cwd(), ".tmp-print");
    await fs.mkdir(printTmpDir, { recursive: true });
    tempFilePath = path.join(
      printTmpDir,
      `lensa26-print-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
    );
    await fs.writeFile(tempFilePath, buffer);

    const psScript = `
Add-Type -AssemblyName System.Drawing
$printerName = $env:LENSA_PRINTER_NAME
$paperMode = $env:LENSA_PAPER_MODE
$filePath = $env:LENSA_PRINT_FILE

$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = $printerName
$doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController

if ($paperMode -eq "A4_2UP") {
  $doc.DefaultPageSettings.Landscape = $true
  $a4 = $doc.PrinterSettings.PaperSizes | Where-Object { $_.Kind -eq [System.Drawing.Printing.PaperKind]::A4 } | Select-Object -First 1
  if ($a4) { $doc.DefaultPageSettings.PaperSize = $a4 }
} else {
  $doc.DefaultPageSettings.Landscape = $false
  $a5 = $doc.PrinterSettings.PaperSizes | Where-Object { $_.Kind -eq [System.Drawing.Printing.PaperKind]::A5 } | Select-Object -First 1
  if ($a5) { $doc.DefaultPageSettings.PaperSize = $a5 }
}

$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(15, 15, 15, 15)

$img = [System.Drawing.Image]::FromFile($filePath)
$doc.add_PrintPage({
  param($sender, $e)
  $bounds = $e.MarginBounds
  $ratio = [Math]::Min($bounds.Width / $img.Width, $bounds.Height / $img.Height)
  $w = [int]($img.Width * $ratio)
  $h = [int]($img.Height * $ratio)
  $x = $bounds.X + [int](($bounds.Width - $w) / 2)
  $y = $bounds.Y + [int](($bounds.Height - $h) / 2)
  $e.Graphics.DrawImage($img, $x, $y, $w, $h)
  $e.HasMorePages = $false
})

try {
  $doc.Print()
} finally {
  $img.Dispose()
  $doc.Dispose()
}
`;

    await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      {
        timeout: 30000,
        env: {
          ...process.env,
          TEMP: printTmpDir,
          TMP: printTmpDir,
          LENSA_PRINTER_NAME: matchedPrinter.name,
          LENSA_PAPER_MODE: paperMode,
          LENSA_PRINT_FILE: tempFilePath,
        },
      }
    );

    void recordActivity({
      action: "Cetak ke Printer",
      category: "PRINT",
      actor: admin.name,
      role: admin.role,
      detail: `Mencetak (${paperMode === "A4_2UP" ? "A4 • 2 Foto" : "A5 • 1 Foto"
        }) ke printer "${matchedPrinter.name}"`,
      request,
    });

    return NextResponse.json({
      ok: true,
      printerName: matchedPrinter.name,
      paperMode,
    });
  } catch (error) {
    console.error("POST /api/printers error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal mengirim dokumen ke printer.",
      },
      { status: 500 }
    );
  } finally {
    if (tempFilePath) {
      await fs.unlink(tempFilePath).catch(() => { });
    }
  }
}
