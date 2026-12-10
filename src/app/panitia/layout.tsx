import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Adverta Media — Panitia Photobooth",
  description:
    "Aplikasi PWA khusus Panitia Outdoor & Pengambilan Foto Khitan Massal Al Fatih.",
  manifest: "/manifest-panitia.json",
  appleWebApp: {
    capable: true,
    title: "Panitia Al Fatih",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: "/brand/panitia-icon-192.png",
    apple: "/brand/panitia-icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0F172A",
};

export default function PanitiaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
