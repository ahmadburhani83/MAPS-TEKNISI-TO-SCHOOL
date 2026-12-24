export interface GeoPoint {
  lat: number; // -90 to 90
  lng: number; // -180 to 180
  address?: string;
}

export interface TechnicianHome {
  technicianName: string;
  location: GeoPoint | null;
  updatedAt: string; // ISO-8601
}

export interface SchoolDestination {
  id: string; // UUID v4
  order: number; // 1-based index
  name: string;
  location: GeoPoint;
  createdAt: string; // ISO-8601
}

export interface RouteMetrics {
  schoolId: string;
  distanceKm: number; // rounded to 2 decimals
  durationMinutes: number; // rounded integer
  source: "osrm" | "haversine-fallback";
  geometry?: [number, number][]; // [lat, lng][] for Leaflet Polyline
}

export interface AppPersistedState {
  version: 1;
  home: TechnicianHome;
  schools: SchoolDestination[];
}

export type MapPickMode = "idle" | "home" | "school";

export interface GoogleMapsBatch {
  batchIndex: number;
  label: string;
  url: string;
  startOrder: number;
  endOrder: number;
  count: number;
}
