export const MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
export const WEEKDAYS = ["måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag", "söndag"];

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-07-14T18:32" tolkas som lokal tid (inte UTC). */
export function parseLocal(t: string): Date {
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return new Date(NaN);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromDayKey = (k: string) => parseLocal(k + "T12:00");
export const clock = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const weekdayIndex = (d: Date) => (d.getDay() + 6) % 7; // måndag = 0
export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export const fmtDay = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
export const fmtShort = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
export const fmtLong = (d: Date) => `${capitalize(WEEKDAYS[weekdayIndex(d)])} ${fmtDay(d)}`;

export function fmtSpan(a: Date, b: Date): string {
  return a.getTime() === b.getTime() ? clock(a) : `${clock(a)}–${clock(b)}`;
}

export const nf = (n: number) => Math.round(n).toLocaleString("sv-SE");

export function* eachDay(year: number): Generator<Date> {
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    yield d;
  }
}

/** Videolängd: 42 → "0:42", 3725 → "1:02:05". */
export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}
