import type { GeoPoint, RouteMetrics } from "@/types/maps";

const EARTH_RADIUS_KM = 6371;
const ROAD_CIRCUITY_FACTOR = 1.3;
const AVERAGE_URBAN_SPEED_KMH = 35;

export function isValidCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Menghitung jarak garis lurus (great-circle) dalam kilometer menggunakan rumus Haversine.
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return EARTH_RADIUS_KM * c;
}

/**
 * Estimasi jarak & waktu tempuh offline menggunakan faktor koreksi jalan 1.3x
 * dan kecepatan rata-rata perkotaan 35 km/jam.
 */
export function estimateOfflineRoute(
  home: GeoPoint,
  school: GeoPoint,
  schoolId: string
): RouteMetrics {
  const straightKm = haversineDistanceKm(home, school);
  const estimatedRoadKm = Math.round(straightKm * ROAD_CIRCUITY_FACTOR * 100) / 100;
  const rawMinutes = (estimatedRoadKm / AVERAGE_URBAN_SPEED_KMH) * 60;
  const durationMinutes = estimatedRoadKm === 0 ? 0 : Math.max(1, Math.round(rawMinutes));

  return {
    schoolId,
    distanceKm: estimatedRoadKm,
    durationMinutes,
    source: "haversine-fallback",
    geometry: [
      [home.lat, home.lng],
      [school.lat, school.lng],
    ],
  };
}

export function formatDistanceKm(distanceKm: number): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    return "0,00 km";
  }
  return `${distanceKm.toLocaleString("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} km`;
}

export function formatDurationMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return "0 mnt";
  }
  const rounded = Math.round(minutes);
  if (rounded < 60) {
    return `${rounded} mnt`;
  }
  const hours = Math.floor(rounded / 60);
  const remainingMinutes = rounded % 60;
  if (remainingMinutes === 0) {
    return `${hours} jam`;
  }
  return `${hours} jam ${remainingMinutes} mnt`;
}
