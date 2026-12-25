import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ALLOWED_REGION_CODES,
  EAST_JAVA_REGIONS,
  fetchKemendikbudSchools,
  fetchReferensiKemendikdasmen,
  type KemendikbudSchool,
} from "@/lib/kemendikbud";

const QuerySchema = z.object({
  kodeKabKota: z.string().trim().min(1),
  category: z.enum(["paud", "dikdas", "dikmen", "dikmas"]).optional(),
  jenjang: z.string().trim().optional(),
  q: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(200).default(50),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = QuerySchema.safeParse({
    kodeKabKota: searchParams.get("kodeKabKota") ?? "",
    category: searchParams.get("category") ?? undefined,
    jenjang: searchParams.get("jenjang") ?? undefined,
    q: searchParams.get("q") ?? undefined,
    page: searchParams.get("page") ?? 1,
    perPage: searchParams.get("perPage") ?? 50,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Parameter query tidak valid.",
      },
      { status: 400 }
    );
  }

  const { kodeKabKota, category, jenjang, q, page, perPage } = parsed.data;
  const isAllRegions = kodeKabKota.toUpperCase() === "ALL";

  if (!isAllRegions && !ALLOWED_REGION_CODES.has(kodeKabKota)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Kode kabupaten/kota tidak termasuk dalam 8 wilayah Jawa Timur yang diizinkan.",
      },
      { status: 400 }
    );
  }

  try {
    if (category && !isAllRegions) {
      const refSchools = await fetchReferensiKemendikdasmen({
        kodeKabKota,
        category,
        jenjang,
        search: q,
        signal: request.signal,
      });
      return NextResponse.json({
        ok: true,
        schools: refSchools,
        totalData: refSchools.length,
        page: 1,
        perPage: refSchools.length,
      });
    }

    if (isAllRegions) {
      const perRegionLimit = Math.min(50, perPage);
      const settled = await Promise.allSettled(
        EAST_JAVA_REGIONS.map((region) =>
          fetchKemendikbudSchools({
            kodeKabKota: region.code,
            jenjang,
            search: q,
            page: 1,
            perPage: perRegionLimit,
            signal: request.signal,
          })
        )
      );

      const mergedSchools: KemendikbudSchool[] = [];
      let totalData = 0;

      for (const result of settled) {
        if (result.status === "fulfilled") {
          mergedSchools.push(...result.value.schools);
          totalData += result.value.totalData;
        }
      }

      return NextResponse.json({
        ok: true,
        schools: mergedSchools,
        totalData,
        page: 1,
        perPage: perRegionLimit,
      });
    }

    const result = await fetchKemendikbudSchools({
      kodeKabKota,
      jenjang,
      search: q,
      page,
      perPage,
      signal: request.signal,
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal mengambil data sekolah dari API Kemendikbud.";
    return NextResponse.json(
      {
        ok: false,
        error: message,
      },
      { status: 502 }
    );
  }
}
