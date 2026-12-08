import { v2 as cloudinary } from "cloudinary";

const MAX_JPG_BYTES = 10 * 1024 * 1024; // 10 MB

function configureCloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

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
 * Validates that a file buffer is a genuine JPEG image (FF D8 FF magic bytes)
 * and does not exceed the allowed size limit.
 */
export function validateJpgBuffer(buffer: Buffer, mimeType?: string): void {
  if (mimeType && mimeType !== "image/jpeg" && mimeType !== "image/jpg") {
    throw new Error("Format file tidak valid. Hanya file JPG (image/jpeg) yang diizinkan.");
  }

  if (buffer.byteLength === 0) {
    throw new Error("File JPG kosong.");
  }

  if (buffer.byteLength > MAX_JPG_BYTES) {
    throw new Error("Ukuran file JPG melebihi batas maksimal 10 MB.");
  }

  const isJpegMagic =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  if (!isJpegMagic) {
    throw new Error("Konten file bukan format JPEG yang valid.");
  }
}

export function validatePngBuffer(buffer: Buffer, mimeType?: string): void {
  if (mimeType && mimeType !== "image/png") {
    throw new Error("Format twibbon tidak valid. Hanya file PNG transparan (image/png) yang diizinkan.");
  }

  if (buffer.byteLength === 0) {
    throw new Error("File PNG kosong.");
  }

  if (buffer.byteLength > MAX_JPG_BYTES) {
    throw new Error("Ukuran file PNG melebihi batas maksimal 10 MB.");
  }

  const isPngMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;

  if (!isPngMagic) {
    throw new Error("Konten file bukan format PNG yang valid.");
  }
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
