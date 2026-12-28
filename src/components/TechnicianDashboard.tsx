"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  CloudUpload,
  Crosshair,
  Database,
  ExternalLink,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Route,
  RotateCcw,
  School,
  Trash2,
  Users,
} from "lucide-react";
import type { GeoPoint, MapPickMode, RouteMetrics } from "@/types/maps";
import { usePersistedRouteState } from "@/hooks/usePersistedRouteState";
import { formatDistanceKm, formatDurationMinutes } from "@/lib/geo";
import { reverseGeocode } from "@/lib/nominatim";
import { fetchDrivingRoute } from "@/lib/osrm";
import {
  buildMultiStopGoogleMapsBatches,
  buildSingleGoogleMapsUrl,
} from "@/lib/gmaps";
import {
  APPS_SCRIPT_STORAGE_KEY,
  DEFAULT_APPS_SCRIPT_URL,
  isValidAppsScriptUrl,
} from "@/lib/apps-script-template";
import {
  readSchoolsCache,
  readTechniciansCache,
  upsertTechnicianInCache,
  writeSchoolsCache,
  writeTechniciansCache,
} from "@/lib/sheets-cache";
import {
  EAST_JAVA_REGIONS,
  isCoordinateInRegion,
  type KemendikbudSchool,
} from "@/lib/kemendikbud";
import { filterSchoolsByDigipem } from "@/lib/digipem-filter";
import { AddressSearchInput } from "@/components/AddressSearchInput";
import {
  GoogleSheetsPanel,
  type GoogleSheetsTab,
  type SavedTechnician,
} from "@/components/GoogleSheetsPanel";

const InteractiveMap = dynamic(() => import("@/components/InteractiveMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[420px] w-full items-center justify-center bg-zinc-900 text-sm text-zinc-400">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      Memuat peta interaktif...
    </div>
  ),
});

const appsScriptListeners = new Set<() => void>();

