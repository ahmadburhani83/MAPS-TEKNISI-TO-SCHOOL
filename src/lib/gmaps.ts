import type { GeoPoint, GoogleMapsBatch, SchoolDestination } from "@/types/maps";

const MAX_STOPS_PER_BATCH = 10; // 9 waypoints + 1 final destination

export function buildSingleGoogleMapsUrl(
  home: GeoPoint,
  school: GeoPoint
): string {
  const origin = `${home.lat},${home.lng}`;
  const destination = `${school.lat},${school.lng}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    origin
  )}&destination=${encodeURIComponent(destination)}&travelmode=driving`;
}

export function buildWazeUrl(destination: GeoPoint): string {
  return `https://waze.com/ul?ll=${destination.lat},${destination.lng}&navigate=yes`;
}

export function buildMultiStopGoogleMapsBatches(
  home: GeoPoint,
  schools: SchoolDestination[]
): GoogleMapsBatch[] {
  if (schools.length === 0) {
    return [];
  }

  const batches: GoogleMapsBatch[] = [];

  for (let i = 0; i < schools.length; i += MAX_STOPS_PER_BATCH) {
    const chunk = schools.slice(i, i + MAX_STOPS_PER_BATCH);
    const startOrder = chunk[0].order;
    const endOrder = chunk[chunk.length - 1].order;
    const batchIndex = Math.floor(i / MAX_STOPS_PER_BATCH) + 1;

    const label =
      chunk.length === 1
        ? `Sekolah ${startOrder}`
        : `Sekolah ${startOrder}–${endOrder}`;

    let url: string;
    if (chunk.length === 1) {
      url = buildSingleGoogleMapsUrl(home, chunk[0].location);
    } else {
      const origin = `${home.lat},${home.lng}`;
      const lastSchool = chunk[chunk.length - 1];
      const destination = `${lastSchool.location.lat},${lastSchool.location.lng}`;
      const waypoints = chunk
        .slice(0, -1)
        .map((s) => `${s.location.lat},${s.location.lng}`)
        .join("|");

      url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
        origin
      )}&destination=${encodeURIComponent(
        destination
      )}&waypoints=${encodeURIComponent(waypoints)}&travelmode=driving`;
    }

    batches.push({
      batchIndex,
      label,
      url,
      startOrder,
      endOrder,
      count: chunk.length,
    });
  }

  return batches;
}
