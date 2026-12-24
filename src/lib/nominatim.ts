export interface NominatimSearchResult {
  placeId: number;
  displayName: string;
  lat: number;
  lng: number;
  type?: string;
}

interface RawNominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
}

interface RawNominatimReverse {
  display_name?: string;
  error?: string;
}

const searchCache = new Map<string, NominatimSearchResult[]>();
const reverseCache = new Map<string, string | null>();

export async function searchAddress(
  query: string,
  signal?: AbortSignal
): Promise<NominatimSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) {
    return [];
  }

  const cacheKey = trimmed.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=id&q=${encodeURIComponent(
    trimmed
  )}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "Accept-Language": "id,en",
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Nominatim search failed with status ${response.status}`);
  }

  const rawData = (await response.json()) as RawNominatimItem[];
  const results: NominatimSearchResult[] = [];

  for (const item of rawData) {
    const lat = Number.parseFloat(item.lat);
    const lng = Number.parseFloat(item.lon);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      results.push({
        placeId: item.place_id,
        displayName: item.display_name,
        lat,
        lng,
        type: item.type,
      });
    }
  }

  searchCache.set(cacheKey, results);
  return results;
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<string | null> {
  const cacheKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  if (reverseCache.has(cacheKey)) {
    return reverseCache.get(cacheKey) ?? null;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Accept-Language": "id,en",
      },
      signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as RawNominatimReverse;
    if (data.error || !data.display_name) {
      reverseCache.set(cacheKey, null);
      return null;
    }

    reverseCache.set(cacheKey, data.display_name);
    return data.display_name;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    return null;
  }
}
