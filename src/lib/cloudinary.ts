import { v2 as cloudinary } from "cloudinary";

const MAX_UPLOAD_BYTES = Math.floor(4.5 * 1024 * 1024); // 4.5 MB (batas serverless Vercel)

function cleanEnv(raw?: string): string {
  if (!raw) return "";
  let s = raw.trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function assertNoDisguisedPayload(buffer: Buffer): void {
  const sample = buffer.subarray(0, 4096).toString("latin1").toLowerCase();
  if (
    sample.includes("<?php") ||
    sample.includes("<svg") ||
    sample.includes("<script") ||
    sample.includes("<!doctype html")
  ) {
    throw new Error("File ditolak karena mengandung konten berbahaya.");
  }
}

function configureCloudinary() {
  const cloudName = cleanEnv(process.env.CLOUDINARY_CLOUD_NAME);
  const apiKey = cleanEnv(process.env.CLOUDINARY_API_KEY);
  const apiSecret = cleanEnv(process.env.CLOUDINARY_API_SECRET);

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      "Konfigurasi Cloudinary belum lengkap. Periksa CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, dan CLOUDINARY_API_SECRET."
    );
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

/**
 * Validates that a file buffer is a genuine JPEG image (FF D8 FF magic bytes),
 * contains no disguised PHP/SVG/HTML payload, and is <= 4.5 MB.
 */
export function validateJpgBuffer(buffer: Buffer, mimeType?: string): void {
  if (mimeType && mimeType !== "image/jpeg" && mimeType !== "image/jpg") {
    throw new Error("Format file tidak valid. Hanya file JPG (image/jpeg) yang diizinkan.");
  }

  if (buffer.byteLength === 0) {
    throw new Error("File JPG kosong.");
  }

  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("Ukuran file JPG melebihi batas maksimal 4.5 MB.");
  }

  const isJpegMagic =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  if (!isJpegMagic) {
    throw new Error("Konten file bukan format JPEG yang valid.");
  }

  assertNoDisguisedPayload(buffer);
}

export function validatePngBuffer(buffer: Buffer, mimeType?: string): void {
  if (mimeType && mimeType !== "image/png") {
    throw new Error("Format twibbon tidak valid. Hanya file PNG transparan (image/png) yang diizinkan.");
  }

  if (buffer.byteLength === 0) {
    throw new Error("File PNG kosong.");
  }

  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("Ukuran file PNG melebihi batas maksimal 4.5 MB.");
  }

  const isPngMagic =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (!isPngMagic) {
    throw new Error("Konten file bukan format PNG yang valid.");
  }

  assertNoDisguisedPayload(buffer);
}

export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
  width: number;
  height: number;
  bytes: number;
}

export async function uploadJpgToCloudinary(
  buffer: Buffer,
  options: {
    subfolder: "raw" | "twibbon";
    publicId: string;
  }
): Promise<CloudinaryUploadResult> {
  configureCloudinary();
  const baseFolder = process.env.CLOUDINARY_FOLDER || "lensa26-photobooth";
  const folder = `${baseFolder}/${options.subfolder}`;

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: options.publicId,
        format: "jpg",
        resource_type: "image",
        overwrite: true,
      },
      (error, result) => {
        if (error || !result) {
          reject(
            new Error(
              error?.message || "Gagal mengunggah file JPG ke Cloudinary."
            )
          );
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
        });
      }
    );

    stream.end(buffer);
  });
}

export async function uploadPngToCloudinary(
  buffer: Buffer,
  options: {
    publicId: string;
  }
): Promise<CloudinaryUploadResult> {
  configureCloudinary();
  const baseFolder = process.env.CLOUDINARY_FOLDER || "lensa26-photobooth";
  const folder = `${baseFolder}/frames`;

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: options.publicId,
        format: "png",
        resource_type: "image",
        overwrite: true,
      },
      (error, result) => {
        if (error || !result) {
          reject(
            new Error(
              error?.message || "Gagal mengunggah frame PNG ke Cloudinary."
            )
          );
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
        });
      }
    );

    stream.end(buffer);
  });
}

export async function deleteFromCloudinary(publicId: string): Promise<void> {
  try {
    configureCloudinary();
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch {
    // Ignore cleanup errors
  }
}
