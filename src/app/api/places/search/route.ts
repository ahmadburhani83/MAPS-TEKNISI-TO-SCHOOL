import { NextResponse } from "next/server";
import { isValidCoordinate } from "@/lib/geo";
import { isKemendikbudNonKemenag } from "@/lib/kemendikbud";

export interface PlaceSearchItem {
  id: string;
  title: string;
  subtitle: string;
  displayName: string;
  lat: number;
  lng: number;
  source: "kemendikbud" | "photon" | "arcgis" | "nominatim" | "region-fallback";
}

interface RawSekolahApiItem {
  npsn?: string;
  sekolah?: string;
  bentuk?: string;
  alamat_jalan?: string;
  kecamatan?: string;
  kabupaten_kota?: string;
  lintang?: string | number | null;
  bujur?: string | number | null;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    countrycode?: string;
  };
}

interface NominatimRawItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

function parseCoord(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const n = typeof val === "number" ? val : Number.parseFloat(String(val).trim());
  if (!Number.isFinite(n) || n === 0) return null;
  return n;
}

async function searchKemendikbudSchools(
  query: string,
  signal: AbortSignal
): Promise<PlaceSearchItem[]> {
  try {
    const url = `https://api-sekolah-indonesia.vercel.app/sekolah/s?sekolah=${encodeURIComponent(
      query
    )}&page=1&perPage=6`;
    const res = await fetch(url, {
      signal,
      next: { revalidate: 300 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { dataSekolah?: RawSekolahApiItem[] };
    const list = Array.isArray(data.dataSekolah) ? data.dataSekolah : [];

    const items: PlaceSearchItem[] = [];
    for (const row of list) {
      const nama = (row.sekolah ?? "").trim();
      const bentuk = (row.bentuk ?? "").trim();
      if (!nama || !isKemendikbudNonKemenag(bentuk, nama)) continue;

      const lat = parseCoord(row.lintang);
      const lng = parseCoord(row.bujur);
      if (lat === null || lng === null || !isValidCoordinate(lat, lng)) continue;

      const subtitle = [
        (row.alamat_jalan ?? "").trim(),
        (row.kecamatan ?? "").trim(),
        (row.kabupaten_kota ?? "").trim(),
      ]
        .filter(Boolean)
        .join(", ");

      items.push({
        id: `kemendikbud-${row.npsn ?? nama}-${lat}`,
        title: nama,
        subtitle: subtitle || bentuk,
        displayName: subtitle ? `${nama}, ${subtitle}` : nama,
        lat,
        lng,
        source: "kemendikbud",
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchPhoton(
  query: string,
  signal: AbortSignal,
  sourceOverride?: PlaceSearchItem["source"]
): Promise<PlaceSearchItem[]> {
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      query
    )}&limit=5&lat=-7.47&lon=112.43`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as { features?: PhotonFeature[] };
    const features = Array.isArray(data.features) ? data.features : [];

    const items: PlaceSearchItem[] = [];
    for (const f of features) {
      const coords = f.geometry?.coordinates;
      const p = f.properties;
      if (!coords || coords.length < 2 || !p) continue;
      if (p.countrycode && p.countrycode.toUpperCase() !== "ID") continue;

      const lng = coords[0];
      const lat = coords[1];
      if (!isValidCoordinate(lat, lng)) continue;

      const title =
        (p.name ?? "").trim() ||
        [p.street, p.housenumber].filter(Boolean).join(" ").trim() ||
        (p.district ?? p.city ?? p.county ?? "Lokasi Peta");
      const subtitle = [p.street, p.district, p.city, p.county, p.state]
        .filter((v, idx, arr) => Boolean(v) && v !== title && arr.indexOf(v) === idx)
        .join(", ");

      items.push({
        id: `photon-${p.osm_id ?? items.length}-${lat.toFixed(4)}`,
        title,
        subtitle: subtitle || "Indonesia",
        displayName: subtitle ? `${title}, ${subtitle}` : title,
        lat,
        lng,
        source: sourceOverride ?? "photon",
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchNominatimServer(
  query: string,
  signal: AbortSignal,
  sourceOverride?: PlaceSearchItem["source"]
): Promise<PlaceSearchItem[]> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=id&q=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, {
      signal,
      headers: {
        "User-Agent": "MapsTeknisiToSchool/1.0",
        "Accept-Language": "id",
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as NominatimRawItem[];
    if (!Array.isArray(data)) return [];

    const items: PlaceSearchItem[] = [];
    for (const row of data) {
      const lat = Number.parseFloat(row.lat);
      const lng = Number.parseFloat(row.lon);
      if (!isValidCoordinate(lat, lng)) continue;

      const parts = row.display_name.split(",").map((s) => s.trim());
      const title = parts[0] || row.display_name;
      const subtitle = parts.slice(1).join(", ");

      items.push({
        id: `nom-${row.place_id}`,
        title,
        subtitle,
        displayName: row.display_name,
        lat,
        lng,
        source: sourceOverride ?? "nominatim",
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchArcGis(
  query: string,
  signal: AbortSignal
): Promise<PlaceSearchItem[]> {
  try {
    const url = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(
      query
    )}&countryCode=IDN&maxLocations=4&f=json`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      candidates?: Array<{
        address?: string;
        location?: { x?: number; y?: number };
        score?: number;
      }>;
    };
    const candidates = Array.isArray(data.candidates) ? data.candidates : [];
    const items: PlaceSearchItem[] = [];
    for (const c of candidates) {
      const lat = c.location?.y;
      const lng = c.location?.x;
      if (
        typeof lat !== "number" ||
        typeof lng !== "number" ||
        !isValidCoordinate(lat, lng) ||
        (c.score ?? 0) < 55
      ) {
        continue;
      }
      const addr = (c.address ?? "").trim();
      const parts = addr.split(",").map((p) => p.trim());
      const title = parts[0] || addr;
      const subtitle = parts.slice(1).join(", ");
      items.push({
        id: `arcgis-${items.length}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
        title,
        subtitle: subtitle || "Indonesia",
        displayName: addr,
        lat,
        lng,
        source: "arcgis",
      });
    }
    return items;
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const mode = searchParams.get("mode") === "school" ? "school" : "address";

  if (q.length < 3) {
    return NextResponse.json({ ok: true, results: [] });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const [kemendikbudRes, photonRes, arcgisRes, nominatimRes] =
      await Promise.all([
        mode === "school"
          ? searchKemendikbudSchools(q, controller.signal)
          : Promise.resolve([]),
        searchPhoton(q, controller.signal),
        searchArcGis(q, controller.signal),
        searchNominatimServer(q, controller.signal),
      ]);

    const merged: PlaceSearchItem[] = [
      ...kemendikbudRes,
      ...photonRes,
      ...arcgisRes,
      ...nominatimRes,
    ];

    // Jika tidak ada hasil sama sekali untuk kueri multi-kata (mis. "KB AL ABROR TROWULAN"),
    // cari kata wilayah terakhir agar peta bisa langsung diarahkan ke kecamatan/desa terkait.
    if (merged.length === 0) {
      const words = q.split(/\s+/).filter((w) => w.length >= 3);
      if (words.length > 1) {
        const areaQuery = words.slice(-1)[0];
        const [areaPhoton, areaNom] = await Promise.all([
          searchPhoton(areaQuery, controller.signal, "region-fallback"),
          searchNominatimServer(areaQuery, controller.signal, "region-fallback"),
        ]);
        merged.push(...areaPhoton, ...areaNom);
      }
    }

    // Deduplikasi berdasarkan koordinat yang berdekatan (~10m) dan title serupa
    const seen = new Set<string>();
    const deduped: PlaceSearchItem[] = [];
    for (const item of merged) {
      const key = `${item.title.toLowerCase()}|${item.lat.toFixed(3)}|${item.lng.toFixed(3)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
      if (deduped.length >= 10) break;
    }

    return NextResponse.json({ ok: true, results: deduped });
  } finally {
    clearTimeout(timer);
  }
}
