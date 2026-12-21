import { describe, expect, it } from "vitest";
import { chosenPhotos, emptySelection, reconcile, selectionReducer } from "../state/selection";
import { hydrate } from "./library";
import { buildMoments, suggest } from "./moments";
import { computeStats } from "./stats";
import type { RawPhoto } from "./types";

const photo = (id: string, t: string, extra: Partial<RawPhoto> = {}): RawPhoto => ({
  id, t, video: false, fav: false, dur: 0, lat: 57.49, lon: 12.07, score: 0, people: [], labels: [], place: "Kungsbacka", ...extra,
});

const lib = hydrate({
  year: 2026, source: "demo", screenshots: 3,
  photos: [
    photo("a", "2026-01-01T10:00"),
    photo("b", "2026-01-01T10:30", { score: 0.8 }),
    photo("c", "2026-01-01T11:00"),
    photo("d", "2026-01-01T15:00"), // mer än två timmar senare: nytt ögonblick
    photo("e", "2026-01-02T09:00", { lat: 57.64, lon: 18.29, place: "Visby" }),
    photo("f", "2026-01-02T09:05", { video: true, dur: 30 }),
    photo("g", "2025-12-31T23:59"), // fel år, ska bort
  ],
});

describe("ögonblick", () => {
  const moments = buildMoments(lib.photos, lib.home);

  it("delar upp på tid och plats och hoppar över video", () => {
    expect(moments.map((m) => m.photos.map((p) => p.id))).toEqual([["a", "b", "c"], ["d"], ["e"]]);
  });

  it("väljer bästa bilden och räknar avstånd hemifrån", () => {
    expect(moments[0].best.id).toBe("b");
    expect(moments[2].km).toBeGreaterThan(300);
  });

  it("föreslår bara ögonblick med minst tre bilder eller favoriter", () => {
    expect(suggest(moments)).toEqual(["a"]);
  });
});

describe("statistik", () => {
  const s = computeStats(lib);
  it("räknar bilder, videor, dagar och streak", () => {
    expect(s.total).toBe(6);
    expect(s.videos).toBe(1);
    expect(s.activeDays).toBe(2);
    expect(s.streak.days).toBe(2);
    expect(s.bestDay).toEqual({ key: "2026-01-01", count: 4 });
  });
});

describe("urval", () => {
  const moments = buildMoments(lib.photos, lib.home);
  it("växlar ögonblick och bilder", () => {
    let s = emptySelection(["a"]);
    s = selectionReducer(s, { type: "togglePhoto", momentId: "a", photoId: "c" });
    expect(chosenPhotos(s, moments[0]).photos.map((p) => p.id)).toEqual(["c"]);
    s = selectionReducer(s, { type: "togglePhoto", momentId: "a", photoId: "c" });
    expect(chosenPhotos(s, moments[0])).toMatchObject({ auto: true, photos: [{ id: "b" }] });
    s = selectionReducer(s, { type: "toggleMoment", id: "a" });
    expect(s.moments).toEqual({});
  });

  it("rensar bort sådant som inte finns längre", () => {
    const s = reconcile({ version: 1, moments: { a: ["b", "zz"], gone: ["x"] } }, moments);
    expect(s.moments).toEqual({ a: ["b"] });
  });
});
