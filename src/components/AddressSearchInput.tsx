"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, MapPin, School, Search, SlidersHorizontal, X } from "lucide-react";
import type { GeoPoint } from "@/types/maps";
import { isValidCoordinate } from "@/lib/geo";
import type { PlaceSearchItem } from "@/app/api/places/search/route";

interface AddressSearchInputProps {
  label?: string;
  placeholder?: string;
  onSelect: (point: GeoPoint) => void;
  onSelectSchoolName?: (name: string) => void;
  searchMode?: "address" | "school";
  selectedPoint?: GeoPoint | null;
  disabled?: boolean;
}

export function AddressSearchInput({
  label,
  placeholder = "Cari alamat atau nama lokasi...",
  onSelect,
  onSelectSchoolName,
  searchMode = "address",
  selectedPoint,
  disabled = false,
}: AddressSearchInputProps) {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [manualMode, setManualMode] = useState(false);
  const [manualLat, setManualLat] = useState(
    selectedPoint ? selectedPoint.lat.toFixed(6) : ""
  );
  const [manualLng, setManualLng] = useState(
    selectedPoint ? selectedPoint.lng.toFixed(6) : ""
  );
  const [manualError, setManualError] = useState<string | null>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (manualMode || trimmed.length < 3) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams({
          q: trimmed,
          mode: searchMode,
        });
        const response = await fetch(`/api/places/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error("Gagal mencari lokasi");
        }
        const data = (await response.json()) as {
          ok?: boolean;
          results?: PlaceSearchItem[];
        };
        setResults(Array.isArray(data.results) ? data.results : []);
        setIsOpen(true);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setSearchError("Gagal menghubungi layanan pencarian alamat.");
        setResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, manualMode, searchMode]);

  function handleSelectResult(item: PlaceSearchItem) {
    onSelect({
      lat: item.lat,
      lng: item.lng,
      address: item.displayName,
    });
    if (searchMode === "school") {
      onSelectSchoolName?.(item.title);
    }
    setQuery(item.displayName);
    setIsOpen(false);
  }

  function handleApplyManualCoords() {
    const lat = Number.parseFloat(manualLat.replace(",", "."));
    const lng = Number.parseFloat(manualLng.replace(",", "."));
    if (!isValidCoordinate(lat, lng)) {
      setManualError(
        "Koordinat tidak valid. Latitude harus -90..90 dan Longitude -180..180."
      );
      return;
    }
    setManualError(null);
    onSelect({
      lat,
      lng,
      address: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
    });
  }

  return (
    <div ref={containerRef} className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        {label ? (
          <label
            htmlFor={inputId}
            className="text-xs font-medium text-zinc-300"
          >
            {label}
          </label>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => {
            setManualMode((prev) => {
              const next = !prev;
              if (next && selectedPoint) {
                setManualLat(selectedPoint.lat.toFixed(6));
                setManualLng(selectedPoint.lng.toFixed(6));
              }
              return next;
            });
            setIsOpen(false);
            setManualError(null);
            setSearchError(null);
          }}
          disabled={disabled}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 disabled:opacity-50"
        >
          <SlidersHorizontal className="h-3 w-3" />
          {manualMode ? "Cari Alamat" : "Input Lat/Lng"}
        </button>
      </div>

      {!manualMode ? (
        <div className="relative">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-zinc-400" />
            <input
              id={inputId}
              type="text"
              value={query}
              onChange={(e) => {
                const nextQuery = e.target.value;
                setQuery(nextQuery);
                if (nextQuery.trim().length >= 3) {
                  setIsOpen(true);
                } else {
                  setResults([]);
                  setIsSearching(false);
                  setSearchError(null);
                  setIsOpen(false);
                }
              }}
              onFocus={() => {
                if (results.length > 0) {
                  setIsOpen(true);
                }
              }}
              placeholder={placeholder}
              disabled={disabled}
              autoComplete="off"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-2 pr-9 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500 transition-colors hover:border-zinc-600 focus:border-zinc-400 focus:outline-none disabled:cursor-not-allowed disabled:bg-zinc-900"
            />
            {isSearching ? (
              <Loader2 className="absolute right-3 h-4 w-4 animate-spin text-zinc-400" />
            ) : query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setResults([]);
                  setIsOpen(false);
                }}
                aria-label="Bersihkan pencarian"
                className="absolute right-2.5 rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          {searchError ? (
            <p className="mt-1 text-xs text-rose-400">{searchError}</p>
          ) : null}

          {isOpen && (results.length > 0 || (!isSearching && query.trim().length >= 3)) ? (
            <div className="absolute z-30 mt-1.5 max-h-60 w-full overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-xl">
              {results.length === 0 ? (
                <div className="px-3 py-2.5 text-xs text-zinc-400">
                  Lokasi tidak ditemukan. Coba kata kunci lain atau gunakan
                  input Lat/Lng manual.
                </div>
              ) : (
                <ul role="listbox" className="divide-y divide-zinc-800">
                  {results.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectResult(item)}
                        className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-zinc-800 focus-visible:bg-zinc-800 focus-visible:outline-none"
                      >
                        {item.source === "kemendikbud" ? (
                          <School className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                        ) : (
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-zinc-100">
                              {item.title}
                            </p>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                item.source === "kemendikbud"
                                  ? "bg-sky-950/80 text-sky-300"
                                  : item.source === "region-fallback"
                                  ? "bg-amber-950/80 text-amber-300"
                                  : "bg-zinc-800 text-zinc-300"
                              }`}
                            >
                              {item.source === "kemendikbud"
                                ? "Sekolah"
                                : item.source === "region-fallback"
                                ? "Wilayah"
                                : "Peta"}
                            </span>
                          </div>
                          {item.subtitle ? (
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-400">
                              {item.subtitle}
                            </p>
                          ) : null}
                          <p className="mt-0.5 font-mono text-[10px] text-zinc-500 tabular-nums">
                            {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
                          </p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Latitude (-90..90)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                placeholder="-6.208763"
                disabled={disabled}
                className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 tabular-nums focus:border-zinc-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Longitude (-180..180)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={manualLng}
                onChange={(e) => setManualLng(e.target.value)}
                placeholder="106.845599"
                disabled={disabled}
                className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 tabular-nums focus:border-zinc-400 focus:outline-none"
              />
            </div>
          </div>
          {manualError ? (
            <p className="mt-1.5 text-[11px] text-rose-400">{manualError}</p>
          ) : null}
          <button
            type="button"
            onClick={handleApplyManualCoords}
            disabled={disabled}
            className="mt-2 w-full rounded-md border border-zinc-100 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white disabled:opacity-50"
          >
            Terapkan Koordinat
          </button>
        </div>
      )}
    </div>
  );
}
