import { dayKey, MONTHS } from "./dates";
import type { Event, Moment, Topic } from "./types";

/** Ett förslag på ämne, som användaren kan göra till ett riktigt ämne eller tacka nej till. */
export interface TopicSuggestion {
  key: string; // stabil nyckel, så att ett nej håller nästa gång
  kind: "trip" | "holiday";
  title: string;
  moments: string[];
}

const DAY = 86_400_000;
const t = (m: Moment) => m.start.getTime();

const withPerson = (m: Moment, n: string) => m.photos.some((p) => p.people.includes(n));

function mostCommon(xs: string[]): string | undefined {
  const c = new Map<string, number>();
  xs.filter(Boolean).forEach((x) => c.set(x, (c.get(x) ?? 0) + 1));
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Grupperar i tidsordning; en ny grupp börjar när luckan är större än `gap`. */
function runs<T>(xs: T[], time: (x: T) => number, gap: number): T[][] {
  const out: T[][] = [];
  for (const x of xs) {
    const last = out[out.length - 1];
    if (last && time(x) - time(last[last.length - 1]) <= gap) last.push(x);
    else out.push([x]);
  }
  return out;
}

/** Minst två dagar i följd mer än 100 km hemifrån. */
function tripSuggestions(moments: Moment[]): TopicSuggestion[] {
  const away = moments.filter((m) => m.km > 100);
  return runs(away, t, 2 * DAY)
    .filter((r) => r.length >= 2 && r[r.length - 1].end.getTime() - t(r[0]) > DAY)
    .map((r) => {
      const where = mostCommon(r.flatMap((m) => m.photos.map((p) => p.place)));
      return {
        key: `trip:${dayKey(r[0].start)}`,
        kind: "trip" as const,
        title: where ? `Resa till ${where}` : `Resa i ${MONTHS[r[0].month]}`,
        moments: r.map((m) => m.id),
      };
    });
}

/** Samma högtid över flera ögonblick, t.ex. hela midsommarhelgen. */
function holidaySuggestions(moments: Moment[]): TopicSuggestion[] {
  const out: TopicSuggestion[] = [];
  const named = moments.filter((m) => m.holiday);
  for (const name of new Set(named.map((m) => m.holiday))) {
    for (const r of runs(named.filter((m) => m.holiday === name), t, 4 * DAY)) {
      if (r.length >= 2) out.push({ key: `holiday:${name}:${dayKey(r[0].start)}`, kind: "holiday", title: name, moments: r.map((m) => m.id) });
    }
  }
  return out;
}

/**
 * Förslag på kapitel: resor och högtider, som går att känna igen säkert. En händelse hamnar
 * i högst ett förslag och aldrig i ett förslag om den redan hör till ett kapitel.
 */
export function suggestTopics(events: Event[], topics: Topic[] = [], dismissed: string[] = []): TopicSuggestion[] {
  const sorted = events.filter((e) => !e.everyday).sort((a, b) => t(a) - t(b));
  const used = new Set(topics.flatMap((x) => x.moments));
  const no = new Set(dismissed);
  const order = new Map(sorted.map((m, i) => [m.id, i]));
  const out: TopicSuggestion[] = [];
  for (const s of [...tripSuggestions(sorted), ...holidaySuggestions(sorted)]) {
    if (no.has(s.key)) continue;
    const free = s.moments.filter((id) => !used.has(id)).sort((a, b) => order.get(a)! - order.get(b)!);
    if (free.length < 2) continue;
    free.forEach((id) => used.add(id));
    out.push({ ...s, moments: free });
  }
  return out;
}

/**
 * Andra händelser med samma personer som den här, inom två månader. Bara personer som inte
 * är med överallt räknas. Hjälper till att samla t.ex. alla händelser med Curt i ett kapitel.
 */
export function samePeople(e: Event, events: Event[], skip: Set<string>): { name: string; events: Event[] }[] {
  const count = new Map<string, number>();
  events.forEach((x) => new Set(x.photos.flatMap((p) => p.people)).forEach((n) => count.set(n, (count.get(n) ?? 0) + 1)));
  const everywhere = new Set([...count].filter(([, n]) => n / events.length > 0.15).map(([n]) => n));
  const names = [...new Set(e.photos.flatMap((p) => p.people))].filter((n) => !everywhere.has(n));
  return names
    .map((name) => ({
      name,
      events: events.filter((x) => x.id !== e.id && !x.everyday && !skip.has(x.id) && Math.abs(t(x) - t(e)) < 60 * DAY && withPerson(x, name)),
    }))
    .filter((x) => x.events.length > 0)
    // Den som är med mest sällan under året först: den säger mest om just de här dagarna.
    .sort((a, b) => (count.get(a.name) ?? 0) - (count.get(b.name) ?? 0) || b.events.length - a.events.length);
}

/** "3 jan – 26 feb", eller "4–6 jun" inom samma månad. */
export function fmtRange(a: Date, b: Date): string {
  const m = (d: Date) => MONTHS[d.getMonth()].slice(0, 3);
  if (dayKey(a) === dayKey(b)) return `${a.getDate()} ${m(a)}`;
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${m(b)}`;
  return `${a.getDate()} ${m(a)} – ${b.getDate()} ${m(b)}`;
}
