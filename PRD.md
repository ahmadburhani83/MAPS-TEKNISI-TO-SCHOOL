# PRD — Maps Teknisi ke Sekolah

**Version:** 1.0.0 | **Status:** Approved | **Language:** Bilingual (ID / EN)  
**Stack:** Next.js 16+ (App Router, React 19.2+, TypeScript, Tailwind CSS v4), Leaflet, OpenStreetMap, Nominatim, OSRM, Google Maps Deep Links, Browser `localStorage`.

---

## 1. Product Scope & Objective / Ruang Lingkup & Tujuan

Aplikasi web client-first untuk memetakan titik rumah teknisi dan daftar beberapa sekolah tujuan (>1), menghitung jarak tempuh berkendara (km) serta estimasi waktu tempuh (menit/jam) secara otomatis, menampilkan rute pada peta interaktif, dan menyediakan tautan langsung ke Google Maps (per-sekolah maupun rute multi-stop).

- **Zero-Backend Persistence:** Seluruh data teknisi dan sekolah disimpan di `localStorage` browser pengguna (siap deploy langsung ke Vercel tanpa setup database atau API key berbayar).
- **Zero-API-Key Map & Routing:** Menggunakan OpenStreetMap tiles, Nominatim Geocoding API, dan OSRM Public Routing/Table API dengan fallback Haversine offline.

---

## 2. Core Features & Acceptance Criteria / Fitur Utama & Kriteria Penerimaan

### F1 — Technician Home Location Input / Input Lokasi Rumah Teknisi
- **User Story:** Sebagai teknisi/koordinator, saya ingin memasukkan nama teknisi dan titik koordinat rumah dengan fleksibel agar titik awal rute akurat.
- **Input Methods:**
  1. **Search Address:** Pencarian alamat/tempat via Nominatim (`GET /search?format=json&q=...`), menampilkan dropdown hasil dengan koordinat.
  2. **Map Pin Pick:** Klik langsung pada peta Leaflet saat mode "Pilih Rumah di Peta" aktif.
  3. **Manual Coordinates:** Input `latitude` (`-90` s.d. `90`) dan `longitude` (`-180` s.d. `180`).
  4. **GPS Current Location:** Tombol "Gunakan Lokasi Saat Ini" via `navigator.geolocation.getCurrentPosition`.
- **Acceptance Criteria:**
  - Nama teknisi wajib diisi (`min 2 chars`, `max 100 chars`).
  - Koordinat rumah tervalidasi numerik dan langsung merender marker "Rumah Teknisi" pada peta.
  - Perubahan otomatis tersimpan ke `localStorage`.

### F2 — Multi-School Management (>1) / Manajemen Banyak Sekolah
- **User Story:** Sebagai teknisi, saya ingin menambahkan lebih dari satu sekolah tujuan beserta nama dan lokasinya agar semua kunjungan dapat dihitung sekaligus.
- **Input Methods:** Search Address (Nominatim), Map Pin Pick ("Pilih Sekolah di Peta"), atau Manual `lat`/`lng`.
- **Operations:** Tambah sekolah (`Add`), ubah urutan/prioritas kunjungan (`Move Up` / `Move Down`), hapus sekolah (`Delete`), dan reset daftar (`Clear`).
- **Acceptance Criteria:**
  - Mendukung penambahan tak terbatas secara praktis (target UI nyaman hingga 25 sekolah per sesi; Google Maps multi-stop mendukung hingga 9–10 waypoints per URL).
  - Setiap sekolah mendapat nomor urut dinamis (`1, 2, 3, ...`) yang sinkron antara daftar dan pin peta.
  - Sistem menampilkan peringatan informatif jika jumlah sekolah `< 2` (karena target utama adalah >1 sekolah), namun tetap menghitung rute tunggal jika baru 1 sekolah diinput.

### F3 — Automatic Distance & Travel Time Calculation / Kalkulasi Jarak & Waktu Tempuh Otomatis
- **User Story:** Sebagai teknisi, saya ingin melihat jarak berkendara (km) dan estimasi waktu tempuh (menit/jam) dari rumah ke masing-masing sekolah secara otomatis.
- **Calculation Pipeline:**
  1. **Primary (OSRM Route API):** Mengambil jarak berkendara aktual (`distance` dalam meter -> `km`), durasi (`duration` dalam detik -> menit/jam), dan geometri polyline (`geojson`) dari rumah ke setiap sekolah.
  2. **Fallback (Haversine + Estimasi Kecepatan):** Jika OSRM offline, timeout (>5000ms), atau rate-limited (HTTP 429/5xx), sistem otomatis menghitung jarak garis lurus Haversine × faktor koreksi jalan (`1.3x`) dengan kecepatan rata-rata `35 km/jam`, dan menandai badge status `"Estimasi Offline"`.
- **Acceptance Criteria:**
  - Kalkulasi terpicu otomatis saat lokasi rumah atau daftar sekolah berubah (debounced `400ms`).
  - Menampilkan total akumulasi jarak & estimasi waktu kunjungan, serta rincian per sekolah.

