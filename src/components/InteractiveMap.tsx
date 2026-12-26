"use client";

import { useCallback, useEffect, useRef } from "react";
import L from "leaflet";
import { Crosshair, Maximize2, X } from "lucide-react";
import type {
  GeoPoint,
  MapPickMode,
  RouteMetrics,
  SchoolDestination,
} from "@/types/maps";
import { formatDistanceKm, formatDurationMinutes } from "@/lib/geo";
import { buildSingleGoogleMapsUrl, buildWazeUrl } from "@/lib/gmaps";

interface InteractiveMapProps {
  technicianName: string;
  homeLocation: GeoPoint | null;
  schools: SchoolDestination[];
  routesBySchoolId: Record<string, RouteMetrics>;
  activeSchoolId: string | null;
  pickMode: MapPickMode;
  onPickLocation: (point: GeoPoint) => void;
  onCancelPickMode: () => void;
  onSelectSchool: (schoolId: string) => void;
}

const DEFAULT_CENTER: [number, number] = [-6.2088, 106.8456];
const DEFAULT_ZOOM = 12;

const ROUTE_PALETTE = [
  "#0f766e", // teal-700
  "#2563eb", // blue-600
  "#d97706", // amber-600
  "#dc2626", // rose/red-600
  "#059669", // emerald-600
  "#0284c7", // sky-600
];

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function createHomeIcon(): L.DivIcon {
  return L.divIcon({
    className: "custom-leaflet-div-icon",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
    html: `
      <div style="
        width: 36px;
        height: 36px;
        border-radius: 10px;
        background: #09090b;
        border: 2px solid #ffffff;
        box-shadow: 0 4px 12px rgba(9, 9, 11, 0.28);
        display: flex;
        align-items: center;
        justify-content: center;
        color: #ffffff;
      ">
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/>
          <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
        </svg>
      </div>
    `,
  });
}

function createSchoolIcon(order: number, isActive: boolean, color: string): L.DivIcon {
  const bg = isActive ? "#09090b" : color;
  const ring = isActive ? "0 0 0 4px rgba(16, 185, 129, 0.35)," : "";
  return L.divIcon({
    className: "custom-leaflet-div-icon",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
    html: `
      <div style="
        width: 30px;
        height: 30px;
        border-radius: 9999px;
        background: ${bg};
        border: 2px solid #ffffff;
        box-shadow: ${ring} 0 3px 10px rgba(9, 9, 11, 0.25);
        display: flex;
        align-items: center;
        justify-content: center;
        color: #ffffff;
        font-size: 12px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      ">
        ${order}
      </div>
    `,
  });
}

