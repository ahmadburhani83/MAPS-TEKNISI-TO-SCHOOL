import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Maps Teknisi ke Sekolah — Pemetaan Rute Kunjungan",
  description:
    "Aplikasi pemetaan lokasi rumah teknisi ke beberapa sekolah tujuan dengan kalkulasi jarak, estimasi waktu tempuh OSRM, peta OpenStreetMap interaktif, dan tautan Google Maps.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-zinc-50 font-sans text-zinc-900">
        {children}
      </body>
    </html>
  );
}
