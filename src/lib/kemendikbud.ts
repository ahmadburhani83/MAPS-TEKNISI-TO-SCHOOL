export const EAST_JAVA_REGIONS = [
  { code: "050300", label: "Mojokerto (Kab. & Kota)" },
  { code: "050400", label: "Kab. Jombang (Wilayah Jombang)" },
  { code: "050700", label: "Kab. Lamongan" },
  { code: "050100", label: "Kab. Gresik" },
  { code: "050200", label: "Kab. Sidoarjo" },
  { code: "056000", label: "Kota Surabaya" },
  { code: "050500", label: "Kab. Bojonegoro" },
] as const;

export const REGION_BOUNDS: Record<
  string,
  { minLat: number; maxLat: number; minLng: number; maxLng: number }
> = {
  // Mojokerto (Kab. & Kota)
  "050300": { minLat: -7.82, maxLat: -7.28, minLng: 112.26, maxLng: 112.72 },
  "056400": { minLat: -7.82, maxLat: -7.28, minLng: 112.26, maxLng: 112.72 },
  // Kab. Jombang
  "050400": { minLat: -7.82, maxLat: -7.32, minLng: 112.02, maxLng: 112.48 },
  // Kab. Lamongan
  "050700": { minLat: -7.42, maxLat: -6.82, minLng: 112.05, maxLng: 112.56 },
  // Kab. Gresik (termasuk Bawean di utara)
  "050100": { minLat: -7.45, maxLat: -5.68, minLng: 112.35, maxLng: 112.76 },
  // Kab. Sidoarjo
  "050200": { minLat: -7.62, maxLat: -7.30, minLng: 112.45, maxLng: 112.88 },
  // Kota Surabaya
  "056000": { minLat: -7.38, maxLat: -7.17, minLng: 112.58, maxLng: 112.86 },
  // Kab. Bojonegoro
  "050500": { minLat: -7.52, maxLat: -6.95, minLng: 111.42, maxLng: 112.16 },
};

export function resolveRegionCodeFromLabel(
  kodeOrLabel: string | undefined
): string | null {
  const raw = (kodeOrLabel ?? "").trim();
  if (!raw) return null;
  if (REGION_BOUNDS[raw]) return raw;
  const lower = raw.toLowerCase();
  if (lower.includes("mojokerto")) return "050300";
  if (lower.includes("jombang")) return "050400";
  if (lower.includes("lamongan")) return "050700";
  if (lower.includes("gresik")) return "050100";
  if (lower.includes("sidoarjo")) return "050200";
  if (lower.includes("surabaya")) return "056000";
  if (lower.includes("bojonegoro")) return "050500";
  return null;
}

export function isCoordinateInRegion(
  lat: number | null,
  lng: number | null,
  kodeOrLabel?: string
): boolean {
  if (lat === null || lng === null) return false;
  const code = resolveRegionCodeFromLabel(kodeOrLabel);
  const bounds = code
    ? REGION_BOUNDS[code]
    : { minLat: -8.8, maxLat: -5.6, minLng: 111.0, maxLng: 114.6 };
  return (
    lat >= bounds.minLat &&
    lat <= bounds.maxLat &&
    lng >= bounds.minLng &&
    lng <= bounds.maxLng
  );
}

export type EastJavaRegionCode = (typeof EAST_JAVA_REGIONS)[number]["code"];

export const ALLOWED_REGION_CODES = new Set<string>([
  ...EAST_JAVA_REGIONS.map((region) => region.code),
  "056400",
]);

export const KEMENDIKBUD_JENJANG_OPTIONS = [
  "TK",
  "KB",
  "SPS",
  "TPA",
  "SD",
  "SMP",
  "SMA",
  "SMK",
  "SLB",
  "PKBM",
  "SKB",
] as const;

export type ReferensiCategory = "paud" | "dikdas" | "dikmen" | "dikmas";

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
  coordSource?: "school" | "desa" | "";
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
  "PPS",
  "PONDOK PESANTREN",
  "PKPPS",
  "PDF",
  "SPM",
]);