function subscribeAppsScriptUrl(listener: () => void) {
  appsScriptListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === APPS_SCRIPT_STORAGE_KEY) {
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    appsScriptListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function readAppsScriptUrlSnapshot(): string {
  if (typeof window === "undefined") {
    return DEFAULT_APPS_SCRIPT_URL;
  }
  try {
    return (
      window.localStorage.getItem(APPS_SCRIPT_STORAGE_KEY) ||
      DEFAULT_APPS_SCRIPT_URL
    );
  } catch {
    return DEFAULT_APPS_SCRIPT_URL;
  }
}

export function TechnicianDashboard() {
  const {
    state,
    updateTechnicianName,
    updateHomeLocation,
    addSchool,
    deleteSchool,
    moveSchool,
    clearAll,
  } = usePersistedRouteState();

  const [pickMode, setPickMode] = useState<MapPickMode>("idle");
  const [activeSchoolId, setActiveSchoolId] = useState<string | null>(null);
  const [routesBySchoolId, setRoutesBySchoolId] = useState<
    Record<string, RouteMetrics>
  >({});
  const [isCalculatingRoutes, setIsCalculatingRoutes] = useState(false);

  // State form tambah sekolah (tanpa input nama terpisah)
  const [selectedSchoolTitle, setSelectedSchoolTitle] = useState("");
  const [pendingSchoolPoint, setPendingSchoolPoint] = useState<GeoPoint | null>(
    null
  );
  const [schoolFormError, setSchoolFormError] = useState<string | null>(null);

  // State pilih kabupaten & cache sekolah di Section 2
  const [selectedSchoolRegion, setSelectedSchoolRegion] = useState<string>("");
  const [regionSchools, setRegionSchools] = useState<KemendikbudSchool[]>([]);
  const [regionSchoolQuery, setRegionSchoolQuery] = useState<string>("");
  const [isLoadingRegionSchools, setIsLoadingRegionSchools] = useState(false);
  const [regionSchoolsSource, setRegionSchoolsSource] = useState<
    "cache" | "sheets" | null
  >(null);
  const [regionSchoolsError, setRegionSchoolsError] = useState<string | null>(
    null
  );
  const [regionSchoolsNotice, setRegionSchoolsNotice] = useState<string | null>(
    null
  );
  const [onlyDigipemCsv, setOnlyDigipemCsv] = useState(false);
  const [addingSchoolNpsn, setAddingSchoolNpsn] = useState<string | null>(null);

  // State pilih kabupaten teknisi di Section 1
  const [selectedTechRegion, setSelectedTechRegion] = useState<string>("ALL");

  // State geolocation GPS
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // State Google Sheets & Database Sekolah
  const appsScriptUrl = useSyncExternalStore(
    subscribeAppsScriptUrl,
    readAppsScriptUrlSnapshot,
    () => ""
  );
  const [isSheetsPanelOpen, setIsSheetsPanelOpen] = useState(false);
  const [sheetsPanelTab, setSheetsPanelTab] =
    useState<GoogleSheetsTab>("technicians");
  const [isSavingTechToSheets, setIsSavingTechToSheets] = useState(false);
  const [techSheetsMessage, setTechSheetsMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [savedTechList, setSavedTechList] = useState<SavedTechnician[]>([]);
  const [isTechDropdownOpen, setIsTechDropdownOpen] = useState(false);
  const [isLoadingTechDropdown, setIsLoadingTechDropdown] = useState(false);
  const [techDropdownError, setTechDropdownError] = useState<string | null>(null);
  const techInputContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        techInputContainerRef.current &&
        !techInputContainerRef.current.contains(event.target as Node)
      ) {
        setIsTechDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const fetchTechniciansForDropdown = useCallback(
    async (force = false) => {
      if (!force) {
        if (savedTechList.length > 0) return;
        const cached = readTechniciansCache();
        if (cached && cached.technicians.length > 0) {
          setSavedTechList(cached.technicians);
          return;
        }
      }

      if (!isValidAppsScriptUrl(appsScriptUrl)) return;

      setIsLoadingTechDropdown(true);
      setTechDropdownError(null);
      try {
        const res = await fetch("/api/sheets?action=listTechnicians", {
          headers: { "x-apps-script-url": appsScriptUrl.trim() },
        });
        const data = (await res.json()) as {
          ok?: boolean;
          technicians?: SavedTechnician[];
          error?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "Gagal memuat daftar teknisi.");
        }
        const list = Array.isArray(data.technicians) ? data.technicians : [];
        setSavedTechList(list);
        writeTechniciansCache(list);
      } catch (err) {
        setTechDropdownError(
          err instanceof Error ? err.message : "Gagal memuat daftar teknisi."
        );
      } finally {
        setIsLoadingTechDropdown(false);
      }
    },
    [appsScriptUrl, savedTechList.length]
  );

  const handleAppsScriptUrlChange = useCallback((nextUrl: string) => {
    if (typeof window !== "undefined") {
      try {
        if (nextUrl) {
          window.localStorage.setItem(APPS_SCRIPT_STORAGE_KEY, nextUrl);
        } else {
          window.localStorage.removeItem(APPS_SCRIPT_STORAGE_KEY);
        }
      } catch {
        // Abaikan jika storage diblokir
      }
    }
    appsScriptListeners.forEach((listener) => listener());
  }, []);

  const openSheetsPanel = useCallback((tab: GoogleSheetsTab) => {
    setSheetsPanelTab(tab);
    setIsSheetsPanelOpen(true);
  }, []);

  const handleSaveTechnicianToSheets = useCallback(async () => {
    const trimmedName = state.home.technicianName.trim();
    if (trimmedName.length < 2) {
      setTechSheetsMessage({
        type: "error",
        text: "Isi nama teknisi (minimal 2 karakter) sebelum menyimpan.",
      });
      return;
    }

    if (!isValidAppsScriptUrl(appsScriptUrl)) {
      setTechSheetsMessage({
        type: "error",
        text: "URL Google Apps Script belum diatur. Silakan atur di panel Pengaturan.",
      });
      openSheetsPanel("settings");
      return;
    }

    setIsSavingTechToSheets(true);
    setTechSheetsMessage(null);

    try {
      const response = await fetch("/api/sheets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-apps-script-url": appsScriptUrl.trim(),
        },
        body: JSON.stringify({
          action: "saveTechnician",
          technicianName: trimmedName,
          address: state.home.location?.address ?? "",
          lat: state.home.location?.lat ?? null,
          lng: state.home.location?.lng ?? null,
        }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        technician?: SavedTechnician;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Gagal menyimpan teknisi ke Google Sheets.");
      }

      if (data.technician) {
        const updatedList = upsertTechnicianInCache(data.technician);
        setSavedTechList(updatedList);
      }

      setTechSheetsMessage({
        type: "success",
        text: `Data "${trimmedName}" tersimpan ke Google Sheets & cache lokal.`,
      });
    } catch (err) {
      setTechSheetsMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan teknisi ke Google Sheets.",
      });
    } finally {
      setIsSavingTechToSheets(false);
    }
  }, [appsScriptUrl, openSheetsPanel, state.home.location, state.home.technicianName]);

  const handleUseTechnicianFromSheets = useCallback(
    (tech: SavedTechnician) => {
      updateTechnicianName(tech.technicianName);
      if (tech.lat !== null && tech.lng !== null) {
        updateHomeLocation({
          lat: tech.lat,
          lng: tech.lng,
          address: tech.address || undefined,
        });
        setTechSheetsMessage({
          type: "success",
          text: `Teknisi "${tech.technicianName}" dimuat dari Google Sheets.`,
        });
      } else {
        updateHomeLocation(null);
        setTechSheetsMessage({
          type: "error",
          text: `Teknisi "${tech.technicianName}" dimuat, namun belum memiliki koordinat rumah.`,
        });
      }
    },
    [updateHomeLocation, updateTechnicianName]
  );

  const homeLocation = state.home.location;
  const schools = state.schools;

  // Hitung rute otomatis (debounced 400ms) setiap lokasi rumah atau daftar sekolah berubah
  useEffect(() => {
    if (!homeLocation || schools.length === 0) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsCalculatingRoutes(true);
      try {
        const entries = await Promise.all(
          schools.map(async (school) => {
            const metrics = await fetchDrivingRoute(
              homeLocation,
              school.location,
              school.id,
              controller.signal
            );
            return [school.id, metrics] as const;
          })
        );

        if (!controller.signal.aborted) {
          setRoutesBySchoolId(Object.fromEntries(entries));
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsCalculatingRoutes(false);
        }
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [homeLocation, schools]);

  const handleUseCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError("Browser Anda tidak mendukung Geolocation GPS.");
      return;
    }

    setIsLocatingGps(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));

        let address: string | undefined;
        try {
          const resolved = await reverseGeocode(lat, lng);
          if (resolved) {
            address = resolved;
          }
        } catch {
          // Abaikan jika reverse geocode gagal, koordinat tetap valid
        }

        updateHomeLocation({ lat, lng, address });
        setIsLocatingGps(false);
      },
      (err) => {
        setIsLocatingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("Izin akses lokasi ditolak oleh browser.");
        } else {
          setGpsError("Gagal mendapatkan koordinat GPS saat ini.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [updateHomeLocation]);

  const handleMapPick = useCallback(
    async (point: GeoPoint) => {
      const currentMode = pickMode;
      setPickMode("idle");

      let resolvedAddress: string | undefined;
      try {
        const addr = await reverseGeocode(point.lat, point.lng);
        if (addr) {
          resolvedAddress = addr;
        }
      } catch {
        // Tetap gunakan koordinat jika reverse geocoding gagal
      }

      const finalPoint: GeoPoint = {
        lat: point.lat,
        lng: point.lng,
        address: resolvedAddress,
      };

      if (currentMode === "home") {
        updateHomeLocation(finalPoint);
      } else if (currentMode === "school") {
        setPendingSchoolPoint(finalPoint);
        setSchoolFormError(null);
      }
    },
    [pickMode, updateHomeLocation]
  );

  const isSchoolAlreadyAdded = useCallback(
    (name: string) => {
      const normalized = name.trim().toLowerCase();
      return schools.some(
        (item) => item.name.trim().toLowerCase() === normalized
      );
    },
    [schools]
  );

  function handleAddSchoolSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingSchoolPoint) {
      setSchoolFormError(
        "Pilih lokasi sekolah lewat pencarian, Lat/Lng, atau klik di peta."
      );
      return;
    }

    const fallbackName =
      selectedSchoolTitle.trim() ||
      pendingSchoolPoint.address?.split(",")[0]?.trim() ||
      `Sekolah ${schools.length + 1}`;

    if (isSchoolAlreadyAdded(fallbackName)) {
      setSchoolFormError(`Sekolah "${fallbackName}" sudah ditambahkan.`);
      return;
    }

    setSchoolFormError(null);
    addSchool(fallbackName, pendingSchoolPoint);
    setSelectedSchoolTitle("");
    setPendingSchoolPoint(null);
  }

  const loadRegionSchools = useCallback(
    async (regionCode: string, forceSheets = false) => {
      setRegionSchoolsError(null);
      if (!regionCode) {
        setRegionSchools([]);
        setRegionSchoolsSource(null);
        return;
      }

      if (!forceSheets) {
        const cached = readSchoolsCache(regionCode);
        if (cached && cached.schools.length > 0) {
          const list = onlyDigipemCsv
            ? filterSchoolsByDigipem(regionCode, cached.schools).schools
            : cached.schools;
          setRegionSchools(list);
          setRegionSchoolsSource("cache");
          return;
        }
      }

      if (!isValidAppsScriptUrl(appsScriptUrl)) {
        setRegionSchoolsError(
          "URL Apps Script belum valid. Atur di DB Sekolah."
        );
        return;
      }

      setIsLoadingRegionSchools(true);
      try {
        const params = new URLSearchParams({
          action: "listSchools",
          kabupaten: regionCode,
        });
        const res = await fetch(`/api/sheets?${params.toString()}`, {
          headers: { "x-apps-script-url": appsScriptUrl.trim() },
        });
        const data = (await res.json()) as {
          ok?: boolean;
          schools?: KemendikbudSchool[];
          error?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(
            data.error || "Gagal memuat data sekolah dari Google Sheets."
          );
        }
        const loaded = Array.isArray(data.schools) ? data.schools : [];
        writeSchoolsCache(regionCode, loaded);
        const list = onlyDigipemCsv
          ? filterSchoolsByDigipem(regionCode, loaded).schools
          : loaded;
        setRegionSchools(list);
        setRegionSchoolsSource("sheets");
      } catch (err) {
        setRegionSchoolsError(
          err instanceof Error
            ? err.message
            : "Gagal memuat data sekolah dari Google Sheets."
        );
      } finally {
        setIsLoadingRegionSchools(false);
      }
    },
    [appsScriptUrl, onlyDigipemCsv]
  );

  const handleSelectRegionSchool = useCallback(
    async (school: KemendikbudSchool) => {
      setRegionSchoolsError(null);
      setRegionSchoolsNotice(null);

      if (isSchoolAlreadyAdded(school.namaSekolah)) {
        setRegionSchoolsNotice(
          `Sekolah "${school.namaSekolah}" sudah ditambahkan.`
        );
        return;
      }

      const formattedAddr = [
        school.alamat,
        school.kecamatan,
        school.kabupatenKota,
      ]
        .filter((p) => p.trim().length > 0)
        .join(", ");

      const hasValidInRegionCoord = isCoordinateInRegion(
        school.lat,
        school.lng,
        school.kodeKabKota || school.kabupatenKota || selectedSchoolRegion
      );

      if (hasValidInRegionCoord && school.lat !== null && school.lng !== null) {
        addSchool(school.namaSekolah, {
          lat: school.lat,
          lng: school.lng,
          address: formattedAddr || undefined,
        });
        return;
      }

      setAddingSchoolNpsn(school.npsn);
      try {
        // 1. Cari koordinat resmi Kemendikdasmen + fallback alamat Dusun/Desa di dalam batas wilayah
        const coordRes = await fetch("/api/kemendikbud/coords", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            schools: [
              {
                npsn: school.npsn,
                namaSekolah: school.namaSekolah,
                alamat: school.alamat,
                kecamatan: school.kecamatan,
                kabupatenKota: school.kabupatenKota,
                kodeKabKota: school.kodeKabKota || selectedSchoolRegion,
              },
            ],
          }),
        });
        const coordData = (await coordRes.json()) as {
          ok?: boolean;
          coords?: Record<
            string,
            { lat: number; lng: number; coordSource?: "school" | "desa" }
          >;
        };
        const officialCoord = coordData.coords?.[school.npsn];
        if (coordRes.ok && coordData.ok && officialCoord) {
          addSchool(school.namaSekolah, {
            lat: officialCoord.lat,
            lng: officialCoord.lng,
            address: formattedAddr || undefined,
          });
          setRegionSchools((prev) => {
            const next = prev.map((item) =>
              item.npsn === school.npsn
                ? {
                    ...item,
                    lat: officialCoord.lat,
                    lng: officialCoord.lng,
                    coordSource: officialCoord.coordSource ?? "school",
                  }
                : item
            );
            if (selectedSchoolRegion) {
              writeSchoolsCache(selectedSchoolRegion, next);
            }
            return next;
          });
          return;
        }

        // 2. Fallback pencarian alamat Dusun / Desa / Kecamatan (bukan nama sekolah acak)
        const q = [
          school.alamat,
          school.kecamatan,
          school.kabupatenKota,
          "Jawa Timur",
        ]
          .filter(Boolean)
          .join(", ");
        const res = await fetch(
          `/api/places/search?q=${encodeURIComponent(q)}&mode=school`
        );
        const data = (await res.json()) as {
          ok?: boolean;
          results?: Array<{ lat: number; lng: number; displayName: string }>;
        };
        if (res.ok && data.ok && data.results && data.results.length > 0) {
          const best = data.results[0];
          addSchool(school.namaSekolah, {
            lat: best.lat,
            lng: best.lng,
            address: formattedAddr || best.displayName,
          });
        } else {
          setRegionSchoolsError(
            `Koordinat "${school.namaSekolah}" belum tersedia. Silakan cari atau klik di peta.`
          );
        }
      } catch {
        setRegionSchoolsError(
          `Gagal mencari koordinat untuk "${school.namaSekolah}".`
        );
      } finally {
        setAddingSchoolNpsn(null);
      }
    },
    [addSchool, isSchoolAlreadyAdded, selectedSchoolRegion]
  );

  const effectiveRoutesBySchoolId = useMemo(
    () => (!homeLocation || schools.length === 0 ? {} : routesBySchoolId),
    [homeLocation, schools.length, routesBySchoolId]
  );

  const summary = useMemo(() => {
    let totalDistanceKm = 0;
    let totalDurationMinutes = 0;
    let offlineCount = 0;

    for (const school of schools) {
      const metrics = effectiveRoutesBySchoolId[school.id];
      if (metrics) {
        totalDistanceKm += metrics.distanceKm;
        totalDurationMinutes += metrics.durationMinutes;
        if (metrics.source === "haversine-fallback") {
          offlineCount += 1;
        }
      }
    }

    return {
      totalSchools: schools.length,
      totalDistanceKm: Math.round(totalDistanceKm * 100) / 100,
      totalDurationMinutes,
      offlineCount,
    };
  }, [schools, effectiveRoutesBySchoolId]);

  const gmapsBatches = useMemo(() => {
    if (!homeLocation || schools.length === 0) {
      return [];
    }
    return buildMultiStopGoogleMapsBatches(homeLocation, schools);
  }, [homeLocation, schools]);

  // Simpan otomatis riwayat rute teknisi ke Google Sheets (hanya terlihat admin di Sheets)
  const logRouteHistory = useCallback(
    (targetSchools: typeof schools, gmapsUrl: string) => {
      if (!isValidAppsScriptUrl(appsScriptUrl) || targetSchools.length === 0) {
        return;
      }

      let distSum = 0;
      let durSum = 0;
      const lines = targetSchools.map((s) => {
        const m = effectiveRoutesBySchoolId[s.id];
        if (m) {
          distSum += m.distanceKm;
          durSum += m.durationMinutes;
        }
        const metricLabel = m
          ? ` (${formatDistanceKm(m.distanceKm)}, ${formatDurationMinutes(
              m.durationMinutes
            )})`
          : "";
        return `${s.order}. ${s.name}${metricLabel}`;
      });

      void fetch("/api/sheets", {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          "x-apps-script-url": appsScriptUrl.trim(),
        },
        body: JSON.stringify({
          action: "saveRouteHistory",
          technicianName: state.home.technicianName.trim(),
          homeAddress: homeLocation?.address ?? "",
          homeLat: homeLocation?.lat ?? null,
          homeLng: homeLocation?.lng ?? null,
          totalSchools: targetSchools.length,
          totalDistanceKm: Math.round(distSum * 100) / 100,
          totalDurationMinutes: durSum,
          schoolsSummary: lines.join(" | "),
          gmapsUrl,
        }),
      }).catch(() => {
        // Silent background logging; jangan ganggu navigasi teknisi
      });
    },
    [appsScriptUrl, effectiveRoutesBySchoolId, homeLocation, state.home.technicianName]
  );

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100 lg:h-screen lg:flex-row lg:overflow-hidden">
      {/* Sidebar Kiri: Kontrol Input & Daftar Sekolah */}
      <aside className="flex w-full shrink-0 flex-col border-b border-zinc-800 bg-zinc-900 lg:h-full lg:w-[460px] lg:border-r lg:border-b-0 xl:w-[490px]">
        {/* Header Workspace (Always on Top) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2.5 border-b border-zinc-800 bg-zinc-900/95 px-4 py-3.5 backdrop-blur sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100">
              <Route className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-100">
                Maps Teknisi ke Sekolah
              </h1>
              <p className="truncate text-[11px] text-zinc-400">
                Pemetaan Rute &amp; Estimasi Perjalanan
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              clearAll();
              setPendingSchoolPoint(null);
              setSelectedSchoolTitle("");
              setActiveSchoolId(null);
              setPickMode("idle");
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-800 hover:bg-rose-950/60 hover:text-rose-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
            title="Hapus semua data sesi ini"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </header>

        {/* Konten Scrollable Sidebar */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">

          {/* SECTION 1: Data Teknisi & Lokasi Rumah */}
          <section aria-labelledby="section-home-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2
                id="section-home-heading"
                className="flex items-center gap-2 text-xs font-semibold tracking-wider text-zinc-400 uppercase"
              >
                <Home className="h-3.5 w-3.5 text-zinc-300" />
                1. Data Teknisi &amp; Lokasi Rumah
              </h2>
              {homeLocation ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-800 bg-emerald-950/60 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Titik Awal Siap
                </span>
              ) : null}
            </div>

            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3.5">
              <div>
                <label
                  htmlFor="tech-region-select"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Kabupaten / Kota Teknisi
                </label>
                <select
                  id="tech-region-select"
                  value={selectedTechRegion}
                  onChange={(e) => {
                    setSelectedTechRegion(e.target.value);
                    setIsTechDropdownOpen(true);
                    void fetchTechniciansForDropdown(false);
                  }}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
                >
                  <option value="ALL">Semua Kabupaten / Kota</option>
                  {EAST_JAVA_REGIONS.map((region) => (
                    <option key={region.code} value={region.code}>
                      {region.label}
                    </option>
                  ))}
                </select>
              </div>

              <div ref={techInputContainerRef} className="relative">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="technician-name"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Nama Teknisi
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsTechDropdownOpen((prev) => !prev);
                      void fetchTechniciansForDropdown(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-100"
                  >
                    <Users className="h-3 w-3" />
                    List Teknisi
                  </button>
                </div>
                <input
                  id="technician-name"
                  type="text"
                  value={state.home.technicianName}
                  onFocus={() => {
                    setIsTechDropdownOpen(true);
                    void fetchTechniciansForDropdown(false);
                  }}
                  onClick={() => {
                    setIsTechDropdownOpen(true);
                    void fetchTechniciansForDropdown(false);
                  }}
                  onChange={(e) => {
                    updateTechnicianName(e.target.value);
                    setIsTechDropdownOpen(true);
                  }}
                  placeholder="Contoh: Budi Santoso (atau klik untuk pilih)"
                  maxLength={100}
                  autoComplete="off"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 transition-colors hover:border-zinc-600 focus:border-zinc-400 focus:outline-none"
                />

                {isTechDropdownOpen ? (
                  <div className="absolute z-30 mt-1.5 max-h-56 w-full overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-xl">
                    {isLoadingTechDropdown ? (
                      <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-zinc-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Memuat daftar teknisi dari Google Sheets...
                      </div>
                    ) : techDropdownError ? (
                      <div className="px-3 py-2.5 text-xs text-rose-400">
                        {techDropdownError}
                      </div>
                    ) : savedTechList.length === 0 ? (
                      <div className="px-3 py-2.5 text-xs text-zinc-400">
                        Belum ada teknisi tersimpan di Google Sheets.
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center justify-between border-b border-zinc-800 px-2.5 py-1.5 text-[10px] text-zinc-400">
                          <span>{savedTechList.length} teknisi (Cache Lokal)</span>
                          <button
                            type="button"
                            onClick={() => void fetchTechniciansForDropdown(true)}
                            className="font-medium text-zinc-300 hover:text-white"
                          >
                            Sync Sheets
                          </button>
                        </div>
                        <ul className="divide-y divide-zinc-800">
                          {savedTechList
                            .filter((t) => {
                              if (selectedTechRegion !== "ALL") {
                                const regLabel =
                                  EAST_JAVA_REGIONS.find(
                                    (r) => r.code === selectedTechRegion
                                  )?.label.toLowerCase() ?? "";
                                const addrLower = t.address.toLowerCase();
                                if (selectedTechRegion === "050300") {
                                  if (!addrLower.includes("mojokerto")) {
                                    return false;
                                  }
                                } else {
                                  const keyword = regLabel
                                    .replace("kab. ", "")
                                    .replace("kota ", "")
                                    .replace(" (wilayah jombang)", "")
                                    .trim();
                                  if (keyword && !addrLower.includes(keyword)) {
                                    return false;
                                  }
                                }
                              }
                              const q = state.home.technicianName.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                t.technicianName.toLowerCase().includes(q) ||
                                t.address.toLowerCase().includes(q)
                              );
                            })
                            .map((tech) => (
                              <li key={tech.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleUseTechnicianFromSheets(tech);
                                    setIsTechDropdownOpen(false);
                                  }}
                                  className="flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-zinc-800"
                                >
                                  <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-semibold text-zinc-100">
                                      {tech.technicianName}
                                    </p>
                                    <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-400">
                                      {tech.address || "Alamat belum diisi"}
                                    </p>
                                  </div>
                                </button>
                              </li>
                            ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : null}

                {state.home.technicianName.trim().length > 0 &&
                state.home.technicianName.trim().length < 2 ? (
                  <p className="mt-1 text-[11px] text-amber-400">
                    Nama teknisi minimal 2 karakter.
                  </p>
                ) : null}
              </div>

              <AddressSearchInput
                label="Alamat atau Koordinat Rumah"
                placeholder="Cari alamat rumah teknisi..."
                onSelect={(pt) => updateHomeLocation(pt)}
                selectedPoint={homeLocation}
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={isLocatingGps}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 disabled:opacity-50"
                >
                  {isLocatingGps ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Navigation className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                  Lokasi Saat Ini
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPickMode((prev) => (prev === "home" ? "idle" : "home"))
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 ${
                    pickMode === "home"
                      ? "border-emerald-500 bg-emerald-600 text-white"
                      : "border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  {pickMode === "home" ? "Klik Peta..." : "Pilih di Peta"}
                </button>
              </div>

              {gpsError ? (
                <p className="text-xs text-rose-400">{gpsError}</p>
              ) : null}

              {homeLocation ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-zinc-300">
                      Koordinat Rumah Aktif
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                      {homeLocation.lat.toFixed(5)},{" "}
                      {homeLocation.lng.toFixed(5)}
                    </span>
                  </div>
                  {homeLocation.address ? (
                    <p className="mt-1 line-clamp-2 text-[11px] text-zinc-400">
                      {homeLocation.address}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center gap-2 border-t border-zinc-800 pt-2.5">
                <button
                  type="button"
                  onClick={handleSaveTechnicianToSheets}
                  disabled={isSavingTechToSheets}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-100 bg-zinc-100 px-3 py-2 text-xs font-medium text-zinc-950 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 disabled:opacity-50"
                >
                  {isSavingTechToSheets ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="h-3.5 w-3.5" />
                  )}
                  SIMPAN
                </button>
                <button
                  type="button"
                  onClick={() => openSheetsPanel("technicians")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
                >
                  Muat Teknisi
                </button>
              </div>

              {techSheetsMessage ? (
                <p
                  className={`text-xs ${
                    techSheetsMessage.type === "success"
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {techSheetsMessage.text}
                </p>
              ) : null}
            </div>
          </section>

          {/* SECTION 2: Daftar Sekolah Tujuan (>1) */}
          <section
            aria-labelledby="section-schools-heading"
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="section-schools-heading"
                className="flex items-center gap-2 text-xs font-semibold tracking-wider text-zinc-400 uppercase"
              >
                <School className="h-3.5 w-3.5 text-zinc-300" />
                2. Daftar Sekolah Tujuan ({schools.length})
              </h2>
              <div className="flex items-center gap-2">
                {isCalculatingRoutes ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Menghitung rute...
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => openSheetsPanel("schools")}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-zinc-700 hover:text-white"
                >
                  <Database className="h-3 w-3" />
                  Kelola DB Sekolah
                </button>
              </div>
            </div>

            {/* Pilih Kabupaten dulu -> Sekolah dari Cache / Google Sheets */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3.5">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="school-region-select"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Pilih Kabupaten / Kota Sekolah (Google Sheets)
                  </label>
                  {selectedSchoolRegion ? (
                    <button
                      type="button"
                      onClick={() =>
                        void loadRegionSchools(selectedSchoolRegion, true)
                      }
                      disabled={isLoadingRegionSchools}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-100 disabled:opacity-50"
                      title="Muat ulang dari Google Sheets jika diperlukan"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${
                          isLoadingRegionSchools ? "animate-spin" : ""
                        }`}
                      />
                      Sync Sheets
                    </button>
                  ) : null}
                </div>
                <select
                  id="school-region-select"
                  value={selectedSchoolRegion}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setSelectedSchoolRegion(nextCode);
                    setRegionSchoolQuery("");
                    void loadRegionSchools(nextCode, false);
                  }}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
                >
                  <option value="">-- Pilih Kabupaten / Kota --</option>
                  {EAST_JAVA_REGIONS.map((region) => (
                    <option key={region.code} value={region.code}>
                      {region.label}
                    </option>
                  ))}
                </select>
              </div>

              {selectedSchoolRegion ? (
                <div className="space-y-2">
                  {isLoadingRegionSchools ? (
                    <div className="flex items-center gap-2 rounded-lg border border-sky-800 bg-sky-950/60 px-3 py-2.5 text-xs font-medium text-sky-200">
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                      <span>
                        Sedang memuat daftar sekolah dari database Google Sheets...
                      </span>
                    </div>
                  ) : regionSchoolsError ? (
                    <p className="text-xs text-rose-400">{regionSchoolsError}</p>
                  ) : regionSchools.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-zinc-700 bg-zinc-950/60 px-3 py-2.5 text-[11px] text-zinc-400">
                      Belum ada data sekolah tersimpan di Google Sheets untuk
                      wilayah ini. Klik <strong className="text-zinc-200">Kelola DB Sekolah</strong> untuk
                      mengambil &amp; menyimpan data Kemendikbud.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                        <span>
                          {regionSchools.length.toLocaleString("id-ID")} sekolah{" "}
                          {regionSchoolsSource === "cache"
                            ? "(dari Cache Lokal)"
                            : "(dari Google Sheets)"}
                        </span>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
                          <input
                            type="checkbox"
                            checked={onlyDigipemCsv}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setOnlyDigipemCsv(checked);
                              const cached = readSchoolsCache(selectedSchoolRegion);
                              if (cached && cached.schools.length > 0) {
                                setRegionSchools(
                                  checked
                                    ? filterSchoolsByDigipem(
                                        selectedSchoolRegion,
                                        cached.schools
                                      ).schools
                                    : cached.schools
                                );
                              }
                            }}
                            className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-900 accent-emerald-500"
                          />
                          Filter CSV Digipem (SD)
                        </label>
                      </div>
                      <input
                        type="text"
                        value={regionSchoolQuery}
                        onChange={(e) => setRegionSchoolQuery(e.target.value)}
                        placeholder="Ketik untuk saring nama sekolah / jenjang / kecamatan..."
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
                      />
                      {regionSchoolsNotice ? (
                        <div className="flex items-center gap-1.5 rounded-lg border border-amber-800 bg-amber-950/60 px-2.5 py-1.5 text-[11px] text-amber-300">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{regionSchoolsNotice}</span>
                        </div>
                      ) : null}
                      <div className="max-h-48 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950/70 divide-y divide-zinc-800">
                        {regionSchools
                          .filter((s) => {
                            const q = regionSchoolQuery.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              s.namaSekolah.toLowerCase().includes(q) ||
                              s.jenjang.toLowerCase().includes(q) ||
                              s.kecamatan.toLowerCase().includes(q) ||
                              s.alamat.toLowerCase().includes(q)
                            );
                          })
                          .slice(0, 60)
                          .map((s) => {
                            const alreadyAdded = isSchoolAlreadyAdded(
                              s.namaSekolah
                            );
                            return (
                              <button
                                key={s.npsn}
                                type="button"
                                disabled={addingSchoolNpsn === s.npsn}
                                onClick={() => void handleSelectRegionSchool(s)}
                                className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors hover:bg-zinc-800 disabled:opacity-50"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="truncate text-xs font-medium text-zinc-100">
                                      {s.namaSekolah}
                                    </p>
                                    {s.coordSource === "school" ? (
                                      <span className="inline-flex items-center gap-0.5 rounded border border-emerald-800 bg-emerald-950/60 px-1.5 py-0.5 text-[9px] font-medium text-emerald-300">
                                        <MapPin className="h-2.5 w-2.5" />
                                        Maps Sekolah
                                      </span>
                                    ) : s.coordSource === "desa" ? (
                                      <span className="inline-flex items-center gap-0.5 rounded border border-amber-800 bg-amber-950/60 px-1.5 py-0.5 text-[9px] font-medium text-amber-300">
                                        <MapPin className="h-2.5 w-2.5" />
                                        Maps Desa
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="mt-0.5 line-clamp-2 text-[10px] text-zinc-400">
                                    {[s.jenjang, s.alamat, s.kecamatan]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium ${
                                    alreadyAdded
                                      ? "border-emerald-800 bg-emerald-950/70 text-emerald-300"
                                      : "border-zinc-700 bg-zinc-800 text-zinc-200"
                                  }`}
                                >
                                  {addingSchoolNpsn === s.npsn ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : alreadyAdded ? (
                                    "Sudah Ditambahkan"
                                  ) : (
                                    "+ Tambah"
                                  )}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>

            {/* Form Tambah Lokasi Sekolah Manual / Pencarian / Peta */}
            <form
              onSubmit={handleAddSchoolSubmit}
              className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3.5"
            >
              <AddressSearchInput
                label="Lokasi Sekolah"
                placeholder="Ketik nama sekolah atau alamat..."
                searchMode="school"
                onSelect={(pt) => {
                  setPendingSchoolPoint(pt);
                  setSchoolFormError(null);
                }}
                onSelectSchoolName={(name) => {
                  setSelectedSchoolTitle(name);
                }}
                selectedPoint={pendingSchoolPoint}
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPickMode((prev) =>
                      prev === "school" ? "idle" : "school"
                    )
                  }
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    pickMode === "school"
                      ? "border-emerald-500 bg-emerald-600 text-white"
                      : "border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  {pickMode === "school" ? "Klik Peta..." : "Pilih di Peta"}
                </button>

                <button
                  type="submit"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-100 bg-zinc-100 px-3 py-2 text-xs font-medium text-zinc-950 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Sekolah
                </button>
              </div>

              {pendingSchoolPoint ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-800 bg-emerald-950/60 px-2.5 py-1.5 text-[11px] text-emerald-300">
                  <span className="truncate">
                    Titik siap:{" "}
                    {pendingSchoolPoint.address ||
                      `${pendingSchoolPoint.lat.toFixed(
                        5
                      )}, ${pendingSchoolPoint.lng.toFixed(5)}`}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">
                    {pendingSchoolPoint.lat.toFixed(4)},{" "}
                    {pendingSchoolPoint.lng.toFixed(4)}
                  </span>
                </div>
              ) : null}

              {schoolFormError ? (
                <p className="text-xs text-rose-400">{schoolFormError}</p>
              ) : null}
            </form>

            {/* Peringatan informatif jika baru 1 sekolah */}
            {schools.length === 1 ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-800 bg-amber-950/60 px-3 py-2 text-xs text-amber-300">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Tambahkan minimal 1 sekolah lagi untuk membandingkan &amp;
                  mengurutkan rute multi-tujuan (&gt;1 sekolah).
                </span>
              </div>
            ) : null}

            {/* Daftar Kartu Sekolah */}
            {schools.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 px-4 py-6 text-center text-xs text-zinc-400">
                Belum ada sekolah tujuan. Tambahkan sekolah di atas atau muat
                contoh data Jakarta.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {schools.map((school, index) => {
                  const metrics = effectiveRoutesBySchoolId[school.id];
                  const isActive = activeSchoolId === school.id;
                  const singleUrl = homeLocation
                    ? buildSingleGoogleMapsUrl(homeLocation, school.location)
                    : null;

                  return (
                    <li
                      key={school.id}
                      onMouseEnter={() => setActiveSchoolId(school.id)}
                      onClick={() => setActiveSchoolId(school.id)}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isActive
                          ? "border-zinc-400 bg-zinc-800/70"
                          : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-950 tabular-nums">
                            {school.order}
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-zinc-100">
                              {school.name}
                            </h3>
                            <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">
                              {school.location.address ||
                                `${school.location.lat.toFixed(
                                  5
                                )}, ${school.location.lng.toFixed(5)}`}
                            </p>
                          </div>
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => moveSchool(school.id, "up")}
                            disabled={index === 0}
                            aria-label={`Naikkan urutan ${school.name}`}
                            className="rounded-md border border-zinc-700 bg-zinc-800 p-1 text-zinc-300 transition-colors hover:bg-zinc-700 disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSchool(school.id, "down")}
                            disabled={index === schools.length - 1}
                            aria-label={`Turunkan urutan ${school.name}`}
                            className="rounded-md border border-zinc-700 bg-zinc-800 p-1 text-zinc-300 transition-colors hover:bg-zinc-700 disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              deleteSchool(school.id);
                              if (activeSchoolId === school.id) {
                                setActiveSchoolId(null);
                              }
                            }}
                            aria-label={`Hapus ${school.name}`}
                            className="rounded-md border border-zinc-700 bg-zinc-800 p-1 text-zinc-400 transition-colors hover:border-rose-800 hover:bg-rose-950/60 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Metrik Jarak & Waktu Tempuh */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2.5">
                        {homeLocation ? (
                          metrics ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-xs font-medium text-zinc-200 tabular-nums">
                                <MapPin className="h-3 w-3 text-zinc-400" />
                                {formatDistanceKm(metrics.distanceKm)}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-xs font-medium text-zinc-200 tabular-nums">
                                <Clock className="h-3 w-3 text-zinc-400" />
                                {formatDurationMinutes(metrics.durationMinutes)}
                              </span>
                              <span
                                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                                  metrics.source === "osrm"
                                    ? "border-emerald-800 bg-emerald-950/60 text-emerald-300"
                                    : "border-amber-800 bg-amber-950/60 text-amber-300"
                                }`}
                              >
                                {metrics.source === "osrm"
                                  ? "OSRM"
                                  : "Estimasi Offline"}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-zinc-400">
                              Menghitung jarak...
                            </span>
                          )
                        ) : (
                          <span className="text-xs text-amber-400">
                            Tentukan lokasi rumah untuk menghitung jarak
                          </span>
                        )}

                        {singleUrl ? (
                          <a
                            href={singleUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              logRouteHistory([school], singleUrl);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-100 hover:bg-zinc-100 hover:text-zinc-950"
                          >
                            Buka di Google Maps
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* SECTION 3: Ringkasan & Navigasi Multi-Stop */}
          <section
            aria-labelledby="section-summary-heading"
            className="space-y-3"
          >
            <h2
              id="section-summary-heading"
              className="text-xs font-semibold tracking-wider text-zinc-400 uppercase"
            >
              3. Ringkasan &amp; Navigasi Multi-Stop
            </h2>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-2.5">
                  <div className="text-[11px] text-zinc-400">Sekolah</div>
                  <div className="mt-0.5 text-base font-semibold text-zinc-100 tabular-nums">
                    {summary.totalSchools}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-2.5">
                  <div className="text-[11px] text-zinc-400">Total Jarak</div>
                  <div className="mt-0.5 text-base font-semibold text-zinc-100 tabular-nums">
                    {homeLocation
                      ? formatDistanceKm(summary.totalDistanceKm)
                      : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-2.5">
                  <div className="text-[11px] text-zinc-400">Total Waktu</div>
                  <div className="mt-0.5 text-base font-semibold text-zinc-100 tabular-nums">
                    {homeLocation
                      ? formatDurationMinutes(summary.totalDurationMinutes)
                      : "—"}
                  </div>
                </div>
              </div>

              {summary.offlineCount > 0 ? (
                <p className="text-[11px] text-amber-400">
                  {summary.offlineCount} rute menggunakan Estimasi Offline
                  (Haversine 1.3x @ 35 km/jam).
                </p>
              ) : null}

              {gmapsBatches.length === 0 ? (
                <button
                  type="button"
                  disabled
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-600 cursor-not-allowed"
                >
                  Lengkapi Rumah &amp; Sekolah untuk Buka Rute
                </button>
              ) : gmapsBatches.length === 1 ? (
                <a
                  href={gmapsBatches[0].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => logRouteHistory(schools, gmapsBatches[0].url)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-100 bg-zinc-100 px-4 py-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white"
                >
                  Buka Rute
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] text-zinc-400">
                    Google Maps membatasi maksimal 10 tujuan per URL. Rute
                    dipecah otomatis menjadi {gmapsBatches.length} batch:
                  </p>
                  <div className="grid gap-2">
                    {gmapsBatches.map((batch) => (
                      <a
                        key={batch.batchIndex}
                        href={batch.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          logRouteHistory(
                            schools.filter(
                              (s) =>
                                s.order >= batch.startOrder &&
                                s.order <= batch.endOrder
                            ),
                            batch.url
                          )
                        }
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-100 bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white"
                      >
                        <span>
                          Buka Rute — Batch {batch.batchIndex}: {batch.label} (
                          {batch.count} tujuan)
                        </span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Footer Legal & Privacy Trio */}
        <footer className="border-t border-zinc-800 bg-zinc-950/70 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span>Penyimpanan Lokal (Browser)</span>
            <nav aria-label="Tautan Legal" className="flex items-center gap-3">
              <Link
                href="/privacy"
                className="hover:text-zinc-100 hover:underline"
              >
                Kebijakan Privasi
              </Link>
              <Link
                href="/terms"
                className="hover:text-zinc-100 hover:underline"
              >
                Syarat &amp; Ketentuan
              </Link>
              <Link
                href="/delete-account"
                className="hover:text-rose-400 hover:underline"
              >
                Hapus Data
              </Link>
            </nav>
          </div>
        </footer>
      </aside>

      {/* Panel Kanan: Peta Interaktif Full-Height */}
      <main className="relative min-h-[460px] flex-1 lg:h-full">
        <InteractiveMap
          technicianName={state.home.technicianName}
          homeLocation={homeLocation}
          schools={schools}
          routesBySchoolId={effectiveRoutesBySchoolId}
          activeSchoolId={activeSchoolId}
          pickMode={pickMode}
          onPickLocation={handleMapPick}
          onCancelPickMode={() => setPickMode("idle")}
          onSelectSchool={(id) => setActiveSchoolId(id)}
        />
      </main>

      {isLoadingRegionSchools || isLoadingTechDropdown ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[9998] flex items-center gap-2 rounded-lg border border-sky-700 bg-zinc-900/95 px-3.5 py-2.5 text-xs font-medium text-sky-200 shadow-xl backdrop-blur"
        >
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
          <span>
            {isLoadingRegionSchools
              ? "Sedang memuat data sekolah dari database..."
              : "Sedang memuat daftar teknisi dari database..."}
          </span>
        </div>
      ) : null}

      {isSheetsPanelOpen ? (
        <GoogleSheetsPanel
          isOpen={isSheetsPanelOpen}
          initialTab={sheetsPanelTab}
          onClose={() => setIsSheetsPanelOpen(false)}
          appsScriptUrl={appsScriptUrl}
          onAppsScriptUrlChange={handleAppsScriptUrlChange}
          onUseTechnician={handleUseTechnicianFromSheets}
          onAddSchoolToRoute={(name, location) => addSchool(name, location)}
        />
      ) : null}
    </div>
  );
}