export default function InteractiveMap({
  technicianName,
  homeLocation,
  schools,
  routesBySchoolId,
  activeSchoolId,
  pickMode,
  onPickLocation,
  onCancelPickMode,
  onSelectSchool,
}: InteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const pickModeRef = useRef<MapPickMode>(pickMode);
  const onPickRef = useRef(onPickLocation);

  useEffect(() => {
    pickModeRef.current = pickMode;
    onPickRef.current = onPickLocation;
  }, [pickMode, onPickLocation]);

  const fitAllBounds = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const points: [number, number][] = [];
    if (homeLocation) {
      points.push([homeLocation.lat, homeLocation.lng]);
    }
    for (const s of schools) {
      points.push([s.location.lat, s.location.lng]);
    }

    if (points.length === 0) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      return;
    }

    if (points.length === 1) {
      map.setView(points[0], 14, { animate: true });
      return;
    }

    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15, animate: true });
  }, [homeLocation, schools]);

  // Inisialisasi peta Leaflet sekali saat mount
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: true,
    });

    const osmLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    });

    const esriFallbackLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri &mdash; OpenStreetMap contributors",
        maxZoom: 19,
      }
    );

    let fallbackActivated = false;
    osmLayer.on("tileerror", () => {
      if (fallbackActivated) return;
      fallbackActivated = true;
      if (map.hasLayer(osmLayer)) map.removeLayer(osmLayer);
      esriFallbackLayer.addTo(map);
    });

    osmLayer.addTo(map);

    const routesLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (pickModeRef.current === "idle") return;
      onPickRef.current({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    });

    mapRef.current = map;
    routesLayerRef.current = routesLayer;
    markersLayerRef.current = markersLayer;

    return () => {
      map.remove();
      mapRef.current = null;
      routesLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Sinkronisasi marker dan polyline setiap ada perubahan data
  useEffect(() => {
    const map = mapRef.current;
    const routesLayer = routesLayerRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !routesLayer || !markersLayer) return;

    routesLayer.clearLayers();
    markersLayer.clearLayers();

    // Render polylines terlebih dahulu agar berada di bawah marker
    if (homeLocation) {
      schools.forEach((school, idx) => {
        const metrics = routesBySchoolId[school.id];
        const color = ROUTE_PALETTE[idx % ROUTE_PALETTE.length];
        const isActive = activeSchoolId === school.id;
        const latLngs: [number, number][] =
          metrics?.geometry && metrics.geometry.length >= 2
            ? metrics.geometry
            : [
                [homeLocation.lat, homeLocation.lng],
                [school.location.lat, school.location.lng],
              ];

        const polyline = L.polyline(latLngs, {
          color: isActive ? "#09090b" : color,
          weight: isActive ? 5 : 3.5,
          opacity: isActive ? 0.95 : 0.72,
          dashArray:
            metrics?.source === "haversine-fallback" ? "6 6" : undefined,
        });

        polyline.on("click", () => onSelectSchool(school.id));
        polyline.addTo(routesLayer);
      });
    }

    // Render marker Rumah Teknisi
    if (homeLocation) {
      const safeTechName = escapeHtml(
        technicianName.trim() || "Rumah Teknisi"
      );
      const safeAddress = escapeHtml(
        homeLocation.address ||
          `${homeLocation.lat.toFixed(5)}, ${homeLocation.lng.toFixed(5)}`
      );

      const homeMarker = L.marker([homeLocation.lat, homeLocation.lng], {
        icon: createHomeIcon(),
        zIndexOffset: 500,
      });

      homeMarker.bindPopup(`
        <div style="min-width: 200px; font-family: var(--font-geist-sans), system-ui, sans-serif; color: #f4f4f5;">
          <div style="font-size: 11px; font-weight: 600; color: #34d399; text-transform: uppercase; letter-spacing: 0.04em;">
            Titik Awal • Rumah Teknisi
          </div>
          <div style="margin-top: 2px; font-size: 14px; font-weight: 600; color: #f4f4f5;">
            ${safeTechName}
          </div>
          <div style="margin-top: 4px; font-size: 12px; color: #a1a1aa; line-height: 1.4;">
            ${safeAddress}
          </div>
        </div>
      `);

      homeMarker.addTo(markersLayer);
    }

    // Render marker Sekolah Tujuan
    schools.forEach((school, idx) => {
      const color = ROUTE_PALETTE[idx % ROUTE_PALETTE.length];
      const isActive = activeSchoolId === school.id;
      const metrics = routesBySchoolId[school.id];

      const schoolMarker = L.marker(
        [school.location.lat, school.location.lng],
        {
          icon: createSchoolIcon(school.order, isActive, color),
          zIndexOffset: isActive ? 400 : 200,
        }
      );

      const safeName = escapeHtml(school.name);
      const safeAddress = escapeHtml(
        school.location.address ||
          `${school.location.lat.toFixed(5)}, ${school.location.lng.toFixed(5)}`
      );

      const metricsHtml = metrics
        ? `
          <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #27272a; display: flex; justify-content: space-between; gap: 12px; font-size: 12px;">
            <div>
              <span style="color: #a1a1aa;">Jarak:</span>
              <strong style="color: #f4f4f5; font-variant-numeric: tabular-nums;">${escapeHtml(
                formatDistanceKm(metrics.distanceKm)
              )}</strong>
            </div>
            <div>
              <span style="color: #a1a1aa;">Estimasi:</span>
              <strong style="color: #f4f4f5; font-variant-numeric: tabular-nums;">${escapeHtml(
                formatDurationMinutes(metrics.durationMinutes)
              )}</strong>
            </div>
          </div>
          <div style="margin-top: 4px; font-size: 11px; color: ${
            metrics.source === "osrm" ? "#34d399" : "#fbbf24"
          }; font-weight: 500;">
            ${
              metrics.source === "osrm"
                ? "Rute Jalan Aktual (OSRM)"
                : "Estimasi Offline (Haversine 1.3x)"
            }
          </div>
        `
        : "";

      const gmapsHtml = homeLocation
        ? `
          <div style="display: flex; gap: 6px; margin-top: 10px;">
            <a
              href="${escapeHtml(
                buildSingleGoogleMapsUrl(homeLocation, school.location)
              )}"
              target="_blank"
              rel="noopener noreferrer"
              style="
                flex: 1;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                padding: 6px 8px;
                border-radius: 6px;
                background: #f4f4f5;
                color: #09090b;
                font-size: 11px;
                font-weight: 600;
                text-decoration: none;
              "
            >
              Google Maps ↗
            </a>
            <a
              href="${escapeHtml(buildWazeUrl(school.location))}"
              target="_blank"
              rel="noopener noreferrer"
              style="
                flex: 1;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                padding: 6px 8px;
                border-radius: 6px;
                background: #0284c7;
                color: #ffffff;
                font-size: 11px;
                font-weight: 600;
                text-decoration: none;
              "
            >
              Waze ↗
            </a>
          </div>
        `
        : "";

      schoolMarker.bindPopup(`
        <div style="min-width: 220px; font-family: var(--font-geist-sans), system-ui, sans-serif; color: #f4f4f5;">
          <div style="font-size: 11px; font-weight: 600; color: ${color}; text-transform: uppercase; letter-spacing: 0.04em;">
            Sekolah #${school.order}
          </div>
          <div style="margin-top: 2px; font-size: 14px; font-weight: 600; color: #f4f4f5;">
            ${safeName}
          </div>
          <div style="margin-top: 4px; font-size: 12px; color: #a1a1aa; line-height: 1.4;">
            ${safeAddress}
          </div>
          ${metricsHtml}
          ${gmapsHtml}
        </div>
      `);

      schoolMarker.on("click", () => onSelectSchool(school.id));
      schoolMarker.addTo(markersLayer);
    });
  }, [
    technicianName,
    homeLocation,
    schools,
    routesBySchoolId,
    activeSchoolId,
    onSelectSchool,
  ]);

  // Auto-fit bounds saat titik rumah atau jumlah/posisi sekolah berubah
  useEffect(() => {
    fitAllBounds();
  }, [fitAllBounds]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-zinc-900">
      <div
        ref={containerRef}
        className={`h-full w-full ${
          pickMode !== "idle" ? "cursor-crosshair" : ""
        }`}
      />

      {/* Tombol Fit Semua Titik */}
      <button
        type="button"
        onClick={fitAllBounds}
        title="Sesuaikan tampilan peta ke semua titik"
        className="absolute top-3 right-3 z-[400] inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900/95 px-3 py-1.5 text-xs font-medium text-zinc-100 shadow-sm backdrop-blur-sm transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
      >
        <Maximize2 className="h-3.5 w-3.5 text-zinc-400" />
        Fit Semua Titik
      </button>

      {/* Banner Indikator Mode Pilih di Peta */}
      {pickMode !== "idle" ? (
        <div className="absolute top-3 left-1/2 z-[400] flex -translate-x-1/2 items-center gap-2.5 rounded-lg border border-zinc-700 bg-zinc-900/95 px-3.5 py-2 text-xs font-medium text-zinc-100 shadow-lg backdrop-blur-sm">
          <Crosshair className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            {pickMode === "home"
              ? "Klik pada peta untuk menentukan lokasi Rumah Teknisi"
              : "Klik pada peta untuk menentukan lokasi Sekolah Tujuan"}
          </span>
          <button
            type="button"
            onClick={onCancelPickMode}
            className="ml-1 inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200 hover:bg-zinc-700"
          >
            <X className="h-3 w-3" />
            Batal
          </button>
        </div>
      ) : null}
    </div>
  );
}
