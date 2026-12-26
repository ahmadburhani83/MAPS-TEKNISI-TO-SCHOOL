import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchCoordsByNpsnBatch } from "@/lib/kemendikbud";

const BodySchema = z.object({
  npsns: z.array(z.string().trim().regex(/^\d{8}$/)).min(1).max(40),
});

export async function POST(request: Request) {
  try {
    const raw = (await request.json()) as unknown;
    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Daftar NPSN tidak valid (maksimal 40 NPSN)." },
        { status: 400 }
      );
    }

    const coords = await fetchCoordsByNpsnBatch(parsed.data.npsns, request.signal);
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
            : "Gagal mengambil koordinat dari Referensi Kemendikdasmen.",
      },
      { status: 500 }
    );
  }
}