const KEMENAG_NAME_PREFIXES = [
  "MIN ",
  "MTSN ",
  "MAN ",
  "MI ",
  "MTS ",
  "MA ",
  "RA ",
  "RA.",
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

    const rawLat = parseCoordinate(item.lintang, -90, 90);
    const rawLng = parseCoordinate(item.bujur, -180, 180);
    const inRegion = isCoordinateInRegion(
      rawLat,
      rawLng,
      itemKodeKabKota || kabupatenKota
    );

    schools.push({
      npsn,
      namaSekolah,
      jenjang: bentuk,
      status: String(item.status ?? "").trim(),
      alamat,
      kecamatan,
      kabupatenKota,
      kodeKabKota: itemKodeKabKota,
      lat: inRegion ? rawLat : null,
      lng: inRegion ? rawLng : null,
      coordSource: inRegion ? "school" : "",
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

const BASE_REFERENSI = "https://referensi.data.kemendikdasmen.go.id";

function decodeHtmlEntities(input: string): string {
  return input
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#039;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&nbsp;", " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, " "));
}

function parseReferensiRows(
  html: string,
  kecamatan: string,
  kabupatenKota: string,
  kodeKabKota: string
): KemendikbudSchool[] {
  const tbodyMatch = html.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) return [];

  const rows: KemendikbudSchool[] = [];
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trRegex.exec(tbodyMatch[1])) !== null) {
    const cells: string[] = [];
    const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRegex.exec(trMatch[1])) !== null) {
      cells.push(stripTags(tdMatch[1]));
    }

    if (cells.length < 7) continue;
    const npsn = cells[1].trim();
    if (!/^\d{8}$/.test(npsn)) continue;

    const namaSekolah = cells[2].trim();
    const bentuk = cells[3].trim();
    const statusRaw = cells[4].trim().toUpperCase();
    const status =
      statusRaw === "NEGERI" ? "N" : statusRaw === "SWASTA" ? "S" : statusRaw;
    const alamatJalan = cells[5].trim();
    const desa = cells[6].trim();
    const alamat = [alamatJalan, desa].filter(Boolean).join(", ");

    if (!namaSekolah || !isKemendikbudNonKemenag(bentuk, namaSekolah)) {
      continue;
    }

    rows.push({
      npsn,
      namaSekolah,
      jenjang: bentuk,
      status,
      alamat,
      kecamatan,
      kabupatenKota,
      kodeKabKota,
      lat: null,
      lng: null,
      coordSource: "",
    });
  }

  return rows;
}

export async function fetchReferensiKemendikdasmen({
  kodeKabKota,
  category,
  jenjang,
  search,
  signal,
}: {
  kodeKabKota: string;
  category: ReferensiCategory;
  jenjang?: string;
  search?: string;
  signal?: AbortSignal;
}): Promise<KemendikbudSchool[]> {
  const regionMeta = EAST_JAVA_REGIONS.find((r) => r.code === kodeKabKota);
  const kabupatenKota = regionMeta?.label ?? kodeKabKota;
  const prefix4 = kodeKabKota.slice(0, 4);

  const indexUrl = `${BASE_REFERENSI}/satpen/${category}/${kodeKabKota}/2`;
  const indexRes = await fetch(indexUrl, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal,
    next: { revalidate: 3600 },
  });
  if (!indexRes.ok) {
    throw new Error(
      `Referensi Kemendikdasmen (${category}) merespons status ${indexRes.status}`
    );
  }
  const indexHtml = await indexRes.text();

  const kecRegex = new RegExp(
    `href=["']([^"']*${prefix4}\\d{2}[^"']*/3[^"']*)["'][^>]*>([^<]+)<`,
    "gi"
  );
  const kecTasks: Array<{ url: string; kecamatan: string }> = [];
  const seenUrls = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = kecRegex.exec(indexHtml)) !== null) {
    const href = decodeHtmlEntities(m[1]);
    const fullUrl = href.startsWith("http")
      ? href
      : `${BASE_REFERENSI}${href.startsWith("/") ? "" : "/"}${href}`;
    if (seenUrls.has(fullUrl)) continue;
    seenUrls.add(fullUrl);
    kecTasks.push({ url: fullUrl, kecamatan: decodeHtmlEntities(m[2]) });
  }

  const normalizedJenjang = jenjang?.trim().toUpperCase() || "";
  const normalizedSearch = search?.trim().toLowerCase() || "";
  const deduped = new Map<string, KemendikbudSchool>();

  for (let i = 0; i < kecTasks.length; i += 8) {
    const batch = kecTasks.slice(i, i + 8);
    const settled = await Promise.allSettled(
      batch.map(async (task) => {
        const res = await fetch(task.url, {
          headers: { "User-Agent": "Mozilla/5.0" },
          signal,
          next: { revalidate: 3600 },
        });
        if (!res.ok) return [];
        const html = await res.text();
        return parseReferensiRows(
          html,
          task.kecamatan,
          kabupatenKota,
          kodeKabKota
        );
      })
    );

    for (const res of settled) {
      if (res.status !== "fulfilled") continue;
      for (const row of res.value) {
        if (
          normalizedJenjang &&
          normalizedJenjang !== "ALL" &&
          row.jenjang.toUpperCase() !== normalizedJenjang
        ) {
          continue;
        }
        if (normalizedSearch) {
          const hay = `${row.npsn} ${row.namaSekolah} ${row.jenjang} ${row.alamat} ${row.kecamatan} ${row.kabupatenKota}`.toLowerCase();
          if (!hay.includes(normalizedSearch)) continue;
        }
        if (!deduped.has(row.npsn)) {
          deduped.set(row.npsn, row);
        }
      }
    }
  }

  return Array.from(deduped.values());
}

