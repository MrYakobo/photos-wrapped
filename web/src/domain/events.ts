import { dayKey, MONTHS } from "./dates";
import { hasLoc, km } from "./geo";
import { guessLabel, momentHoliday } from "./labels";
import type { Event, Moment, Photo } from "./types";

const H = 3_600_000;

function mostCommon(xs: string[]): string {
  const c = new Map<string, number>();
  xs.filter(Boolean).forEach((x) => c.set(x, (c.get(x) ?? 0) + 1));
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

function toEvent(ms: Moment[], id: string, everyday: boolean): Event {
  const photos: Photo[] = ms.flatMap((m) => m.photos);
  const stills = photos.filter((p) => !p.video);
  const best = (stills.length ? stills : photos).reduce((a, b) => (b.score > a.score ? b : a));
  return {
    id,
    moments: ms,
    photos,
    start: ms[0].start,
    end: ms[ms.length - 1].end,
    month: ms[0].month,
    place: mostCommon(ms.flatMap((m) => m.photos.map((p) => p.place))),
    km: Math.max(...ms.map((m) => m.km)),
    best,
    score: ms.reduce((s, m) => s + m.score, 0),
    label: everyday ? "" : guessLabel(photos),
    holiday: everyday ? "" : momentHoliday(photos),
    everyday,
    days: new Set(ms.map((m) => dayKey(m.start))).size,
  };
}

const where = (m: Moment) => m.photos.find(hasLoc);

/**
 * Delar in årets ögonblick i händelser. I regel är en dag en händelse; den delas bara om man
 * förflyttat sig mer än 30 km under dagen. Dagar i följd på samma ort borta från hemorten blir
 * en händelse (ett besök eller en resa).
 *
 * Det som inte sticker ut samlas i en "Vardag"-händelse per månad. En händelse sticker ut om den
 * har minst 8 bilder, en högtid eller namngiven plats, flera dagar, ligger mer än 30 km bort (med
 * minst tre bilder), eller har med någon som sällan är med (under 4 % av ögonblicken, t.ex. Curt).
 */
export function buildEvents(moments: Moment[]): Event[] {
  const sorted = [...moments].sort((a, b) => a.start.getTime() - b.start.getTime());
  const home = mostCommon(sorted.map((m) => m.place));
  const peopleCount = new Map<string, number>();
  sorted.forEach((m) => new Set(m.photos.flatMap((p) => p.people)).forEach((n) => peopleCount.set(n, (peopleCount.get(n) ?? 0) + 1)));
  const rare = (n: string) => (peopleCount.get(n) ?? 0) / sorted.length < 0.04;
  const away = (m: Moment) => !!m.place && m.place !== home;
  const near = (a: Moment, b: Moment) => {
    const pa = where(a), pb = where(b);
    return !pa || !pb || km(pa, pb) <= 30;
  };

  const runs: Moment[][] = [];
  for (const m of sorted) {
    const run = runs[runs.length - 1];
    const last = run?.[run.length - 1];
    const gap = last ? m.start.getTime() - last.end.getTime() : Infinity;
    const sameDay = last && dayKey(last.start) === dayKey(m.start) && near(last, m);
    const trip = last && gap < 30 * H && away(m) && m.place === last.place;
    if (sameDay || trip) run.push(m);
    else runs.push([m]);
  }
  // En kort avstickare (högst tre bilder) någon annanstans ska inte dela dagen, t.ex. en video
  // som någon annan skickat med sin egen plats. Är det samma dag och samma ort före och efter
  // slås delarna ihop, och avstickaren blir kvar för sig själv.
  for (let i = 1; i < runs.length - 1; i++) {
    const [before, odd, after] = [runs[i - 1], runs[i], runs[i + 1]];
    const a = before[before.length - 1], b = after[0];
    if (odd.flatMap((m) => m.photos).length <= 3 && dayKey(a.start) === dayKey(b.start) && near(a, b) && !odd.every((m) => near(a, m))) {
      runs.splice(i - 1, 3, [...before, ...after], odd);
    }
  }

  const events: Event[] = [];
  const everyday = new Map<number, Moment[]>();
  for (const run of runs) {
    const photos = run.flatMap((m) => m.photos);
    const special =
      photos.length >= 8 ||
      !!momentHoliday(photos) ||
      photos.some((p) => (p.venues ?? []).length > 0) ||
      new Set(run.map((m) => dayKey(m.start))).size > 1 ||
      (run.some((m) => m.km > 30) && photos.length >= 3) ||
      photos.some((p) => p.people.some(rare));
    // Händelsens id är dess första ögonblicks id, alltså id:t på en av bilderna; se reconcile.
    if (special) events.push(toEvent(run, run[0].id, false));
    else everyday.set(run[0].month, [...(everyday.get(run[0].month) ?? []), ...run]);
  }
  const year = sorted[0]?.start.getFullYear() ?? new Date().getFullYear();
  for (const [month, ms] of everyday) {
    events.push(toEvent(ms, `vardag:${year}-${String(month + 1).padStart(2, "0")}`, true));
  }
  return events.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Rubrik för en händelse: Photos gissning, annars ort, annars "Vardag i januari". */
export function eventTitle(e: Event): string {
  if (e.everyday) return `Vardag i ${MONTHS[e.month]}`;
  return e.label || e.place || `${e.photos.length} bilder`;
}
