"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import { STORAGE_KEY } from "@/hooks/usePersistedRouteState";

interface DeleteReceipt {
  deleted: boolean;
  scope: string;
  timestamp: string;
}

export default function DeleteAccountPage() {
  const [isDeleting, setIsDeleting] = useState(false);
  const [receipt, setReceipt] = useState<DeleteReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleDeleteData() {
    setIsDeleting(true);
    setError(null);

    try {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
        window.sessionStorage.clear();
      } catch {
        // Abaikan jika browser membatasi akses storage
      }

      const response = await fetch("/api/delete-data", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ confirm: true }),
      });

      if (!response.ok) {
        throw new Error(`Permintaan gagal dengan status ${response.status}`);
      }

      const data = (await response.json()) as DeleteReceipt;
      setReceipt(data);
    } catch {
      setError(
        "Terjadi kesalahan saat mengonfirmasi penghapusan data ke server."
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-10 text-zinc-900 sm:px-6">
      <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-6 sm:p-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Peta
        </Link>

        <div className="mt-6 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50">
            <Trash2 className="h-5 w-5 text-rose-600" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900">
              Hapus Data Pengguna
            </h1>
            <p className="text-xs text-zinc-500">
              Penghapusan permanen data lokal browser (UU PDP &amp; GDPR Art. 17)
            </p>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-zinc-700">
          Tindakan ini akan menghapus seluruh data nama teknisi, koordinat rumah,
          dan daftar sekolah tujuan yang tersimpan di{" "}
          <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs">
            {STORAGE_KEY}
          </code>{" "}
          pada browser Anda serta mencatat konfirmasi penghapusan.
        </p>

        {receipt ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Seluruh Data Lokal Berhasil Dihapus
            </div>
            <dl className="mt-2 space-y-1 text-xs text-emerald-800">
              <div>
                <dt className="inline font-medium">Cakupan:</dt>{" "}
                <dd className="inline font-mono">{receipt.scope}</dd>
              </div>
              <div>
                <dt className="inline font-medium">Waktu Konfirmasi:</dt>{" "}
                <dd className="inline font-mono tabular-nums">
                  {receipt.timestamp}
                </dd>
              </div>
            </dl>
            <Link
              href="/"
              className="mt-4 inline-flex items-center rounded-lg border border-emerald-700 bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Mulai Sesi Baru
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {error ? (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              onClick={handleDeleteData}
              disabled={isDeleting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-600 bg-rose-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-rose-700 disabled:opacity-50"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menghapus Data...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" />
                  Konfirmasi &amp; Hapus Semua Data Saya
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