export interface NpsnCoordLookupItem {
  npsn: string;
  namaSekolah?: string;
  alamat?: string;
  kecamatan?: string;
  kabupatenKota?: string;
  kodeKabKota?: string;
}

function buildDusunDesaQueries(item: NpsnCoordLookupItem): string[] {
  const kab = (item.kabupatenKota ?? "")
    .replace(" (Wilayah Jombang)", "")
    .replace(" (Kab. & Kota)", "")
    .trim();
  const kec = (item.kecamatan ?? "").trim();
  const rawAlamat = (item.alamat ?? "").trim();

  // `alamat` dari Kemendikdasmen berbentuk "[alamatJalan], [desa]" -> ekstrak desa/dusun
  const alamatParts = rawAlamat
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const desaPart =
    alamatParts.length > 1 ? alamatParts[alamatParts.length - 1] : "";
  const dusunMatch = rawAlamat.match(
    /(?:dusun|dsn\.?)\s+([a-z0-9\s.-]{3,35})/i
  );
  const dusunPart = dusunMatch ? `Dusun ${dusunMatch[1].trim()}` : "";

  const candidates = [
    // 1. Dusun + Desa + Kecamatan + Kabupaten (paling spesifik)
    [dusunPart, desaPart, kec, kab, "Jawa Timur"].filter(Boolean).join(", "),
    // 2. Alamat lengkap + Kecamatan + Kabupaten
    [rawAlamat, kec, kab, "Jawa Timur"].filter(Boolean).join(", "),
    // 3. Desa/Kelurahan + Kecamatan + Kabupaten
    [desaPart, kec, kab, "Jawa Timur"].filter(Boolean).join(", "),
    // 4. Kecamatan + Kabupaten (fallback aman di dalam wilayah)
    [kec, kab, "Jawa Timur"].filter(Boolean).join(", "),
  ];

  const unique: string[] = [];
  for (const c of candidates) {
    const clean = c.replace(/\s+/g, " ").trim();
    if (clean.length >= 6 && !unique.includes(clean)) {
      unique.push(clean);
    }
  }
  return unique;
}

async function geocodeFallbackCoord(
  item: NpsnCoordLookupItem,
  signal?: AbortSignal
): Promise<{ lat: number; lng: number } | null> {
  const regionRef = item.kodeKabKota || item.kabupatenKota;
  const dusunDesaQueries = buildDusunDesaQueries(item);
  if (dusunDesaQueries.length === 0) return null;

  // 1. Coba ArcGIS World Geocoder berdasarkan alamat Dusun / Desa / Kecamatan (paling akurat di dalam wilayah)
  for (const q of dusunDesaQueries) {
    try {
      const arcUrl = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(
        q
      )}&countryCode=IDN&maxLocations=3&f=json`;
      const aRes = await fetch(arcUrl, { signal });
      if (!aRes.ok) continue;
      const aData = (await aRes.json()) as {
        candidates?: Array<{
          location?: { x?: number; y?: number };
          score?: number;
        }>;
      };
      for (const cand of aData.candidates ?? []) {
        if (!cand.location || (cand.score ?? 0) < 55) continue;
        const lat = parseCoordinate(cand.location.y, -90, 90);
        const lng = parseCoordinate(cand.location.x, -180, 180);
        if (isCoordinateInRegion(lat, lng, regionRef)) {
          return { lat: lat as number, lng: lng as number };
        }
      }
    } catch {
      // Lanjut query berikutnya
    }
  }

  // 2. Coba Nominatim berdasarkan Dusun / Desa / Kecamatan (tervalidasi dalam batas wilayah)
  for (const q of dusunDesaQueries) {
    try {
      const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=3&countrycodes=id&q=${encodeURIComponent(
        q
      )}`;
      const nRes = await fetch(nomUrl, {
        headers: {
          "User-Agent": "MapsTeknisiToSchool/1.0",
          "Accept-Language": "id",
        },
        signal,
      });
      if (!nRes.ok) continue;
      const nData = (await nRes.json()) as Array<{ lat?: string; lon?: string }>;
      for (const cand of nData ?? []) {
        const lat = parseCoordinate(cand.lat, -90, 90);
        const lng = parseCoordinate(cand.lon, -180, 180);
        if (isCoordinateInRegion(lat, lng, regionRef)) {
          return { lat: lat as number, lng: lng as number };
        }
      }
    } catch {
      // Lanjut ke Photon
    }
  }

  // 3. Coba Photon berdasarkan Dusun / Desa / Kecamatan (tervalidasi dalam batas wilayah)
  for (const q of dusunDesaQueries.slice(0, 2)) {
    try {
      const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
        q
      )}&limit=3&lat=-7.47&lon=112.43`;
      const pRes = await fetch(photonUrl, { signal });
      if (!pRes.ok) continue;
      const pData = (await pRes.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: { countrycode?: string };
        }>;
      };
      for (const feat of pData.features ?? []) {
        const coords = feat.geometry?.coordinates;
        if (
          !coords ||
          coords.length < 2 ||
          (feat.properties?.countrycode &&
            feat.properties.countrycode.toUpperCase() !== "ID")
        ) {
          continue;
        }
        const lat = parseCoordinate(coords[1], -90, 90);
        const lng = parseCoordinate(coords[0], -180, 180);
        if (isCoordinateInRegion(lat, lng, regionRef)) {
          return { lat: lat as number, lng: lng as number };
        }
      }
    } catch {
      // Lanjut ke Open-Meteo
    }
  }

  // 4. Fallback terakhir: Open-Meteo Geocoding (pusat kecamatan/kota di dalam wilayah)
  const kecName = (item.kecamatan ?? "")
    .replace(/^Kec\.?\s*/i, "")
    .trim();
  if (kecName.length >= 3) {
    try {
      const omUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        kecName
      )}&count=5&language=id`;
      const omRes = await fetch(omUrl, { signal });
      if (omRes.ok) {
        const omData = (await omRes.json()) as {
          results?: Array<{
            latitude?: number;
            longitude?: number;
            country_code?: string;
          }>;
        };
        for (const match of omData.results ?? []) {
          if (match.country_code !== "ID") continue;
          const lat = parseCoordinate(match.latitude, -90, 90);
          const lng = parseCoordinate(match.longitude, -180, 180);
          if (isCoordinateInRegion(lat, lng, regionRef)) {
            return { lat: lat as number, lng: lng as number };
          }
        }
      }
    } catch {
      // Abaikan
    }
  }

  return null;
}

