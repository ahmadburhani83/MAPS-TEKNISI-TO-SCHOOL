export const EAST_JAVA_REGIONS = [
  { code: "050300", label: "Kab. Mojokerto" },
  { code: "056400", label: "Kota Mojokerto" },
  { code: "050400", label: "Kab. Jombang (Wilayah Jombang)" },
  { code: "050700", label: "Kab. Lamongan" },
  { code: "050100", label: "Kab. Gresik" },
  { code: "050200", label: "Kab. Sidoarjo" },
  { code: "056000", label: "Kota Surabaya" },
  { code: "050500", label: "Kab. Bojonegoro" },
] as const;

export type EastJavaRegionCode = (typeof EAST_JAVA_REGIONS)[number]["code"];

export const ALLOWED_REGION_CODES = new Set<string>(
  EAST_JAVA_REGIONS.map((region) => region.code)
);

export const KEMENDIKBUD_JENJANG_OPTIONS = [
  "SD",
  "SMP",
  "SMA",
  "SMK",
  "SLB",
] as const;

export interface KemendikbudSchool {
  npsn: string;
  namaSekolah: string;
  jenjang: string;
  status: string;
  alamat: string;
  kecamatan: string;
  kabupatenKota: string;
  kodeKabKota: string;
  lat: number | null;
  lng: number | null;
}

export interface FetchKemendikbudParams {
  kodeKabKota: string;
  jenjang?: string;
  search?: string;
  page?: number;
  perPage?: number;
  signal?: AbortSignal;
}

export interface FetchKemendikbudResult {
  schools: KemendikbudSchool[];
  totalData: number;
  page: number;
  perPage: number;
}

interface RawSekolahApiItem {
  npsn?: string;
  sekolah?: string;
  bentuk?: string;
  status?: string;
  alamat_jalan?: string;
  kecamatan?: string;
  kabupaten_kota?: string;
  kode_kab_kota?: string;
  lintang?: string | number | null;
  bujur?: string | number | null;
}

interface RawSekolahApiResponse {
  status?: string;
  dataSekolah?: RawSekolahApiItem[];
  total_data?: number;
  page?: number;
  per_page?: number;
}

const KEMENAG_BENTUK_SET = new Set([
  "MI",
  "MTS",
  "MA",
  "MAK",
  "RA",
  "MDT",
  "PP",
]);

const KEMENAG_NAME_PREFIXES = [
  "MIN ",
  "MTSN ",
  "MAN ",
  "MI ",
  "MTS ",
  "MA ",
  "MADRASAH ",
];

export function isKemendikbudNonKemenag(bentuk: string, nama: string): boolean {
  const normalizedBentuk = bentuk.trim().toUpperCase();
  if (KEMENAG_BENTUK_SET.has(normalizedBentuk)) {
    return false;
  }

  const normalizedName = nama.trim().toUpperCase();
  for (const prefix of KEMENAG_NAME_PREFIXES) {
    if (normalizedName.startsWith(prefix)) {
      return false;
    }
  }

  return true;
}

function parseCoordinate(
  raw: string | number | null | undefined,
  min: number,
  max: number
): number | null {
  if (raw === null || raw === undefined || raw === "") {
    return null;
  }
  const parsed = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
  if (!Number.isFinite(parsed) || parsed === 0 || parsed < min || parsed > max) {
    return null;
  }
  return Number(parsed.toFixed(6));
}

export async function fetchKemendikbudSchools({
  kodeKabKota,
  jenjang,
  search,
  page = 1,
  perPage = 50,
  signal,
}: FetchKemendikbudParams): Promise<FetchKemendikbudResult> {
  const safePage = Math.max(1, Math.floor(page));
  const safePerPage = Math.min(200, Math.max(1, Math.floor(perPage)));

  const url = `https://api-sekolah-indonesia.vercel.app/sekolah?kab_kota=${encodeURIComponent(
    kodeKabKota
  )}&page=${safePage}&perPage=${safePerPage}`;

  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
    next: { revalidate: 300 },
  });

  if (!response.ok) {
    throw new Error(
      `API Sekolah Indonesia merespons status ${response.status}`
    );
  }

  const payload = (await response.json()) as RawSekolahApiResponse;
  const rawItems = Array.isArray(payload.dataSekolah)
    ? payload.dataSekolah
    : [];

  const normalizedJenjang = jenjang?.trim().toUpperCase() || "";
  const normalizedSearch = search?.trim().toLowerCase() || "";

  const schools: KemendikbudSchool[] = [];

  for (const item of rawItems) {
    const npsn = String(item.npsn ?? "").trim();
    const namaSekolah = String(item.sekolah ?? "").trim();
    const bentuk = String(item.bentuk ?? "").trim();

    if (!npsn || !namaSekolah) {
      continue;
    }

    if (!isKemendikbudNonKemenag(bentuk, namaSekolah)) {
      continue;
    }

    if (
      normalizedJenjang &&
      normalizedJenjang !== "ALL" &&
      bentuk.toUpperCase() !== normalizedJenjang
    ) {
      continue;
    }

    const alamat = String(item.alamat_jalan ?? "").trim();
    const kecamatan = String(item.kecamatan ?? "").trim();
    const kabupatenKota = String(item.kabupaten_kota ?? "").trim();
    const itemKodeKabKota = String(item.kode_kab_kota ?? kodeKabKota).trim();

    if (normalizedSearch) {
      const haystack = `${npsn} ${namaSekolah} ${bentuk} ${alamat} ${kecamatan} ${kabupatenKota}`.toLowerCase();
      if (!haystack.includes(normalizedSearch)) {
        continue;
      }
    }

    schools.push({
      npsn,
      namaSekolah,
      jenjang: bentuk,
      status: String(item.status ?? "").trim(),
      alamat,
      kecamatan,
      kabupatenKota,
      kodeKabKota: itemKodeKabKota,
      lat: parseCoordinate(item.lintang, -90, 90),
      lng: parseCoordinate(item.bujur, -180, 180),
    });
  }

  return {
    schools,
    totalData:
      typeof payload.total_data === "number"
        ? payload.total_data
        : schools.length,
    page: typeof payload.page === "number" ? payload.page : safePage,
    perPage:
      typeof payload.per_page === "number" ? payload.per_page : safePerPage,
  };
}