### F4 — Interactive Map Visualization / Visualisasi Peta Interaktif
- **User Story:** Sebagai teknisi, saya ingin melihat peta interaktif yang menampilkan rumah, sekolah bernomor, dan garis rute jalan.
- **Acceptance Criteria:**
  - Marker khusus untuk **Rumah Teknisi** (ikon rumah/pin kontras) dan **Sekolah** (pin bernomor urut `1..N`).
  - Polyline rute berkendara dari rumah ke setiap sekolah dengan warna berbeda atau highlight saat item sekolah di-hover/diklik.
  - Auto-fit bounds (`map.fitBounds`) agar seluruh marker terlihat proporsional.
  - Popup informatif pada setiap marker (Nama, Alamat/Koordinat, Jarak, Estimasi Waktu, tombol "Buka di Google Maps").

### F5 — Direct Google Maps Deep Links / Tautan Langsung "Buka di Google Maps"
- **User Story:** Sebagai teknisi lapangan, saya ingin membuka navigasi langsung di aplikasi Google Maps dari browser HP/desktop.
- **Link Formats:**
  1. **Per-School (Single Destination):**  
     `https://www.google.com/maps/dir/?api=1&origin={homeLat},{homeLng}&destination={schoolLat},{schoolLng}&travelmode=driving`
  2. **All Schools (Multi-Stop Route):**  
     `https://www.google.com/maps/dir/?api=1&origin={homeLat},{homeLng}&destination={lastSchoolLat},{lastSchoolLng}&waypoints={s1Lat},{s1Lng}|{s2Lat},{s2Lng}...&travelmode=driving`
- **Acceptance Criteria:**
  - Tombol `"Buka di Google Maps"` tersedia di setiap kartu sekolah dan di header ringkasan rute.
  - Jika sekolah > 10 (batas URL waypoints Google Maps gratis = 9 waypoints + 1 destination = 10 sekolah), tampilkan catatan/split batch otomatis (`Batch 1: Sekolah 1-10`, dst.).

### F6 — Legal & Privacy Trio / Kepatuhan Privasi & Legal (UU PDP & GDPR)
- **Routes:**
  - `/privacy` — Kebijakan Privasi (menjelaskan penggunaan `localStorage`, geolocation browser, serta pemrosesan koordinat ke Nominatim & OSRM tanpa penyimpanan server).
  - `/terms` — Syarat & Ketentuan (disclaimer akurasi estimasi rute OSRM/OSM dan batas tanggung jawab).
  - `/delete-account` — Halaman Hapus Data Pengguna (tombol konfirmasi untuk membersihkan seluruh `localStorage` aplikasi dan memanggil `POST /api/delete-data` sebagai audit-compliant deletion confirmation endpoint).

---

## 3. Data & API Contracts / Kontrak Data & API

### TypeScript Domain Contracts
```typescript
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
```

### Internal API Route Contract
- **`POST /api/delete-data`**
  - **Request Body:** `{ "confirm": true, "scope": "all-local-data" }`
  - **Response `200 OK`:**
    ```json
    {
      "status": "deleted",
      "clearedAt": "2026-12-23T01:35:00.000Z",
      "message": "Server holds no persistent user PII; client localStorage purge confirmed."
    }
    ```

### External Free API Contracts
- **Nominatim Search:** `GET https://nominatim.openstreetmap.org/search?format=jsonv2&q={query}&limit=5&countrycodes=id`
- **Nominatim Reverse:** `GET https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat={lat}&lon={lng}`
- **OSRM Route:** `GET https://router.osrm.org/route/v1/driving/{homeLng},{homeLat};{schoolLng},{schoolLat}?overview=full&geometries=geojson` (atau `router.project-osrm.org`)

---

## 4. Non-Functional Requirements (NFR) Budgets

| Metric / Aspect | Target Budget | Verification / Enforcement |
| :--- | :--- | :--- |
| **LCP (Largest Contentful Paint)** | `< 2.0s` on 4G | SSR shell + dynamic client import (`ssr: false`) for Leaflet |
| **INP (Interaction to Next Paint)** | `< 100ms` | Debounced geocoding (`500ms`) & routing (`400ms`) |
| **CLS (Cumulative Layout Shift)** | `< 0.05` | Fixed-height map container (`min-h-[420px]`) & skeleton loaders |
| **OSRM Timeout & Resilience** | `5000ms` max per request | `AbortController` + automatic Haversine fallback |
| **Nominatim Rate Limit** | Max `1 req/sec` | Client-side debounce `500ms` + in-memory query cache |
| **Accessibility (WCAG 2.2 AA)** | Contrast `>= 4.5:1`, keyboard nav | Focus rings, `aria-label` on map mode buttons & inputs |
| **Security & Privacy** | Zero PII on server | Strict input validation (Zod), `localStorage` only, `/privacy`, `/terms`, `/delete-account` |
