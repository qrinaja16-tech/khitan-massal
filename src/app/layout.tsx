import type { Metadata } from "next";
import {
  Instrument_Sans,
  Red_Hat_Text,
  Spline_Sans_Mono,
} from "next/font/google";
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

export const metadata: Metadata = {
  title: "Khitan Massal Gratis — Yayasan Cahaya Teladan Al Fatih | Adverta Media",
  description:
    "Galeri & Dokumentasi Foto Khitan Massal Gratis (26 Desember 2026) — Yayasan Cahaya Teladan Al Fatih, Paiton, Probolinggo. Powered by Adverta Media.",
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
