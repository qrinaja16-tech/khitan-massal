export const DEFAULT_PUBLIC_APP_URL = "https://adverta-khitan.vercel.app";

export function getPublicAppBaseUrl(): string {
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || "").trim();
  const isEnvLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(
    envUrl
  );
  // khitan-massal.vercel.app adalah situs pendaftaran umum terpisah;
  // QR foto peserta & galeri selalu wajib mengarah ke adverta-khitan.vercel.app
  const isUmumDomain = /^https?:\/\/khitan-massal\.vercel\.app(\/|$)/i.test(
    envUrl
  );
  return (
    envUrl && !isEnvLocal && !isUmumDomain ? envUrl : DEFAULT_PUBLIC_APP_URL
  ).replace(/\/+$/, "");
}

export function getParticipantSlug(photo: {
  slug?: string | null;
  queueNumber: number;
}): string {
  return (
    photo.slug?.trim() ||
    `peserta-${String(photo.queueNumber).padStart(3, "0")}`
  );
}

export function buildParticipantQrUrl(photo: {
  slug?: string | null;
  queueNumber: number;
}): string {
  return `${getPublicAppBaseUrl()}/${getParticipantSlug(photo)}`;
}
