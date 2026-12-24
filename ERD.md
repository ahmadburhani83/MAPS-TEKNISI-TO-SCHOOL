# ERD — Maps Teknisi ke Sekolah

**Storage Model:** Client-Side Browser `localStorage` (Zero-Database Architecture)  
**Key Namespace:** `maps_teknisi_sekolah_v1`  
**Compliance:** UU PDP No. 27/2022 & GDPR Art. 17 (Right to Erasure via `/delete-account`)

---

## 1. Entity-Relationship Diagram (Client-Side State Model)

```mermaid
erDiagram
    APP_PERSISTED_STATE ||--|| TECHNICIAN_HOME : contains
    APP_PERSISTED_STATE ||--o{ SCHOOL_DESTINATION : manages
    TECHNICIAN_HOME ||--o{ ROUTE_METRICS : origin_for
    SCHOOL_DESTINATION ||--|| ROUTE_METRICS : destination_for

    APP_PERSISTED_STATE {
        number version "Schema version (1)"
        string lastSyncedAt "ISO-8601 timestamp"
    }

    TECHNICIAN_HOME {
        string technicianName "Min 2, Max 100 chars"
        number lat "Latitude (-90..90)"
        number lng "Longitude (-180..180)"
        string address "Optional resolved address"
        string updatedAt "ISO-8601 timestamp"
    }

    SCHOOL_DESTINATION {
        string id PK "UUID v4"
        number order "1-based display sequence"
        string name "School name (2..120 chars)"
        number lat "Latitude (-90..90)"
        number lng "Longitude (-180..180)"
        string address "Optional resolved address"
        string createdAt "ISO-8601 timestamp"
    }

    ROUTE_METRICS {
        string schoolId FK "References SCHOOL_DESTINATION.id"
        number distanceKm "Driving distance in km (derived)"
        number durationMinutes "Estimated travel time in mins (derived)"
        string source "osrm | haversine-fallback"
        json geometry "Polyline [[lat, lng], ...] (ephemeral)"
    }
```

---

## 2. Storage & Persistence Specification

Aplikasi tidak menggunakan PostgreSQL atau database eksternal agar siap langsung di-deploy ke Vercel tanpa provisioning database.

| Entity | Persistence | Storage Location | Lifecycle |
| :--- | :--- | :--- | :--- |
| `AppPersistedState` | Persistent | `window.localStorage["maps_teknisi_sekolah_v1"]` | Bertahan antar refresh/sesi browser hingga dihapus user via Reset atau `/delete-account`. |
| `TechnicianHome` | Persistent | Embedded in `AppPersistedState.home` | Terupdate setiap kali nama atau koordinat rumah diubah. |
| `SchoolDestination[]` | Persistent | Embedded in `AppPersistedState.schools` | Terupdate saat tambah, hapus, atau reorder sekolah. |
| `RouteMetrics[]` | Ephemeral (Memory) | React State / Client Cache (`Map<string, RouteMetrics>`) | Dihitung ulang otomatis dari OSRM/Haversine saat halaman dimuat atau koordinat berubah. |

---

## 3. Canonical JSON & Zod Validation Schema

```typescript
import { z } from "zod";

export const GeoPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().max(300).optional(),
});

export const TechnicianHomeSchema = z.object({
  technicianName: z.string().trim().min(2).max(100),
  location: GeoPointSchema.nullable(),
  updatedAt: z.string().datetime(),
});

export const SchoolDestinationSchema = z.object({
  id: z.string().uuid(),
  order: z.number().int().positive(),
  name: z.string().trim().min(2).max(120),
  location: GeoPointSchema,
  createdAt: z.string().datetime(),
});

export const AppPersistedStateSchema = z.object({
  version: z.literal(1),
  home: TechnicianHomeSchema,
  schools: z.array(SchoolDestinationSchema),
});
```

### Example `localStorage` Payload
```json
{
  "version": 1,
  "home": {
    "technicianName": "Budi Santoso",
    "location": {
      "lat": -6.208763,
      "lng": 106.845599,
      "address": "Jakarta Pusat, DKI Jakarta"
    },
    "updatedAt": "2026-12-23T01:30:00.000Z"
  },
  "schools": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "order": 1,
      "name": "SMAN 1 Jakarta",
      "location": {
        "lat": -6.171489,
        "lng": 106.835963,
        "address": "Jl. Budi Utomo No.7, Jakarta Pusat"
      },
      "createdAt": "2026-12-23T01:31:00.000Z"
    },
    {
      "id": "550e8400-e29b-41d4-a716-446655440002",
      "order": 2,
      "name": "SMKN 26 Jakarta",
      "location": {
        "lat": -6.192488,
        "lng": 106.885651,
        "address": "Jl. Balai Pustaka Baru I, Jakarta Timur"
      },
      "createdAt": "2026-12-23T01:32:00.000Z"
    }
  ]
}
```

---

## 4. Security, Isolation & Erasure Rules

1. **Tenant/User Isolation:** Data terisolasi secara native per origin/browser profile melalui mekanisme Same-Origin Policy `localStorage`. Tidak ada Row Level Security (RLS) database karena tidak ada server-side database.
2. **Corrupt State Guard:** Saat aplikasi membaca `localStorage`, payload selalu divalidasi dengan `AppPersistedStateSchema.safeParse()`. Jika gagal/korup, state otomatis di-reset ke nilai default yang aman tanpa crash.
3. **Data Deletion Flow (`/delete-account`):**
   - Menghapus key `maps_teknisi_sekolah_v1` dari `window.localStorage` (dan `sessionStorage` jika ada).
   - Memanggil `POST /api/delete-data` untuk konfirmasi penghapusan stateless dan mencatat respons audit di UI.
