import type { LatLon, Photo } from "./types";

/** Avstånd i km mellan två punkter. */
export function km(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

export const hasLoc = (p: Photo): p is Photo & LatLon => p.lat != null && p.lon != null;

/** Ruta på ungefär en kilometer, används för att räkna platser. */
export const cell = (p: LatLon) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

/** Hemma = den ruta där flest bilder tagits. */
export function findHome(photos: Photo[]): LatLon | null {
  const cells = new Map<string, LatLon[]>();
  for (const p of photos) {
    if (!hasLoc(p)) continue;
    const k = cell(p);
    const list = cells.get(k);
    if (list) list.push(p);
    else cells.set(k, [p]);
  }
  let best: LatLon[] | null = null;
  for (const list of cells.values()) if (!best || list.length > best.length) best = list;
  if (!best) return null;
  return {
    lat: best.reduce((s, p) => s + p.lat, 0) / best.length,
    lon: best.reduce((s, p) => s + p.lon, 0) / best.length,
  };
}