export interface NpsnCoordResult {
  lat: number;
  lng: number;
  coordSource: "school" | "desa";
}

export async function fetchCoordsByNpsnBatch(
  input: Array<string | NpsnCoordLookupItem>,
  signal?: AbortSignal
): Promise<Record<string, NpsnCoordResult>> {
  const normalizedItems: NpsnCoordLookupItem[] = [];
  const seen = new Set<string>();

  for (const entry of input) {
    const item: NpsnCoordLookupItem =
      typeof entry === "string" ? { npsn: entry.trim() } : entry;
    const npsn = item.npsn.trim();
    if (!/^\d{8}$/.test(npsn) || seen.has(npsn)) continue;
    seen.add(npsn);
    normalizedItems.push({ ...item, npsn });
    if (normalizedItems.length >= 40) break;
  }

  const coords: Record<string, NpsnCoordResult> = {};

  for (let i = 0; i < normalizedItems.length; i += 10) {
    const chunk = normalizedItems.slice(i, i + 10);
    const settled = await Promise.allSettled(
      chunk.map(async (item) => {
        const regionRef = item.kodeKabKota || item.kabupatenKota;
        try {
          const res = await fetch(
            `${BASE_REFERENSI}/satpen/detail/${encodeURIComponent(item.npsn)}`,
            {
              headers: { "User-Agent": "Mozilla/5.0" },
              signal,
              next: { revalidate: 86400 },
            }
          );
          if (res.ok) {
            const html = await res.text();
            const latMatch = html.match(
              /<div class="detail-label">Lintang<\/div>\s*<div class="detail-value">([^<]+)<\/div>/i
            );
            const lngMatch = html.match(
              /<div class="detail-label">Bujur<\/div>\s*<div class="detail-value">([^<]+)<\/div>/i
            );
            const lat = parseCoordinate(latMatch?.[1], -90, 90);
            const lng = parseCoordinate(lngMatch?.[1], -180, 180);
            if (isCoordinateInRegion(lat, lng, regionRef)) {
              return {
                npsn: item.npsn,
                lat: lat as number,
                lng: lng as number,
                coordSource: "school" as const,
              };
            }
          }
        } catch {
          // Lanjut ke fallback alamat dusun/desa
        }

        const fallback = await geocodeFallbackCoord(item, signal);
        if (fallback) {
          return {
            npsn: item.npsn,
            lat: fallback.lat,
            lng: fallback.lng,
            coordSource: "desa" as const,
          };
        }
        return null;
      })
    );

    for (const item of settled) {
      if (item.status === "fulfilled" && item.value) {
        coords[item.value.npsn] = {
          lat: item.value.lat,
          lng: item.value.lng,
          coordSource: item.value.coordSource,
        };
      }
    }
  }

  return coords;
}
