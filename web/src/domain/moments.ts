import { hasLoc, km } from "./geo";
import { guessLabel, momentHoliday } from "./labels";
import type { LatLon, Moment, Photo } from "./types";

const GAP_MS = 2 * 3600_000; // nytt ögonblick efter två timmar utan bilder
const MOVE_KM = 5; // ... eller om man förflyttat sig

/** Delar upp årets bilder och videor i ögonblick. */
export function buildMoments(photos: Photo[], home: LatLon | null): Moment[] {
  const sorted = [...photos].sort((a, b) => a.date.getTime() - b.date.getTime());
  const groups: Photo[][] = [];
  for (const p of sorted) {
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    const moved = last && hasLoc(p) && hasLoc(last) && km(p, last) > MOVE_KM;
    if (last && p.date.getTime() - last.date.getTime() < GAP_MS && !moved) g.push(p);
    else groups.push([p]);
  }
  return groups.map((g) => toMoment(g, home));
}

function toMoment(photos: Photo[], home: LatLon | null): Moment {
  const located = photos.find(hasLoc);
  const dist = home && located && hasLoc(located) ? km(home, located) : 0;
  // Omslaget är helst en stillbild: stillbilder ur videor blir ofta suddiga.
  const stills = photos.filter((p) => !p.video);
  const best = (stills.length ? stills : photos).reduce((a, b) => (b.score > a.score ? b : a));
  const top = [...photos].sort((a, b) => b.score - a.score).slice(0, 3);
  const quality = top.reduce((s, p) => s + p.score, 0) / top.length;
  const favs = photos.filter((p) => p.fav).length;
  return {
    // Första stillbildens id, så att urval sparade innan videor kom med håller.
    id: (stills[0] ?? photos[0]).id,
    photos,
    start: photos[0].date,
    end: photos[photos.length - 1].date,
    month: photos[0].date.getMonth(),
    place: mostCommon(photos.map((p) => p.place).filter(Boolean)) ?? "",
    km: dist,
    best,
    label: guessLabel(photos),
    holiday: momentHoliday(photos),
    score: Math.sqrt(photos.length) * (1 + Math.min(dist, 600) / 150) + favs * 2 + quality * 2,
  };
}

/** Ögonblick som är värda att visa i översikten. */
export const isNotable = (m: Moment) => m.photos.length >= 3 || m.photos.some((p) => p.fav);

/** Förslag: årets bästa ögonblick, minst ett per månad om det finns. */
export function suggest(moments: Moment[], max = 24): string[] {
  const ranked = moments.filter(isNotable).sort((a, b) => b.score - a.score);
  const picked = new Set<Moment>();
  for (let m = 0; m < 12; m++) {
    const best = ranked.find((x) => x.month === m);
    if (best) picked.add(best);
  }
  for (const m of ranked) {
    if (picked.size >= max) break;
    picked.add(m);
  }
  return [...picked].sort((a, b) => a.start.getTime() - b.start.getTime()).map((m) => m.id);
}

function mostCommon(xs: string[]): string | undefined {
  const c = new Map<string, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  let best: string | undefined;
  for (const [k, v] of c) if (best === undefined || v > (c.get(best) ?? 0)) best = k;
  return best;
}

export function describe(m: Moment): string {
  const n = `${m.photos.length} ${m.photos.length === 1 ? "bild" : "bilder"}`;
  if (m.label) return `${m.label}, ${n}`;
  if (m.place) return `${n} i ${m.place}`;
  return m.km > 50 ? `${n}, ${Math.round(m.km).toLocaleString("sv-SE")} km hemifrån` : n;
}
