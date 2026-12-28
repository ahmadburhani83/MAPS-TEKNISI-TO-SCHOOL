import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchCoordsByNpsnBatch } from "@/lib/kemendikbud";

const SchoolLookupSchema = z.object({
  npsn: z.string().trim().regex(/^\d{8}$/),
  namaSekolah: z.string().trim().optional(),
  alamat: z.string().trim().optional(),
  kecamatan: z.string().trim().optional(),
  kabupatenKota: z.string().trim().optional(),
  kodeKabKota: z.string().trim().optional(),
});

const BodySchema = z.object({
  npsns: z.array(z.string().trim().regex(/^\d{8}$/)).max(40).optional(),
  schools: z.array(SchoolLookupSchema).max(40).optional(),
});

export async function POST(request: Request) {
  try {
    const raw = (await request.json()) as unknown;
    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Daftar NPSN/sekolah tidak valid (maksimal 40)." },
        { status: 400 }
      );
    }

    const input =
      parsed.data.schools && parsed.data.schools.length > 0
        ? parsed.data.schools
        : parsed.data.npsns ?? [];

    if (input.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Minimal 1 NPSN atau sekolah harus dikirim." },
        { status: 400 }
      );
    }

    const coords = await fetchCoordsByNpsnBatch(input, request.signal);
    return NextResponse.json({
      ok: true,
      coords,
      foundCount: Object.keys(coords).length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengambil koordinat sekolah.",
      },
      { status: 500 }
    );
  }
}
