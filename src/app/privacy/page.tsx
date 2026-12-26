import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Kebijakan Privasi — Maps Teknisi ke Sekolah",
  description:
    "Kebijakan Privasi aplikasi Maps Teknisi ke Sekolah sesuai UU PDP No. 27/2022 dan GDPR.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-10 text-zinc-100 sm:px-6">
      <div className="mx-auto max-w-3xl rounded-2xl border border-zinc-800 bg-zinc-900 p-6 sm:p-10">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Peta
        </Link>

        <div className="mt-6 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
              Kebijakan Privasi (Privacy Policy)
            </h1>
            <p className="text-xs text-zinc-400">
              Terakhir diperbarui: 23 Desember 2026 • Kepatuhan UU PDP No.
              27/2022 &amp; GDPR
            </p>
          </div>
        </div>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-zinc-300">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-100">
              1. Prinsip Penyimpanan Lokal (Zero-Server PII)
            </h2>
            <p>
              Aplikasi <strong>Maps Teknisi ke Sekolah</strong> dirancang
              dengan arsitektur <em>client-first</em>. Seluruh data yang Anda
              masukkan—termasuk nama teknisi, alamat/koordinat rumah, serta
              daftar sekolah tujuan—disimpan secara eksklusif di{" "}
              <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-zinc-200">
                localStorage
              </code>{" "}
              browser Anda dengan kunci{" "}
              <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-zinc-200">
                maps_teknisi_sekolah_v1
              </code>
              . Server aplikasi tidak menyimpan basis data pengguna atau data
              pribadi (PII).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-100">
              2. Akses Geolocation Browser
            </h2>
            <p>
              Jika Anda menekan tombol <strong>&ldquo;Lokasi Saat Ini&rdquo;</strong>,
              browser akan meminta izin untuk membaca koordinat GPS perangkat
              Anda melalui API Geolocation standar. Koordinat tersebut hanya
              digunakan di sisi klien untuk mengisi titik awal rumah teknisi
              dan tidak dikirim ke server kami.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-100">
              3. Pemrosesan Koordinat ke Layanan Pihak Ketiga
            </h2>
            <p>
              Untuk menyediakan pencarian alamat dan kalkulasi rute jalan,
              aplikasi mengirimkan kueri teks alamat atau koordinat geografis
              secara langsung dari browser Anda ke layanan terbuka berikut:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>OpenStreetMap &amp; Nominatim:</strong> untuk pencarian
                alamat (geocoding) dan resolusi nama jalan (reverse geocoding).
              </li>
              <li>
                <strong>OSRM (Open Source Routing Machine):</strong> untuk
                menghitung jarak berkendara, estimasi durasi, dan geometri jalur
                di peta.
              </li>
              <li>
                <strong>Google Maps Deep Links:</strong> saat Anda mengklik
                tautan navigasi, koordinat awal dan tujuan diteruskan melalui
                parameter URL ke aplikasi/situs Google Maps.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-100">
              4. Hak Penghapusan Data (Right to Erasure)
            </h2>
            <p>
              Sesuai UU Pelindungan Data Pribadi (UU No. 27 Tahun 2022) dan
              GDPR Pasal 17, Anda berhak menghapus seluruh data lokal Anda kapan
              saja melalui tombol <strong>Reset</strong> di dashboard atau
              melalui halaman{" "}
              <Link
                href="/delete-account"
                className="font-medium text-zinc-100 underline"
              >
                Hapus Data Pengguna
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
