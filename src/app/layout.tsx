import type { Metadata } from "next";
import {
  Instrument_Sans,
  Red_Hat_Text,
  Spline_Sans_Mono,
} from "next/font/google";
import { getPublicAppBaseUrl } from "@/lib/participant-url";
import "./globals.css";

const redHatText = Red_Hat_Text({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700"],
});

const instrumentSans = Instrument_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const splineSansMono = Spline_Sans_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["500"],
});

const SITE_URL = getPublicAppBaseUrl();
const OG_IMAGE_URL = `${SITE_URL}/og-preview.jpg`;
const SITE_TITLE =
  "Khitan Massal Gratis — Yayasan Cahaya Teladan Al Fatih | Adverta Media";
const SITE_DESCRIPTION =
  "Galeri & Dokumentasi Foto Real-time Khitan Massal Gratis (Sabtu, 26 Desember 2026) — Yayasan Cahaya Teladan Al Fatih, Paiton, Probolinggo. Powered by Adverta Media.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: SITE_URL,
    siteName: "Adverta Media × Khitan Massal Al Fatih",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: OG_IMAGE_URL,
        secureUrl: OG_IMAGE_URL,
        width: 1024,
        height: 523,
        type: "image/jpeg",
        alt: "Galeri Foto Real-time Khitan Massal Gratis — Yayasan Cahaya Teladan Al Fatih by Adverta Media",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [OG_IMAGE_URL],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      data-scroll-behavior="smooth"
      className={`${redHatText.variable} ${instrumentSans.variable} ${splineSansMono.variable} h-full antialiased scroll-smooth`}
    >
      <head>
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://app.midtrans.com" crossOrigin="anonymous" />
      </head>
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans selection:bg-emerald-100 selection:text-emerald-900">
        {children}
      </body>
    </html>
  );
}
