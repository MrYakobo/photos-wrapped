import { parseLocal } from "./dates";
import { findHome } from "./geo";
import type { Library, RawLibrary } from "./types";

/** Gör om serverns data till appens modell. */
export function hydrate(raw: RawLibrary): Library {
  const photos = raw.photos
    .map((p) => ({ ...p, date: parseLocal(p.t) }))
    .filter((p) => !Number.isNaN(p.date.getTime()) && p.date.getFullYear() === raw.year)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return { year: raw.year, source: raw.source, screenshots: raw.screenshots, photos, home: findHome(photos) };
}
