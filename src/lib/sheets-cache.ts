import type { KemendikbudSchool } from "@/lib/kemendikbud";

export interface CachedTechnician {
  id: string;
  technicianName: string;
  address: string;
  lat: number | null;
  lng: number | null;
  updatedAt: string;
}

interface TechniciansCachePayload {
  updatedAt: string;
  technicians: CachedTechnician[];
}

interface SchoolsRegionCacheEntry {
  updatedAt: string;
  schools: KemendikbudSchool[];
}

interface SchoolsCachePayload {
  byRegion: Record<string, SchoolsRegionCacheEntry>;
}

export const TECHNICIANS_CACHE_KEY = "maps_teknisi_cache_technicians_v1";
export const SCHOOLS_CACHE_KEY = "maps_teknisi_cache_schools_v1";

export function readTechniciansCache(): TechniciansCachePayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TECHNICIANS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TechniciansCachePayload>;
    if (!Array.isArray(parsed.technicians)) return null;
    return {
      updatedAt: String(parsed.updatedAt ?? ""),
      technicians: parsed.technicians,
    };
  } catch {
    return null;
  }
}

export function writeTechniciansCache(technicians: CachedTechnician[]): void {
  if (typeof window === "undefined") return;
  try {
    const payload: TechniciansCachePayload = {
      updatedAt: new Date().toISOString(),
      technicians,
    };
    window.localStorage.setItem(TECHNICIANS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Abaikan jika storage penuh atau diblokir
  }
}

export function upsertTechnicianInCache(
  tech: CachedTechnician
): CachedTechnician[] {
  const existing = readTechniciansCache()?.technicians ?? [];
  const next = [...existing];
  const idx = next.findIndex(
    (t) =>
      t.id === tech.id ||
      t.technicianName.trim().toLowerCase() ===
        tech.technicianName.trim().toLowerCase()
  );
  if (idx >= 0) {
    next[idx] = tech;
  } else {
    next.unshift(tech);
  }
  writeTechniciansCache(next);
  return next;
}

export function removeTechnicianFromCache(id: string): CachedTechnician[] {
  const existing = readTechniciansCache()?.technicians ?? [];
  const next = existing.filter((t) => t.id !== id);
  writeTechniciansCache(next);
  return next;
}

export function readSchoolsCache(
  regionKey: string
): SchoolsRegionCacheEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SCHOOLS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SchoolsCachePayload>;
    const entry = parsed.byRegion?.[regionKey];
    if (!entry || !Array.isArray(entry.schools)) return null;
    return {
      updatedAt: String(entry.updatedAt ?? ""),
      schools: entry.schools,
    };
  } catch {
    return null;
  }
}

export function writeSchoolsCache(
  regionKey: string,
  schools: KemendikbudSchool[]
): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(SCHOOLS_CACHE_KEY);
    const parsed: SchoolsCachePayload = raw
      ? (JSON.parse(raw) as SchoolsCachePayload)
      : { byRegion: {} };
    if (!parsed.byRegion || typeof parsed.byRegion !== "object") {
      parsed.byRegion = {};
    }
    parsed.byRegion[regionKey] = {
      updatedAt: new Date().toISOString(),
      schools,
    };
    window.localStorage.setItem(SCHOOLS_CACHE_KEY, JSON.stringify(parsed));
    return true;
  } catch {
    // Jika kuota localStorage penuh, coba simpan hanya region aktif ini
    try {
      const fallback: SchoolsCachePayload = {
        byRegion: {
          [regionKey]: {
            updatedAt: new Date().toISOString(),
            schools,
          },
        },
      };
      window.localStorage.setItem(SCHOOLS_CACHE_KEY, JSON.stringify(fallback));
      return true;
    } catch {
      return false;
    }
  }
}

export function clearAllSheetsCache(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TECHNICIANS_CACHE_KEY);
    window.localStorage.removeItem(SCHOOLS_CACHE_KEY);
  } catch {
    // Abaikan error storage
  }
}
