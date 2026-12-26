import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

export const metadata: Metadata = {
  title: "Syarat & Ketentuan — Maps Teknisi ke Sekolah",
  description:
    "Syarat dan Ketentuan penggunaan aplikasi Maps Teknisi ke Sekolah.",
};

export default function TermsPage() {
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
            <FileText className="h-5 w-5 text-zinc-300" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
              Syarat &amp; Ketentuan (Terms &amp; Conditions)
            </h1>
            <p className="text-xs text-zinc-400">
              Terakhir diperbarui: 23 Desember 2026
            </p>
          </div>
        </div>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-zinc-300">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-100">
              1. Ruang Lingkup Layanan
            </h2>
            <p>
              Aplikasi <strong>Maps Teknisi ke Sekolah</strong> disediakan
              sebagai alat bantu perencanaan rute kunjungan lapangan teknisi ke
              lokasi sekolah. Penggunaan aplikasi ini bersifat gratis dan
              berjalan di browser pengguna.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-100">
              2. Akurasi Estimasi Jarak &amp; Waktu Tempuh
            </h2>
            <p>
              Perhitungan jarak dan waktu tempuh bersumber dari data peta terbuka
              OpenStreetMap melalui API OSRM, atau menggunakan perhitungan
              estimasi offline (Haversine × faktor koreksi jalan 1,3 pada
              kecepatan rata-rata 35 km/jam) apabila layanan OSRM tidak
              terjangkau. Nilai tersebut bersifat estimasi perencanaan dan tidak
              memperhitungkan kemacetan lalu lintas real-time, penutupan jalan
              mendadak, atau kondisi cuaca.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-100">
              3. Navigasi &amp; Keselamatan Berkendara
            </h2>
            <p>
              Untuk navigasi belokan demi belokan (<em>turn-by-turn</em>) saat
              berkendara, pengguna diarahkan ke aplikasi Google Maps. Pengguna
              bertanggung jawab penuh untuk mematuhi rambu lalu lintas dan
              mengutamakan keselamatan saat berkendara.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-100">
              4. Tanggung Jawab Data Lokal
            </h2>
            <p>
              Karena data tersimpan di <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-zinc-200">localStorage</code> browser Anda,
              pembersihan cache/data situs browser akan menghapus daftar sekolah
              dan lokasi rumah yang tersimpan.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
