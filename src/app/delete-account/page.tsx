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
    <div className="min-h-screen bg-zinc-950 px-4 py-10 text-zinc-100 sm:px-6">
      <div className="mx-auto max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900 p-6 sm:p-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Peta
        </Link>

        <div className="mt-6 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-800 bg-rose-950/60">
            <Trash2 className="h-5 w-5 text-rose-400" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
              Hapus Data Pengguna
            </h1>
            <p className="text-xs text-zinc-400">
              Penghapusan permanen data lokal browser (UU PDP &amp; GDPR Art. 17)
            </p>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-zinc-300">
          Tindakan ini akan menghapus seluruh data nama teknisi, koordinat rumah,
          dan daftar sekolah tujuan yang tersimpan di{" "}
          <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-zinc-200">
            {STORAGE_KEY}
          </code>{" "}
          pada browser Anda serta mencatat konfirmasi penghapusan.
        </p>

        {receipt ? (
          <div className="mt-6 rounded-xl border border-emerald-800 bg-emerald-950/60 p-4 text-sm text-emerald-200">
            <div className="flex items-center gap-2 font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Seluruh Data Lokal Berhasil Dihapus
            </div>
            <dl className="mt-2 space-y-1 text-xs text-emerald-300/90">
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
              className="mt-4 inline-flex items-center rounded-lg border border-emerald-600 bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
            >
              Mulai Sesi Baru
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {error ? (
              <p className="rounded-lg border border-rose-800 bg-rose-950/60 px-3 py-2 text-xs text-rose-300">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              onClick={handleDeleteData}
              disabled={isDeleting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-600 bg-rose-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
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
