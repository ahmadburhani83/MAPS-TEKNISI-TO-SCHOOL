"use client";

import { useCallback, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type { GeoPoint } from "@/types/maps";
import {
  APPS_SCRIPT_CODE_GS,
  isValidAppsScriptUrl,
} from "@/lib/apps-script-template";
import {
  EAST_JAVA_REGIONS,
  isCoordinateInRegion,
  KEMENDIKBUD_JENJANG_OPTIONS,
  type KemendikbudSchool,
} from "@/lib/kemendikbud";
import { searchAddress } from "@/lib/nominatim";
import {
  clearAllSheetsCache,
  readSchoolsCache,
  readTechniciansCache,
  removeTechnicianFromCache,
  writeSchoolsCache,
  writeTechniciansCache,
} from "@/lib/sheets-cache";
import {
  filterSchoolsByDigipem,
  saveCustomDigipemCsv,
} from "@/lib/digipem-filter";

export type GoogleSheetsTab = "technicians" | "schools" | "settings";

export interface SavedTechnician {
  id: string;
  technicianName: string;
  address: string;
  lat: number | null;
  lng: number | null;
  updatedAt: string;
}

interface GoogleSheetsPanelProps {
  isOpen: boolean;
  initialTab?: GoogleSheetsTab;
  onClose: () => void;
  appsScriptUrl: string;
  onAppsScriptUrlChange: (url: string) => void;
  onUseTechnician: (technician: SavedTechnician) => void;
  onAddSchoolToRoute: (name: string, location: GeoPoint) => void;
}

function formatSchoolAddress(school: KemendikbudSchool): string {
  return [school.alamat, school.kecamatan, school.kabupatenKota]
    .filter((part) => part.trim().length > 0)
    .join(", ");
}

export function GoogleSheetsPanel({
  isOpen,
  initialTab = "technicians",
  onClose,
  appsScriptUrl,
  onAppsScriptUrlChange,
  onUseTechnician,
  onAddSchoolToRoute,
}: GoogleSheetsPanelProps) {
  const [activeTab, setActiveTab] = useState<GoogleSheetsTab>(initialTab);

  // Tab 1: Teknisi
  const [technicians, setTechnicians] = useState<SavedTechnician[]>(
    () => readTechniciansCache()?.technicians ?? []
  );
  const [isLoadingTechs, setIsLoadingTechs] = useState(false);
  const [deletingTechId, setDeletingTechId] = useState<string | null>(null);
  const [techError, setTechError] = useState<string | null>(null);
  const [techNotice, setTechNotice] = useState<string | null>(() => {
    const cached = readTechniciansCache();
    return cached && cached.technicians.length > 0
      ? `Menampilkan ${cached.technicians.length} teknisi dari cache lokal (klik Muat Daftar Teknisi untuk sinkronisasi Google Sheets).`
      : null;
  });

  // Tab 2: Database Sekolah Kemendikbud
  const [selectedRegion, setSelectedRegion] = useState<string>(
    EAST_JAVA_REGIONS[0].code
  );
  const [selectedJenjang, setSelectedJenjang] = useState<string>("ALL");
  const [schoolSearch, setSchoolSearch] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [onlyDigipemCsv, setOnlyDigipemCsv] = useState(false);
  const [schools, setSchools] = useState<KemendikbudSchool[]>(
    () => readSchoolsCache(EAST_JAVA_REGIONS[0].code)?.schools ?? []
  );
  const [schoolsSource, setSchoolsSource] = useState<
    "kemendikbud" | "sheets" | null
  >(() =>
    (readSchoolsCache(EAST_JAVA_REGIONS[0].code)?.schools.length ?? 0) > 0
      ? "sheets"
      : null
  );
  const [isFetchingSchools, setIsFetchingSchools] = useState(false);
  const [isEnrichingCoords, setIsEnrichingCoords] = useState(false);
  const [isSavingSchools, setIsSavingSchools] = useState(false);
  const [isLoadingSheetSchools, setIsLoadingSheetSchools] = useState(false);
  const [schoolError, setSchoolError] = useState<string | null>(null);
  const [schoolNotice, setSchoolNotice] = useState<string | null>(() => {
    const cached = readSchoolsCache(EAST_JAVA_REGIONS[0].code);
    return cached && cached.schools.length > 0
      ? `Menampilkan ${cached.schools.length.toLocaleString(
          "id-ID"
        )} sekolah dari cache lokal.`
      : null;
  });
  const [addingNpsn, setAddingNpsn] = useState<string | null>(null);
  const [addedNpsnSet, setAddedNpsnSet] = useState<Record<string, boolean>>({});

  // Tab 3: Pengaturan Apps Script
  const [urlDraft, setUrlDraft] = useState<string>(appsScriptUrl);
  const [copiedCode, setCopiedCode] = useState(false);
  const [urlSavedNotice, setUrlSavedNotice] = useState(false);

  const hasValidUrl = isValidAppsScriptUrl(appsScriptUrl);

  const hydrateSchoolsFromCache = useCallback(
    (regionCode: string, jenjangFilter: string, useDigipem = onlyDigipemCsv) => {
      const cached = readSchoolsCache(regionCode);
      if (cached && cached.schools.length > 0) {
        const baseList = useDigipem
          ? filterSchoolsByDigipem(regionCode, cached.schools).schools
          : cached.schools;
        const filtered =
          jenjangFilter !== "ALL"
            ? baseList.filter(
                (s) => s.jenjang.toUpperCase() === jenjangFilter.toUpperCase()
              )
            : baseList;
        setSchools(filtered);
        setPage(1);
        setSchoolsSource("sheets");
        setSchoolNotice(
          `Menampilkan ${filtered.length.toLocaleString(
            "id-ID"
          )} sekolah dari cache lokal${
            useDigipem ? " (Filter CSV Digipem)" : ""
          }.`
        );
      } else {
        setSchools([]);
        setPage(1);
        setSchoolsSource(null);
        setSchoolNotice(null);
      }
    },
    [onlyDigipemCsv]
  );

  const handleLoadTechnicians = useCallback(async () => {
    if (!isValidAppsScriptUrl(appsScriptUrl)) {
      setTechError(
        "URL Google Apps Script belum diatur. Silakan isi di tab Pengaturan Apps Script."
      );
      return;
    }

    setIsLoadingTechs(true);
    setTechError(null);
    setTechNotice(null);

    try {
      const response = await fetch("/api/sheets?action=listTechnicians", {
        method: "GET",
        headers: {
          "x-apps-script-url": appsScriptUrl.trim(),
        },
      });
      const data = (await response.json()) as {
        ok?: boolean;
        technicians?: SavedTechnician[];
        error?: string;
      };

      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Gagal memuat daftar teknisi.");
      }

      const list = Array.isArray(data.technicians) ? data.technicians : [];
      setTechnicians(list);
      writeTechniciansCache(list);
      setTechNotice(
        `Berhasil memuat ${list.length} teknisi dari Google Sheets (disimpan ke cache lokal).`
      );
    } catch (err) {
      setTechError(
        err instanceof Error ? err.message : "Gagal memuat daftar teknisi."
      );
    } finally {
      setIsLoadingTechs(false);
    }
  }, [appsScriptUrl]);

  const handleDeleteTechnician = useCallback(
    async (tech: SavedTechnician) => {
      if (!isValidAppsScriptUrl(appsScriptUrl)) {
        setTechError("URL Google Apps Script belum valid.");
        return;
      }

      setDeletingTechId(tech.id);
      setTechError(null);
      setTechNotice(null);

      try {
        const response = await fetch("/api/sheets", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-apps-script-url": appsScriptUrl.trim(),
          },
          body: JSON.stringify({
            action: "deleteTechnician",
            id: tech.id,
          }),
        });
        const data = (await response.json()) as {
          ok?: boolean;
          error?: string;
        };

        if (!response.ok || !data.ok) {
          throw new Error(data.error || "Gagal menghapus teknisi.");
        }

        setTechnicians((prev) => prev.filter((item) => item.id !== tech.id));
        removeTechnicianFromCache(tech.id);
        setTechNotice(`Teknisi "${tech.technicianName}" berhasil dihapus.`);
      } catch (err) {
        setTechError(
          err instanceof Error ? err.message : "Gagal menghapus teknisi."
        );
      } finally {
        setDeletingTechId(null);
      }
    },
    [appsScriptUrl]
  );

  const handleEnrichMissingCoords = useCallback(
    async (inputSchools?: KemendikbudSchool[]) => {
      const targetList = inputSchools ?? schools;
      const missingSchools = targetList.filter(
        (s) =>
          !isCoordinateInRegion(
            s.lat,
            s.lng,
            s.kodeKabKota || s.kabupatenKota
          )
      );

      if (missingSchools.length === 0) {
        setSchoolNotice(
          "Semua sekolah sudah memiliki koordinat valid di dalam wilayahnya."
        );
        return targetList;
      }

      setIsEnrichingCoords(true);
      setSchoolError(null);

      try {
        const BATCH_SIZE = 20;
        const foundCoords: Record<
          string,
          { lat: number; lng: number; coordSource: "school" | "desa" }
        > = {};

        for (let i = 0; i < missingSchools.length; i += BATCH_SIZE) {
          const chunk = missingSchools.slice(i, i + BATCH_SIZE);
          const doneCount = Math.min(i + chunk.length, missingSchools.length);
          setSchoolNotice(
            `Mencari koordinat (Kemendikdasmen + Alamat Dusun/Desa): ${doneCount}/${missingSchools.length} sekolah (ditemukan ${Object.keys(
              foundCoords
            ).length})...`
          );

          const res = await fetch("/api/kemendikbud/coords", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              schools: chunk.map((s) => ({
                npsn: s.npsn,
                namaSekolah: s.namaSekolah,
                alamat: s.alamat,
                kecamatan: s.kecamatan,
                kabupatenKota: s.kabupatenKota,
                kodeKabKota: s.kodeKabKota,
              })),
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            coords?: Record<
              string,
              { lat: number; lng: number; coordSource?: "school" | "desa" }
            >;
          };
          if (res.ok && data.ok && data.coords) {
            for (const [k, v] of Object.entries(data.coords)) {
              foundCoords[k] = {
                lat: v.lat,
                lng: v.lng,
                coordSource: v.coordSource === "desa" ? "desa" : "school",
              };
            }
          }
        }

        const updated = targetList.map((s) => {
          const c = foundCoords[s.npsn];
          return c
            ? { ...s, lat: c.lat, lng: c.lng, coordSource: c.coordSource }
            : s;
        });

        setSchools(updated);
        writeSchoolsCache(selectedRegion, updated);
        const remainingMissing = updated.filter(
          (s) => s.lat === null || s.lng === null
        ).length;
        setSchoolNotice(
          `Koordinat berhasil dilengkapi (+${Object.keys(
            foundCoords
          ).length} sekolah). Tersisa ${remainingMissing} sekolah tanpa koordinat.`
        );
        return updated;
      } catch (err) {
        setSchoolError(
          err instanceof Error
            ? err.message
            : "Gagal melengkapi koordinat sekolah."
        );
        return targetList;
      } finally {
        setIsEnrichingCoords(false);
      }
    },
    [schools, selectedRegion]
  );

  const handleFetchKemendikbud = useCallback(async () => {
    setIsFetchingSchools(true);
    setSchoolError(null);
    setSchoolNotice("Memulai pengambilan seluruh data sekolah Kemendikbud (PAUD, TK, KB, SD, SMP, SMA, SMK, SLB, PKBM)...");

    const getCategoriesForJenjang = (
      jenjang: string
    ): Array<{ id: "paud" | "dikdas" | "dikmen" | "dikmas"; label: string }> => {
      const upper = jenjang.toUpperCase();
      if (["TK", "KB", "SPS", "TPA"].includes(upper)) {
        return [{ id: "paud", label: "PAUD (TK/KB/SPS/TPA)" }];
      }
      if (["SD", "SMP"].includes(upper)) {
        return [{ id: "dikdas", label: "DIKDAS (SD/SMP)" }];
      }
      if (["SMA", "SMK", "SLB"].includes(upper)) {
        return [{ id: "dikmen", label: "DIKMEN (SMA/SMK/SLB)" }];
      }
      if (["PKBM", "SKB"].includes(upper)) {
        return [{ id: "dikmas", label: "DIKMAS (PKBM/SKB)" }];
      }
      return [
        { id: "paud", label: "PAUD (TK/KB/SPS/TPA)" },
        { id: "dikdas", label: "DIKDAS (SD/SMP)" },
        { id: "dikmen", label: "DIKMEN (SMA/SMK/SLB)" },
        { id: "dikmas", label: "DIKMAS (PKBM/SKB)" },
      ];
    };

    const fetchCoordMapForRegion = async (
      regionCode: string
    ): Promise<Map<string, { lat: number; lng: number }>> => {
      const coordMap = new Map<string, { lat: number; lng: number }>();
      try {
        const perPage = 200;
        const firstRes = await fetch(
          `/api/kemendikbud/schools?kodeKabKota=${encodeURIComponent(
            regionCode
          )}&page=1&perPage=${perPage}`
        );
        const firstData = (await firstRes.json()) as {
          ok?: boolean;
          schools?: KemendikbudSchool[];
          totalData?: number;
        };
        if (!firstRes.ok || !firstData.ok) return coordMap;

        const addCoords = (rows: KemendikbudSchool[] | undefined) => {
          if (!Array.isArray(rows)) return;
          for (const row of rows) {
            if (row.npsn && row.lat !== null && row.lng !== null) {
              coordMap.set(row.npsn, { lat: row.lat, lng: row.lng });
            }
          }
        };

        addCoords(firstData.schools);
        const total = firstData.totalData ?? 0;
        const totalPages = Math.max(1, Math.ceil(total / perPage));
        for (let p = 2; p <= totalPages; p += 3) {
          const batchPages = [p, p + 1, p + 2].filter((n) => n <= totalPages);
          const batchRes = await Promise.all(
            batchPages.map(async (pageNum) => {
              const r = await fetch(
                `/api/kemendikbud/schools?kodeKabKota=${encodeURIComponent(
                  regionCode
                )}&page=${pageNum}&perPage=${perPage}`
              );
              const d = (await r.json()) as {
                ok?: boolean;
                schools?: KemendikbudSchool[];
              };
              return r.ok && d.ok ? d.schools : undefined;
            })
          );
          for (const rows of batchRes) addCoords(rows);
        }
      } catch {
        // Pengayaan koordinat bersifat opsional
      }
      return coordMap;
    };

    try {
      const expandRegions = (code: string) => {
        if (code === "050300") {
          return [
            { code: "050300", label: "Kab. Mojokerto" },
            { code: "056400", label: "Kota Mojokerto" },
          ];
        }
        const found = EAST_JAVA_REGIONS.find((r) => r.code === code);
        return found ? [found] : [];
      };

      const regionsToFetch =
        selectedRegion === "ALL"
          ? [
              { code: "050300", label: "Kab. Mojokerto" },
              { code: "056400", label: "Kota Mojokerto" },
              ...EAST_JAVA_REGIONS.filter((r) => r.code !== "050300"),
            ]
          : expandRegions(selectedRegion);

      const categories = getCategoriesForJenjang(selectedJenjang);
      const dedupedMap = new Map<string, KemendikbudSchool>();

      for (let i = 0; i < regionsToFetch.length; i++) {
        const reg = regionsToFetch[i];
        const needsCoords = categories.some(
          (c) => c.id === "dikdas" || c.id === "dikmen"
        );
        const coordPromise = needsCoords
          ? fetchCoordMapForRegion(reg.code)
          : Promise.resolve(new Map<string, { lat: number; lng: number }>());

        for (const cat of categories) {
          setSchoolNotice(
            `Mengambil ${reg.label} (${i + 1}/${regionsToFetch.length}) — ${cat.label} (${dedupedMap.size.toLocaleString(
              "id-ID"
            )} sekolah)...`
          );

          const params = new URLSearchParams({
            kodeKabKota: reg.code,
            category: cat.id,
          });
          if (selectedJenjang !== "ALL") {
            params.set("jenjang", selectedJenjang);
          }
          if (schoolSearch.trim()) {
            params.set("q", schoolSearch.trim());
          }

          const res = await fetch(`/api/kemendikbud/schools?${params.toString()}`);
          const data = (await res.json()) as {
            ok?: boolean;
            schools?: KemendikbudSchool[];
            error?: string;
          };
          if (!res.ok || !data.ok) {
            throw new Error(
              data.error || `Gagal mengambil ${cat.label} untuk ${reg.label}.`
            );
          }

          const rows = Array.isArray(data.schools) ? data.schools : [];
          for (const row of rows) {
            if (row.npsn && !dedupedMap.has(row.npsn)) {
              dedupedMap.set(row.npsn, row);
            }
          }
        }

        const coordMap = await coordPromise;
        if (coordMap.size > 0) {
          for (const [npsn, school] of dedupedMap.entries()) {
            if (school.lat === null || school.lng === null) {
              const foundCoord = coordMap.get(npsn);
              if (foundCoord) {
                dedupedMap.set(npsn, {
                  ...school,
                  lat: foundCoord.lat,
                  lng: foundCoord.lng,
                });
              }
            }
          }
        }
      }

      const rawAll = Array.from(dedupedMap.values());
      const allSchools = onlyDigipemCsv
        ? filterSchoolsByDigipem(selectedRegion, rawAll).schools
        : rawAll;
      setSchools(allSchools);
      setPage(1);
      setSchoolsSource("kemendikbud");
      writeSchoolsCache(selectedRegion, rawAll);

      const missingCount = allSchools.filter(
        (s) =>
          !isCoordinateInRegion(
            s.lat,
            s.lng,
            s.kodeKabKota || s.kabupatenKota
          )
      ).length;
      if (missingCount > 0) {
        await handleEnrichMissingCoords(allSchools);
      } else {
        setSchoolNotice(
          `Berhasil mengambil ${allSchools.length.toLocaleString(
            "id-ID"
          )} sekolah Kemendikbud (Non-Kemenag) dan disimpan ke cache lokal.`
        );
      }
    } catch (err) {
      setSchoolError(
        err instanceof Error
          ? err.message
          : "Gagal mengambil data sekolah Kemendikbud."
      );
    } finally {
      setIsFetchingSchools(false);
    }
  }, [handleEnrichMissingCoords, onlyDigipemCsv, selectedRegion, selectedJenjang, schoolSearch]);

  const handleSaveSchoolsToSheets = useCallback(async () => {
    if (!isValidAppsScriptUrl(appsScriptUrl)) {
      setSchoolError(
        "URL Google Apps Script belum diatur. Silakan isi di tab Pengaturan Apps Script."
      );
      return;
    }
    if (schools.length === 0) {
      setSchoolError("Tidak ada data sekolah untuk disimpan.");
      return;
    }

    setIsSavingSchools(true);
    setSchoolError(null);
    setSchoolNotice("Memeriksa data yang sudah ada di Google Sheets...");

    try {
      // Cek data yang sudah ada di Google Sheets untuk wilayah terpilih agar hanya mengirim data baru/berubah
      const checkParams = new URLSearchParams({ action: "listSchools" });
      if (selectedRegion !== "ALL") {
        checkParams.set("kabupaten", selectedRegion);
      }
      const existingMap = new Map<string, KemendikbudSchool>();
      try {
        const checkRes = await fetch(`/api/sheets?${checkParams.toString()}`, {
          headers: { "x-apps-script-url": appsScriptUrl.trim() },
        });
        const checkData = (await checkRes.json()) as {
          ok?: boolean;
          schools?: KemendikbudSchool[];
        };
        if (checkRes.ok && checkData.ok && Array.isArray(checkData.schools)) {
          for (const row of checkData.schools) {
            if (row.npsn) existingMap.set(row.npsn, row);
          }
        }
      } catch {
        // Jika cek gagal, fallback kirim semua dan biarkan Code.gs melakukan diff
      }

      const isSameSchoolRow = (
        a: KemendikbudSchool,
        b: KemendikbudSchool
      ): boolean => {
        return (
          a.namaSekolah.trim() === b.namaSekolah.trim() &&
          a.jenjang.trim() === b.jenjang.trim() &&
          a.status.trim() === b.status.trim() &&
          a.alamat.trim() === b.alamat.trim() &&
          a.kecamatan.trim() === b.kecamatan.trim() &&
          a.kabupatenKota.trim() === b.kabupatenKota.trim() &&
          a.lat === b.lat &&
          a.lng === b.lng &&
          (a.coordSource ?? "") === (b.coordSource ?? "")
        );
      };

      const schoolsToSend =
        existingMap.size === 0
          ? schools
          : schools.filter((s) => {
              const prev = existingMap.get(s.npsn);
              return !prev || !isSameSchoolRow(s, prev);
            });

      if (schoolsToSend.length === 0) {
        writeSchoolsCache(selectedRegion, schools);
        setSchoolNotice(
          `Semua ${schools.length.toLocaleString(
            "id-ID"
          )} sekolah di Google Sheets sudah terbaru (0 perubahan, tidak ada yang perlu dikirim).`
        );
        return;
      }

      const BATCH_SIZE = 250;
      const totalBatches = Math.ceil(schoolsToSend.length / BATCH_SIZE);
      let totalInserted = 0;
      let totalUpdated = 0;
      let totalUnchanged = 0;
      let latestTotalRows = existingMap.size;

      for (let i = 0; i < totalBatches; i++) {
        const chunk = schoolsToSend.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
        const processed = Math.min((i + 1) * BATCH_SIZE, schoolsToSend.length);
        setSchoolNotice(
          `${
            existingMap.size === 0 ? "Menyimpan semua" : "Memperbarui"
          } ke Google Sheets: batch ${
            i + 1
          }/${totalBatches} (${processed.toLocaleString(
            "id-ID"
          )}/${schoolsToSend.length.toLocaleString("id-ID")} sekolah)...`
        );

        const response = await fetch("/api/sheets", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-apps-script-url": appsScriptUrl.trim(),
          },
          body: JSON.stringify({
            action: "saveSchools",
            schools: chunk,
          }),
        });
        const data = (await response.json()) as {
          ok?: boolean;
          inserted?: number;
          updated?: number;
          unchanged?: number;
          total?: number;
          error?: string;
        };

        if (!response.ok || !data.ok) {
          throw new Error(
            data.error || `Gagal menyimpan batch ${i + 1} ke Google Sheets.`
          );
        }

        totalInserted += data.inserted ?? 0;
        totalUpdated += data.updated ?? 0;
        totalUnchanged += data.unchanged ?? 0;
        latestTotalRows = data.total ?? latestTotalRows;
      }

      const skippedClient = schools.length - schoolsToSend.length + totalUnchanged;
      writeSchoolsCache(selectedRegion, schools);
      setSchoolNotice(
        `Google Sheets selesai: ${totalInserted} baru, ${totalUpdated} diperbarui, ${skippedClient.toLocaleString(
          "id-ID"
        )} sudah sama (Total baris sheet: ${latestTotalRows.toLocaleString(
          "id-ID"
        )}).`
      );
    } catch (err) {
      setSchoolError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan sekolah ke Google Sheets."
      );
    } finally {
      setIsSavingSchools(false);
    }
  }, [appsScriptUrl, schools, selectedRegion]);

  const handleLoadSchoolsFromSheets = useCallback(async () => {
    if (!isValidAppsScriptUrl(appsScriptUrl)) {
      setSchoolError(
        "URL Google Apps Script belum diatur. Silakan isi di tab Pengaturan Apps Script."
      );
      return;
    }

    setIsLoadingSheetSchools(true);
    setSchoolError(null);
    setSchoolNotice(null);

    try {
      const params = new URLSearchParams({ action: "listSchools" });
      if (selectedRegion !== "ALL") {
        params.set("kabupaten", selectedRegion);
      }
      if (schoolSearch.trim()) {
        params.set("q", schoolSearch.trim());
      }

      const response = await fetch(`/api/sheets?${params.toString()}`, {
        method: "GET",
        headers: {
          "x-apps-script-url": appsScriptUrl.trim(),
        },
      });
      const data = (await response.json()) as {
        ok?: boolean;
        schools?: KemendikbudSchool[];
        error?: string;
      };

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error || "Gagal memuat data sekolah dari Google Sheets."
        );
      }

      const loaded = Array.isArray(data.schools) ? data.schools : [];
      writeSchoolsCache(selectedRegion, loaded);
      const baseList = onlyDigipemCsv
        ? filterSchoolsByDigipem(selectedRegion, loaded).schools
        : loaded;
      const filteredByJenjang =
        selectedJenjang !== "ALL"
          ? baseList.filter(
              (s) => s.jenjang.toUpperCase() === selectedJenjang.toUpperCase()
            )
          : baseList;

      setSchools(filteredByJenjang);
      setPage(1);
      setSchoolsSource("sheets");
      setSchoolNotice(
        `Berhasil memuat ${filteredByJenjang.length.toLocaleString(
          "id-ID"
        )} sekolah dari Google Sheets${
          onlyDigipemCsv ? " (Filter CSV Digipem)" : ""
        } & disimpan ke cache lokal.`
      );
    } catch (err) {
      setSchoolError(
        err instanceof Error
          ? err.message
          : "Gagal memuat data sekolah dari Google Sheets."
      );
    } finally {
      setIsLoadingSheetSchools(false);
    }
  }, [appsScriptUrl, onlyDigipemCsv, selectedRegion, selectedJenjang, schoolSearch]);

  const handleAddRowToRoute = useCallback(
    async (school: KemendikbudSchool) => {
      setSchoolError(null);
      const formattedAddress = formatSchoolAddress(school);

      if (school.lat !== null && school.lng !== null) {
        onAddSchoolToRoute(school.namaSekolah, {
          lat: school.lat,
          lng: school.lng,
          address: formattedAddress || undefined,
        });
        setAddedNpsnSet((prev) => ({ ...prev, [school.npsn]: true }));
        return;
      }

      // Fallback Nominatim jika koordinat dari Kemendikbud kosong
      setAddingNpsn(school.npsn);
      try {
        const query = [
          school.namaSekolah,
          school.kecamatan,
          school.kabupatenKota,
        ]
          .filter(Boolean)
          .join(" ");
        const results = await searchAddress(query);
        if (results.length > 0) {
          onAddSchoolToRoute(school.namaSekolah, {
            lat: results[0].lat,
            lng: results[0].lng,
            address: formattedAddress || results[0].displayName,
          });
          setAddedNpsnSet((prev) => ({ ...prev, [school.npsn]: true }));
          setSchoolNotice(
            `Koordinat "${school.namaSekolah}" dilengkapi via Nominatim & ditambahkan ke rute.`
          );
        } else {
          setSchoolError(
            `Sekolah "${school.namaSekolah}" (NPSN ${school.npsn}) belum memiliki koordinat valid di Kemendikbud dan tidak ditemukan di Nominatim.`
          );
        }
      } catch {
        setSchoolError(
          `Gagal mencari koordinat fallback untuk "${school.namaSekolah}".`
        );
      } finally {
        setAddingNpsn(null);
      }
    },
    [onAddSchoolToRoute]
  );

  const handleCopyCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE_GS);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Fallback tidak diperlukan jika clipboard diblokir
    }
  }, []);

  const handleSaveAppsScriptUrl = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      onAppsScriptUrlChange(urlDraft.trim());
      setUrlSavedNotice(true);
      setTimeout(() => setUrlSavedNotice(false), 2500);
    },
    [onAppsScriptUrlChange, urlDraft]
  );

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-2 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-sheets-panel-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl">
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="google-sheets-panel-title"
                className="text-sm font-semibold tracking-tight text-zinc-100"
              >
                Google Sheets &amp; Database Sekolah Kemendikbud
              </h2>
              <p className="text-[11px] text-zinc-400">
                Sinkronisasi data teknisi &amp; sekolah Non-Kemenag 8 wilayah
                Jawa Timur
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`hidden items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium sm:inline-flex ${
                hasValidUrl
                  ? "border-emerald-800 bg-emerald-950/60 text-emerald-300"
                  : "border-amber-800 bg-amber-950/60 text-amber-300"
              }`}
            >
              {hasValidUrl ? "Apps Script Terhubung" : "URL Belum Diatur"}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel Google Sheets"
              className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-400 transition-colors hover:bg-zinc-700 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-zinc-800 bg-zinc-950/70 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setActiveTab("technicians")}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 ${
              activeTab === "technicians"
                ? "border-zinc-100 bg-zinc-100 text-zinc-950"
                : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Teknisi (Google Sheets)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("schools")}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 ${
              activeTab === "schools"
                ? "border-zinc-100 bg-zinc-100 text-zinc-950"
                : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Database Sekolah Kemendikbud
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* TAB 1: TEKNISI */}
          {activeTab === "technicians" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-100">
                    Daftar Teknisi Tersimpan (Sheet: Teknisi)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    Muat nama teknisi &amp; lokasi rumah dari Google Sheets untuk
                    langsung menghitung rute.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!hasValidUrl ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab("settings")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-800 bg-amber-950/60 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-900/60"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Atur URL Apps Script
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleLoadTechnicians}
                    disabled={isLoadingTechs}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-100 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white disabled:opacity-50"
                  >
                    {isLoadingTechs ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Muat Daftar Teknisi
                  </button>
                </div>
              </div>

              {isLoadingTechs ? (
                <div className="flex items-center gap-2 rounded-lg border border-sky-800 bg-sky-950/60 px-3 py-2.5 text-xs font-medium text-sky-200">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                  <span>
                    Sedang memuat daftar teknisi dari database Google Sheets...
                  </span>
                </div>
              ) : null}

              {techError ? (
                <div className="flex items-start gap-2 rounded-lg border border-rose-800 bg-rose-950/60 px-3 py-2.5 text-xs text-rose-300">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{techError}</span>
                </div>
              ) : null}

              {techNotice ? (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-800 bg-emerald-950/60 px-3 py-2.5 text-xs text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{techNotice}</span>
                </div>
              ) : null}

              {technicians.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 px-4 py-8 text-center text-xs text-zinc-400">
                  Belum ada data teknisi dimuat. Klik &ldquo;Muat Daftar
                  Teknisi&rdquo; atau simpan teknisi dari panel utama.
                </div>
              ) : (
                <ul className="divide-y divide-zinc-800 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/40">
                  {technicians.map((tech) => (
                    <li
                      key={tech.id}
                      className="flex flex-col justify-between gap-3 p-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-zinc-100">
                            {tech.technicianName}
                          </span>
                          {tech.lat !== null && tech.lng !== null ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-300 tabular-nums">
                              <MapPin className="h-3 w-3 text-zinc-400" />
                              {tech.lat.toFixed(5)}, {tech.lng.toFixed(5)}
                            </span>
                          ) : (
                            <span className="rounded-md border border-amber-800 bg-amber-950/60 px-2 py-0.5 text-[11px] text-amber-300">
                              Tanpa koordinat
                            </span>
                          )}
                        </div>
                        <p className="line-clamp-1 text-xs text-zinc-400">
                          {tech.address || "Alamat belum diisi"}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onUseTechnician(tech);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-100 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Pakai
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTechnician(tech)}
                          disabled={deletingTechId === tech.id}
                          aria-label={`Hapus teknisi ${tech.technicianName}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-800 hover:bg-rose-950/60 hover:text-rose-300 disabled:opacity-50"
                        >
                          {deletingTechId === tech.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          Hapus
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {/* TAB 2: DATABASE SEKOLAH KEMENDIKBUD */}
          {activeTab === "schools" ? (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 md:grid-cols-12">
                <div className="md:col-span-4">
                  <label
                    htmlFor="region-select"
                    className="mb-1 block text-[11px] font-medium text-zinc-300"
                  >
                    Wilayah Jawa Timur (8 Daerah)
                  </label>
                  <select
                    id="region-select"
                    value={selectedRegion}
                    onChange={(e) => {
                      const nextRegion = e.target.value;
                      setSelectedRegion(nextRegion);
                      hydrateSchoolsFromCache(nextRegion, selectedJenjang);
                    }}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
                  >
                    {EAST_JAVA_REGIONS.map((region) => (
                      <option key={region.code} value={region.code}>
                        {region.label} ({region.code})
                      </option>
                    ))}
                    <option value="ALL">
                      Semua 7 Wilayah Jatim (Ambil Semua)
                    </option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label
                    htmlFor="jenjang-select"
                    className="mb-1 block text-[11px] font-medium text-zinc-300"
                  >
                    Jenjang (Non-Kemenag)
                  </label>
                  <select
                    id="jenjang-select"
                    value={selectedJenjang}
                    onChange={(e) => setSelectedJenjang(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
                  >
                    <option value="ALL">Semua Kemendikbud</option>
                    {KEMENDIKBUD_JENJANG_OPTIONS.map((j) => (
                      <option key={j} value={j}>
                        {j}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-5">
                  <label
                    htmlFor="school-db-search"
                    className="mb-1 block text-[11px] font-medium text-zinc-300"
                  >
                    Cari Nama Sekolah / NPSN / Kecamatan
                  </label>
                  <input
                    id="school-db-search"
                    type="text"
                    value={schoolSearch}
                    onChange={(e) => setSchoolSearch(e.target.value)}
                    placeholder="Contoh: SMAN 1, 20502781, Jetis..."
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 md:col-span-12">
                  <button
                    type="button"
                    onClick={handleFetchKemendikbud}
                    disabled={isFetchingSchools || isEnrichingCoords}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-100 bg-zinc-100 px-3 py-2 text-xs font-medium text-zinc-950 transition-colors hover:bg-white disabled:opacity-50"
                  >
                    {isFetchingSchools ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CloudDownload className="h-3.5 w-3.5" />
                    )}
                    Ambil Semua Data Kemendikbud
                  </button>

                  {schools.some(
                    (s) =>
                      !isCoordinateInRegion(
                        s.lat,
                        s.lng,
                        s.kodeKabKota || s.kabupatenKota
                      )
                  ) ? (
                    <button
                      type="button"
                      onClick={() => void handleEnrichMissingCoords()}
                      disabled={isEnrichingCoords || isFetchingSchools}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600 bg-sky-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
                    >
                      {isEnrichingCoords ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5" />
                      )}
                      Lengkapi Koordinat Kosong / Luar Wilayah (
                      {
                        schools.filter(
                          (s) =>
                            !isCoordinateInRegion(
                              s.lat,
                              s.lng,
                              s.kodeKabKota || s.kabupatenKota
                            )
                        ).length
                      }
                      )
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleSaveSchoolsToSheets}
                    disabled={isSavingSchools || schools.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSavingSchools ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="h-3.5 w-3.5" />
                    )}
                    Simpan ({schools.length})
                  </button>

                  <button
                    type="button"
                    onClick={handleLoadSchoolsFromSheets}
                    disabled={isLoadingSheetSchools}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700 disabled:opacity-50"
                  >
                    {isLoadingSheetSchools ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Sync dari Google Sheets
                  </button>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700">
                    <CloudUpload className="h-3.5 w-3.5" />
                    Import CSV Digipem
                    <input
                      type="file"
                      accept=".csv,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        const text = await file.text();
                        const count = saveCustomDigipemCsv(selectedRegion, text);
                        if (count === 0) {
                          setSchoolError(
                            "Tidak ditemukan NPSN 8 digit yang valid di file CSV."
                          );
                          return;
                        }
                        setOnlyDigipemCsv(true);
                        hydrateSchoolsFromCache(
                          selectedRegion,
                          selectedJenjang,
                          true
                        );
                        setSchoolNotice(
                          `Berhasil mengimpor ${count} NPSN Sasaran Digipem dari "${file.name}" untuk wilayah ini.`
                        );
                      }}
                    />
                  </label>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200">
                    <input
                      type="checkbox"
                      checked={onlyDigipemCsv}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setOnlyDigipemCsv(checked);
                        hydrateSchoolsFromCache(
                          selectedRegion,
                          selectedJenjang,
                          checked
                        );
                      }}
                      className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-950 accent-emerald-500"
                    />
                    Filter CSV Digipem
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      clearAllSheetsCache();
                      setSchools([]);
                      setTechnicians([]);
                      setSchoolNotice("Cache lokal berhasil dibersihkan.");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-800 hover:bg-rose-950/60 hover:text-rose-300"
                    title="Hapus data cache lokal di browser"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Cache
                  </button>
                </div>
              </div>

              {isLoadingSheetSchools ? (
                <div className="flex items-center gap-2 rounded-lg border border-sky-800 bg-sky-950/60 px-3 py-2.5 text-xs font-medium text-sky-200">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                  <span>
                    Sedang memuat database sekolah dari Google Sheets...
                  </span>
                </div>
              ) : null}

              {schoolError ? (
                <div className="flex items-start gap-2 rounded-lg border border-rose-800 bg-rose-950/60 px-3 py-2.5 text-xs text-rose-300">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{schoolError}</span>
                </div>
              ) : null}

              {schoolNotice ? (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-800 bg-emerald-950/60 px-3 py-2.5 text-xs text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{schoolNotice}</span>
                </div>
              ) : null}

              {schools.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 px-4 py-8 text-center text-xs text-zinc-400">
                  Pilih wilayah lalu klik &ldquo;Ambil Data Kemendikbud&rdquo;
                  atau &ldquo;Muat dari Google Sheets&rdquo;. Madrasah Kemenag
                  (MI, MTs, MA, RA, MAK) otomatis dikecualikan.
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                    <span>
                      Menampilkan{" "}
                      <strong className="font-semibold text-zinc-100 tabular-nums">
                        {Math.min((page - 1) * 100 + 1, schools.length)}–
                        {Math.min(page * 100, schools.length)}
                      </strong>{" "}
                      dari{" "}
                      <strong className="font-semibold text-zinc-100 tabular-nums">
                        {schools.length.toLocaleString("id-ID")}
                      </strong>{" "}
                      sekolah{" "}
                      {schoolsSource === "kemendikbud"
                        ? "(Kemendikbud Non-Kemenag)"
                        : "(dari Google Sheets)"}
                    </span>

                    {schools.length > 100 ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          disabled={page <= 1}
                          className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                        >
                          Sebelumnya
                        </button>
                        <span className="px-1.5 font-mono text-xs text-zinc-300 tabular-nums">
                          Hal {page} / {Math.ceil(schools.length / 100)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPage((p) =>
                              Math.min(Math.ceil(schools.length / 100), p + 1)
                            )
                          }
                          disabled={page * 100 >= schools.length}
                          className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                        >
                          Berikutnya
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {/* Tampilan Kartu Responsif untuk Layar Kecil / Mobile */}
                  <div className="space-y-2 md:hidden">
                    {schools.slice((page - 1) * 100, page * 100).map((school) => {
                      const hasCoords =
                        school.lat !== null && school.lng !== null;
                      const isAdding = addingNpsn === school.npsn;
                      const isAdded = Boolean(addedNpsnSet[school.npsn]);

                      return (
                        <div
                          key={school.npsn}
                          className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-zinc-100">
                                {school.namaSekolah}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                                <span className="font-mono tabular-nums">
                                  NPSN: {school.npsn}
                                </span>
                                <span>·</span>
                                <span className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 font-medium text-zinc-200">
                                  {school.jenjang || "—"}
                                </span>
                                <span>·</span>
                                <span>
                                  {school.status === "N"
                                    ? "Negeri"
                                    : school.status === "S"
                                    ? "Swasta"
                                    : school.status || "—"}
                                </span>
                              </div>
                            </div>
                          </div>

                          <p className="mt-2 text-[11px] text-zinc-400">
                            {school.alamat || "—"}
                            {(school.kecamatan || school.kabupatenKota) &&
                              ` · ${[school.kecamatan, school.kabupatenKota]
                                .filter(Boolean)
                                .join(", ")}`}
                          </p>

                          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-zinc-800 pt-2">
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
                              {hasCoords ? (
                                <>
                                  <span className="text-zinc-300">
                                    {school.lat?.toFixed(4)},{" "}
                                    {school.lng?.toFixed(4)}
                                  </span>
                                  {school.coordSource === "school" ? (
                                    <span className="rounded border border-emerald-800 bg-emerald-950/60 px-1.5 py-0.5 font-sans text-[10px] font-medium text-emerald-300">
                                      Maps Sekolah
                                    </span>
                                  ) : school.coordSource === "desa" ? (
                                    <span className="rounded border border-amber-800 bg-amber-950/60 px-1.5 py-0.5 font-sans text-[10px] font-medium text-amber-300">
                                      Maps Desa
                                    </span>
                                  ) : null}
                                </>
                              ) : (
                                <span className="text-amber-400">
                                  Belum ada koordinat
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleAddRowToRoute(school)}
                              disabled={isAdding}
                              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                                isAdded
                                  ? "border-emerald-800 bg-emerald-950/60 text-emerald-300"
                                  : "border-zinc-100 bg-zinc-100 text-zinc-950 hover:bg-white"
                              }`}
                            >
                              {isAdding ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : isAdded ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Plus className="h-3 w-3" />
                              )}
                              {isAdded ? "Ditambahkan" : "Tambah ke Rute"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Tampilan Tabel untuk Desktop (md+) */}
                  <div className="hidden overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/40 md:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-zinc-800 bg-zinc-900 text-[11px] font-semibold text-zinc-300">
                          <th className="px-3 py-2.5">NPSN</th>
                          <th className="px-3 py-2.5">Nama Sekolah</th>
                          <th className="px-3 py-2.5">Jenjang</th>
                          <th className="px-3 py-2.5">Alamat &amp; Wilayah</th>
                          <th className="px-3 py-2.5">Koordinat</th>
                          <th className="px-3 py-2.5 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800">
                        {schools
                          .slice((page - 1) * 100, page * 100)
                          .map((school) => {
                          const hasCoords =
                            school.lat !== null && school.lng !== null;
                          const isAdding = addingNpsn === school.npsn;
                          const isAdded = Boolean(addedNpsnSet[school.npsn]);

                          return (
                            <tr
                              key={school.npsn}
                              className="hover:bg-zinc-800/60"
                            >
                              <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-300 tabular-nums">
                                {school.npsn}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="font-semibold text-zinc-100">
                                  {school.namaSekolah}
                                </div>
                                <div className="text-[11px] text-zinc-400">
                                  Status:{" "}
                                  {school.status === "N"
                                    ? "Negeri"
                                    : school.status === "S"
                                    ? "Swasta"
                                    : school.status || "—"}
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <span className="inline-flex rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                                  {school.jenjang || "—"}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-zinc-300">
                                <div className="line-clamp-1">
                                  {school.alamat || "—"}
                                </div>
                                <div className="text-[11px] text-zinc-400">
                                  {[school.kecamatan, school.kabupatenKota]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums">
                                {hasCoords ? (
                                  <div className="space-y-1">
                                    <div className="text-zinc-300">
                                      {school.lat?.toFixed(4)},{" "}
                                      {school.lng?.toFixed(4)}
                                    </div>
                                    {school.coordSource === "school" ? (
                                      <span className="inline-block rounded border border-emerald-800 bg-emerald-950/60 px-1.5 py-0.5 font-sans text-[10px] font-medium text-emerald-300">
                                        Maps Sekolah
                                      </span>
                                    ) : school.coordSource === "desa" ? (
                                      <span className="inline-block rounded border border-amber-800 bg-amber-950/60 px-1.5 py-0.5 font-sans text-[10px] font-medium text-amber-300">
                                        Maps Desa
                                      </span>
                                    ) : null}
                                  </div>
                                ) : (
                                  <span className="text-amber-400">
                                    Belum ada koordinat
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleAddRowToRoute(school)}
                                  disabled={isAdding}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                                    isAdded
                                      ? "border-emerald-800 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60"
                                      : "border-zinc-100 bg-zinc-100 text-zinc-950 hover:bg-white"
                                  }`}
                                >
                                  {isAdding ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : isAdded ? (
                                    <Check className="h-3 w-3" />
                                  ) : (
                                    <Plus className="h-3 w-3" />
                                  )}
                                  {isAdded ? "Ditambahkan" : "Tambah ke Rute"}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {/* TAB 3: PENGATURAN APPS SCRIPT */}
          {activeTab === "settings" ? (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveAppsScriptUrl}
                className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
              >
                <div>
                  <label
                    htmlFor="apps-script-url-input"
                    className="mb-1.5 block text-xs font-semibold text-zinc-100"
                  >
                    URL Web App Google Apps Script
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="apps-script-url-input"
                      type="url"
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-100 bg-zinc-100 px-4 py-2 text-xs font-medium text-zinc-950 transition-colors hover:bg-white"
                    >
                      {urlSavedNotice ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Tersimpan
                        </>
                      ) : (
                        "Simpan URL"
                      )}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-400">
                    Disimpan aman di browser Anda (localStorage). Proxy server
                    hanya mengizinkan URL{" "}
                    <code className="rounded bg-zinc-800 px-1 py-0.5 text-[10px] text-zinc-200">
                      https://script.google.com/macros/s/
                    </code>
                    .
                  </p>
                </div>
              </form>

              <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-4 space-y-3">
                <h3 className="text-xs font-semibold text-zinc-100">
                  Panduan Deploy Google Apps Script (4 Langkah)
                </h3>
                <ol className="list-inside list-decimal space-y-1.5 text-xs text-zinc-300">
                  <li>
                    Buka Google Sheets baru, lalu pilih menu{" "}
                    <strong className="text-zinc-100">
                      Extensions &rarr; Apps Script
                    </strong>
                    .
                  </li>
                  <li>
                    Hapus kode default di{" "}
                    <code className="rounded bg-zinc-800 px-1 py-0.5 text-[11px] text-zinc-200">
                      Code.gs
                    </code>{" "}
                    dan tempel seluruh kode di bawah ini, lalu simpan (Ctrl+S).
                  </li>
                  <li>
                    Klik{" "}
                    <strong className="text-zinc-100">
                      Deploy &rarr; New deployment &rarr; Web app
                    </strong>
                    . Set{" "}
                    <strong className="text-zinc-100">Execute as: Me</strong>{" "}
                    dan{" "}
                    <strong className="text-zinc-100">
                      Who has access: Anyone
                    </strong>
                    .
                  </li>
                  <li>
                    Salin URL Web App yang dihasilkan, tempel ke kolom di atas,
                    lalu klik <strong className="text-zinc-100">Simpan URL</strong>
                    . Sheet <code className="rounded bg-zinc-800 px-1 text-zinc-200">Teknisi</code>{" "}
                    dan{" "}
                    <code className="rounded bg-zinc-800 px-1 text-zinc-200">
                      Sekolah_Kemendikbud
                    </code>{" "}
                    akan dibuat otomatis.
                  </li>
                </ol>
              </div>

              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950">
                <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5">
                  <span className="font-mono text-[11px] font-medium text-zinc-300">
                    google-apps-script/Code.gs
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Salin Kode Apps Script
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-72 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-zinc-200">
                  <code>{APPS_SCRIPT_CODE_GS}</code>
                </pre>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
