import { dayKey, eachDay, weekdayIndex } from "./dates";
import { cell, hasLoc, km } from "./geo";
import type { Library } from "./types";

export interface Run {
  days: number;
  start: Date | null;
  end: Date | null;
}

export interface YearStats {
  total: number;
  stills: number;
  videos: number;
  videoSeconds: number;
  longestVideo: number;
  favorites: number;
  screenshots: number;
  activeDays: number;
  months: number[];
  hours: number[];
  weekdays: number[];
  bestDay: { key: string; count: number } | null;
  streak: Run;
  pause: Run;
  places: number;
  homeShare: number;
  farthest: { km: number; date: Date } | null;
  people: [string, number][];
  labels: [string, number][];
  placeNames: [string, number][];
}

const ranked = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]);
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

export function computeStats(lib: Library): YearStats {
  const s: YearStats = {
    total: lib.photos.length, stills: 0, videos: 0, videoSeconds: 0, longestVideo: 0, favorites: 0,
    screenshots: lib.screenshots, activeDays: 0, months: Array(12).fill(0), hours: Array(24).fill(0),
    weekdays: Array(7).fill(0), bestDay: null, streak: { days: 0, start: null, end: null },
    pause: { days: 0, start: null, end: null }, places: 0, homeShare: 0, farthest: null, people: [], labels: [], placeNames: [],
  };
  const days = new Map<string, number>();
  const cells = new Map<string, number>();
  const people = new Map<string, number>();
  const labels = new Map<string, number>();
  const places = new Map<string, number>();
  let located = 0;

  for (const p of lib.photos) {
    if (p.video) {
      s.videos++;
      s.videoSeconds += p.dur;
      s.longestVideo = Math.max(s.longestVideo, p.dur);
    } else s.stills++;
    if (p.fav) s.favorites++;
    s.months[p.date.getMonth()]++;
    s.hours[p.date.getHours()]++;
    s.weekdays[weekdayIndex(p.date)]++;
    bump(days, dayKey(p.date));
    p.people.forEach((n) => bump(people, n));
    p.labels.forEach((n) => bump(labels, n));
    if (p.place) bump(places, p.place);
    if (hasLoc(p)) {
      located++;
      bump(cells, cell(p));
      if (lib.home) {
        const d = km(lib.home, p);
        if (!s.farthest || d > s.farthest.km) s.farthest = { km: d, date: p.date };
      }
    }
  }

  s.activeDays = days.size;
  for (const [key, count] of days) if (!s.bestDay || count > s.bestDay.count) s.bestDay = { key, count };
  s.places = cells.size;
  s.homeShare = located ? Math.max(0, ...cells.values()) / located : 0;
  s.people = ranked(people);
  s.labels = ranked(labels);
  s.placeNames = ranked(places);

  // Streak och längsta paus, räknat i kalenderdagar.
  let run = 0, runStart: Date | null = null, gap = 0, gapStart: Date | null = null, seen = false;
  let prev: Date | null = null;
  for (const d of eachDay(lib.year)) {
    if (days.has(dayKey(d))) {
      if (!run) runStart = d;
      run++;
      if (run > s.streak.days) s.streak = { days: run, start: runStart, end: d };
      if (seen && gap > s.pause.days) s.pause = { days: gap, start: gapStart, end: prev };
      gap = 0;
      seen = true;
    } else {
      run = 0;
      if (seen) {
        if (!gap) gapStart = d;
        gap++;
      }
    }
    prev = d;
  }
  return s;
}

export const argmax = (a: number[]) => a.indexOf(Math.max(...a));

export function timeOfDay(hour: number): string {
  if (hour >= 5 && hour < 11) return "på morgonen";
  if (hour >= 11 && hour < 14) return "vid lunch";
  if (hour >= 14 && hour < 18) return "på eftermiddagen";
  if (hour >= 18 && hour < 23) return "på kvällen";
  return "på natten";
}

export function photographerType(hour: number): string {
  if (hour >= 5 && hour < 11) return "Morgonfotograf";
  if (hour >= 11 && hour < 15) return "Lunchfotograf";
  if (hour >= 15 && hour < 19) return "Eftermiddagsfotograf";
  if (hour >= 19 && hour < 23) return "Kvällsfotograf";
  return "Nattuggla";
}
