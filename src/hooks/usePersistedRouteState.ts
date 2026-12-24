"use client";

import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";
import type {
  AppPersistedState,
  GeoPoint,
  SchoolDestination,
} from "@/types/maps";

export const STORAGE_KEY = "maps_teknisi_sekolah_v1";

export const GeoPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().max(400).optional(),
});

export const TechnicianHomeSchema = z.object({
  technicianName: z.string().max(100),
  location: GeoPointSchema.nullable(),
  updatedAt: z.string(),
});

export const SchoolDestinationSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().positive(),
  name: z.string().trim().min(1).max(120),
  location: GeoPointSchema,
  createdAt: z.string(),
});

export const AppPersistedStateSchema = z.object({
  version: z.literal(1),
  home: TechnicianHomeSchema,
  schools: z.array(SchoolDestinationSchema),
});

const DEFAULT_STATE: AppPersistedState = {
  version: 1,
  home: {
    technicianName: "",
    location: null,
    updatedAt: "1970-01-01T00:00:00.000Z",
  },
  schools: [],
};

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `school-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function reindexSchools(schools: SchoolDestination[]): SchoolDestination[] {
  return schools.map((school, idx) => ({
    ...school,
    order: idx + 1,
  }));
}

let cachedRaw: string | null | undefined = undefined;
let cachedSnapshot: AppPersistedState = DEFAULT_STATE;
const listeners = new Set<() => void>();

function readSnapshotFromStorage(): AppPersistedState {
  if (typeof window === "undefined") {
    return DEFAULT_STATE;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedSnapshot;
    }
    cachedRaw = raw;

    if (!raw) {
      cachedSnapshot = DEFAULT_STATE;
      return cachedSnapshot;
    }

    const parsedJson: unknown = JSON.parse(raw);
    const validated = AppPersistedStateSchema.safeParse(parsedJson);
    if (validated.success) {
      cachedSnapshot = {
        ...validated.data,
        schools: reindexSchools(validated.data.schools),
      };
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
      cachedRaw = null;
      cachedSnapshot = DEFAULT_STATE;
    }
  } catch {
    cachedSnapshot = DEFAULT_STATE;
  }

  return cachedSnapshot;
}

function writeSnapshotToStorage(nextState: AppPersistedState) {
  const serialized = JSON.stringify(nextState);
  cachedRaw = serialized;
  cachedSnapshot = nextState;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Abaikan jika kuota storage penuh atau mode privat memblokir penulisan
    }
  }

  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      cachedRaw = undefined;
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function subscribeHydration() {
  return () => {};
}

export function usePersistedRouteState() {
  const state = useSyncExternalStore(
    subscribe,
    readSnapshotFromStorage,
    () => DEFAULT_STATE
  );
  const isHydrated = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false
  );

  const updateState = useCallback(
    (updater: (prev: AppPersistedState) => AppPersistedState) => {
      const current = readSnapshotFromStorage();
      const next = updater(current);
      writeSnapshotToStorage(next);
    },
    []
  );

  const updateTechnicianName = useCallback(
    (name: string) => {
      updateState((prev) => ({
        ...prev,
        home: {
          ...prev.home,
          technicianName: name.slice(0, 100),
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    [updateState]
  );

  const updateHomeLocation = useCallback(
    (location: GeoPoint | null) => {
      updateState((prev) => ({
        ...prev,
        home: {
          ...prev.home,
          location,
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    [updateState]
  );

  const addSchool = useCallback(
    (name: string, location: GeoPoint) => {
      const trimmedName = name.trim().slice(0, 120);
      if (!trimmedName) {
        return;
      }
      updateState((prev) => {
        const nextSchool: SchoolDestination = {
          id: generateId(),
          order: prev.schools.length + 1,
          name: trimmedName,
          location,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          schools: [...prev.schools, nextSchool],
        };
      });
    },
    [updateState]
  );

  const updateSchool = useCallback(
    (id: string, patch: { name?: string; location?: GeoPoint }) => {
      updateState((prev) => ({
        ...prev,
        schools: prev.schools.map((school) =>
          school.id === id
            ? {
                ...school,
                name:
                  patch.name !== undefined
                    ? patch.name.trim().slice(0, 120)
                    : school.name,
                location: patch.location ?? school.location,
              }
            : school
        ),
      }));
    },
    [updateState]
  );

  const deleteSchool = useCallback(
    (id: string) => {
      updateState((prev) => ({
        ...prev,
        schools: reindexSchools(prev.schools.filter((s) => s.id !== id)),
      }));
    },
    [updateState]
  );

  const moveSchool = useCallback(
    (id: string, direction: "up" | "down") => {
      updateState((prev) => {
        const index = prev.schools.findIndex((s) => s.id === id);
        if (index === -1) {
          return prev;
        }
        const targetIndex = direction === "up" ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= prev.schools.length) {
          return prev;
        }
        const copy = [...prev.schools];
        const [moved] = copy.splice(index, 1);
        copy.splice(targetIndex, 0, moved);
        return {
          ...prev,
          schools: reindexSchools(copy),
        };
      });
    },
    [updateState]
  );

  const loadSampleData = useCallback(() => {
    const now = new Date().toISOString();
    writeSnapshotToStorage({
      version: 1,
      home: {
        technicianName: "Budi Santoso",
        location: {
          lat: -6.208763,
          lng: 106.845599,
          address: "Menteng, Jakarta Pusat, DKI Jakarta",
        },
        updatedAt: now,
      },
      schools: [
        {
          id: generateId(),
          order: 1,
          name: "SMAN 1 Jakarta",
          location: {
            lat: -6.171489,
            lng: 106.835963,
            address: "Jl. Budi Utomo No.7, Sawah Besar, Jakarta Pusat",
          },
          createdAt: now,
        },
        {
          id: generateId(),
          order: 2,
          name: "SMKN 26 Jakarta",
          location: {
            lat: -6.192488,
            lng: 106.885651,
            address: "Jl. Balai Pustaka Baru I, Rawamangun, Jakarta Timur",
          },
          createdAt: now,
        },
        {
          id: generateId(),
          order: 3,
          name: "SMAN 8 Jakarta",
          location: {
            lat: -6.224495,
            lng: 106.854325,
            address: "Jl. Taman Bukit Duri, Tebet, Jakarta Selatan",
          },
          createdAt: now,
        },
      ],
    });
  }, []);

  const clearAll = useCallback(() => {
    cachedRaw = null;
    cachedSnapshot = DEFAULT_STATE;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Abaikan error storage
      }
    }
    listeners.forEach((listener) => listener());
  }, []);

  return {
    state,
    isHydrated,
    updateTechnicianName,
    updateHomeLocation,
    addSchool,
    updateSchool,
    deleteSchool,
    moveSchool,
    loadSampleData,
    clearAll,
  };
}
