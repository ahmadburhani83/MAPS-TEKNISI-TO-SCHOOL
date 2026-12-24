import type { GeoPoint, RouteMetrics } from "@/types/maps";
import { estimateOfflineRoute } from "@/lib/geo";

interface OsrmRouteResponse {
  code: string;
  routes?: Array<{
    distance: number; // meters
    duration: number; // seconds
    geometry?: {
      type: string;
      coordinates: [number, number][]; // [lng, lat][]
    };
  }>;
}

const OSRM_TIMEOUT_MS = 5000;

/**
 * Mengambil rute berkendara aktual dari OSRM Public API.
 * Otomatis fallback ke estimasi Haversine (1.3x @ 35 km/jam) jika timeout/gagal.
 */
export async function fetchDrivingRoute(
  home: GeoPoint,
  school: GeoPoint,
  schoolId: string,
  externalSignal?: AbortSignal
): Promise<RouteMetrics> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      throw new DOMException("Aborted", "AbortError");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${home.lng},${home.lat};${school.lng},${school.lat}?overview=full&geometries=geojson`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return estimateOfflineRoute(home, school, schoolId);
    }

    const data = (await response.json()) as OsrmRouteResponse;
    const primaryRoute = data.routes?.[0];

    if (data.code !== "Ok" || !primaryRoute) {
      return estimateOfflineRoute(home, school, schoolId);
    }

    const distanceKm = Math.round((primaryRoute.distance / 1000) * 100) / 100;
    const durationMinutes =
      distanceKm === 0 ? 0 : Math.max(1, Math.round(primaryRoute.duration / 60));

    const geometry: [number, number][] | undefined =
      primaryRoute.geometry?.coordinates?.map(([lng, lat]) => [lat, lng]);

    return {
      schoolId,
      distanceKm,
      durationMinutes,
      source: "osrm",
      geometry,
    };
  } catch (error) {
    // Jika dibatalkan oleh pemanggil (bukan timeout internal), teruskan AbortError
    if (externalSignal?.aborted) {
      throw error;
    }
    return estimateOfflineRoute(home, school, schoolId);
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}
