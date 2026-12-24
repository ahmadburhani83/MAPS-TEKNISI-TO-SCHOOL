e# DOCUMENTATION — Maps Teknisi ke Sekolah

**Architecture:** Client-First Next.js 16+ App Router Application  
**Deployment Target:** GitHub + Vercel (Zero-Config, No Database Required)

---

## 1. System Topology / Topologi Sistem

```mermaid
flowchart LR
    U["User Browser (React 19.2+ UI)"] -->|Read / Write| LS[("Browser localStorage")]
    U -->|Geocode Query| NOM["Nominatim OSM API (Free)"]
    U -->|Driving Route & ETA| OSRM["OSRM Public API (Free)"]
    OSRM -.->|Timeout / Error Fallback| HAV["Haversine Local Calculator"]
    U -->|Deep Link Navigation| GMAPS["Google Maps Web / App"]
    U -->|Data Erasure Audit| API["Next.js Route: POST /api/delete-data"]
```

---

## 2. Directory Layout / Struktur Direktori

```text
MAPS-TEKNISI-TO-SCHOOL/
├── PRD.md                          # Product Requirements & API/NFR Contracts
├── ERD.md                          # Client-Side Entity Schema & Validation
├── DOCUMENTATION.md                # System Architecture & Operations Guide
├── package.json                    # Next.js 16+, React 19.2+, Leaflet, Zod, Lucide
├── next.config.ts                  # Next.js 16+ configuration
├── tsconfig.json                   # Strict TypeScript config
├── src/
│   ├── app/
│   │   ├── globals.css             # Tailwind CSS v4 (@import "tailwindcss";) + Leaflet CSS
│   │   ├── layout.tsx              # Root layout, metadata, header & legal footer
│   │   ├── page.tsx                # Main workspace (Technician Home + Schools + Map + Summary)
│   │   ├── privacy/
│   │   │   └── page.tsx            # Kebijakan Privasi (UU PDP & GDPR)
│   │   ├── terms/
│   │   │   └── page.tsx            # Syarat & Ketentuan
│   │   ├── delete-account/
│   │   │   └── page.tsx            # Alur Hapus Data Pengguna
│   │   └── api/
│   │       └── delete-data/
│   │           └── route.ts        # POST /api/delete-data confirmation endpoint
│   ├── components/
│   │   ├── map/
│   │   │   ├── InteractiveMap.tsx  # Leaflet map client component (ssr: false wrapper)
│   │   │   └── MapClientWrapper.tsx
│   │   ├── forms/
│   │   │   ├── LocationPicker.tsx  # Reusable Search (Nominatim) + Map Pick + Manual Lat/Lng + GPS
│   │   │   ├── HomeForm.tsx        # Technician name & home location panel
│   │   │   └── SchoolListPanel.tsx # Multi-school CRUD, reorder, and per-school metrics
│   │   ├── summary/
│   │   │   └── RouteSummaryBar.tsx # Total distance/time + "Buka di Google Maps" (Multi-stop)
│   │   └── layout/
│   │       └── Footer.tsx          # Links to /privacy, /terms, /delete-account
│   ├── lib/
│   │   ├── types.ts                # Core TypeScript interfaces & Zod schemas
│   │   ├── storage.ts              # Safe localStorage read/write/clear helpers
│   │   ├── geocoding.ts            # Nominatim search & reverse geocode with debounce/cache
│   │   ├── routing.ts              # OSRM route fetcher + Haversine fallback calculator
│   │   └── google-maps.ts          # Single-destination & multi-stop URL builders
│   └── hooks/
│       └── useTechnicianRoutes.ts  # Orchestrates persisted state & async route calculation
└── public/                         # Static assets / icons
```

---

## 3. Component & Service Boundaries

| Module | Responsibility | External Dependencies |
| :--- | :--- | :--- |
| `lib/storage.ts` | Membaca, memvalidasi (Zod), menyimpan, dan menghapus state di `localStorage`. | `window.localStorage`, `zod` |
| `lib/geocoding.ts` | Mencari alamat ke koordinat (`searchAddress`) dan koordinat ke alamat (`reverseGeocode`). | Nominatim OSM API |
| `lib/routing.ts` | Menghitung jarak berkendara (km), durasi (menit), dan polyline GeoJSON via OSRM. Otomatis fallback ke Haversine jika OSRM gagal/timeout. | OSRM Public API |
| `lib/google-maps.ts` | Membentuk URL `https://www.google.com/maps/dir/?api=1&...` untuk 1 sekolah maupun multi-stop (memecah batch per 10 tujuan jika >10 sekolah). | Google Maps URL Scheme |
| `components/map/InteractiveMap.tsx` | Merender peta OpenStreetMap, marker rumah, marker sekolah bernomor `1..N`, polyline rute, dan menangani event klik peta saat mode pick aktif. | `leaflet`, `react-leaflet` |

---

## 4. External API Integration Notes

1. **Nominatim Usage Policy:**
   - Wajib menyertakan debounce (`>= 500ms`) pada input pencarian dan meng-cache hasil query identik di memori agar tidak melebihi batas 1 request/detik.
2. **OSRM Public Demo Server (`router.project-osrm.org`):**
   - Digunakan untuk profil `driving` (`overview=full&geometries=geojson`).
   - Dilengkapi `AbortController` timeout `5000ms`. Jika gagal/rate-limited, `routing.ts` langsung mengembalikan hasil Haversine (`distanceKm * 1.3`, asumsi `35 km/jam`) dengan `source: "haversine-fallback"`.
3. **Google Maps Deep Links:**
   - Tidak memerlukan API Key. Membuka tab baru (`target="_blank" rel="noopener noreferrer"`) ke `https://www.google.com/maps/dir/?api=1`.

---

## 5. Local Development & Vercel Deployment

### Local Development
```bash
npm install
npm run dev
```
Aplikasi berjalan di `http://localhost:3000`. Tidak ada environment variable (`.env`) wajib untuk menjalankan fitur inti.

### Production Build Verification
```bash
npm run build
npm run start
```

### Vercel Deployment
1. Push repository ke GitHub.
2. Import project di dashboard Vercel (`Framework Preset: Next.js`).
3. Klik **Deploy** (tidak perlu konfigurasi database atau API key).
