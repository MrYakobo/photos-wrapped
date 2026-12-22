import { describe, expect, it } from "vitest";
import { chosenPhotos, emptySelection, reconcile, selectionReducer } from "../state/selection";
import { hydrate } from "./library";
import { guessLabel } from "./labels";
import { buildEvents } from "./events";
import { fmtRange, samePeople, suggestTopics } from "./topics";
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
    photo("f", "2026-01-02T09:05", { video: true, dur: 30, lat: 57.64, lon: 18.29, place: "Visby" }),
    photo("g", "2025-12-31T23:59"), // fel år, ska bort
  ],
});

describe("ögonblick", () => {
  const moments = buildMoments(lib.photos, lib.home);

  it("delar upp på tid och plats och tar med videor", () => {
    expect(moments.map((m) => m.photos.map((p) => p.id))).toEqual([["a", "b", "c"], ["d"], ["e", "f"]]);
  });

  it("väljer en stillbild som omslag och id även när videon har högre betyg", () => {
    const [m] = buildMoments(hydrate({ year: 2026, source: "demo", screenshots: 0, photos: [
      photo("v", "2026-03-01T10:00", { video: true, dur: 12, score: 0.9 }),
      photo("s", "2026-03-01T10:01", { score: 0.1 }),
    ] }).photos, null);
    expect(m.id).toBe("s");
    expect(m.best.id).toBe("s");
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
  it("förväljer bästa bilden, och tar bort händelsen när sista bilden väljs bort", () => {
    let s = selectionReducer(emptySelection(), { type: "toggleMoment", id: "a", best: "b" });
    expect(s.moments).toEqual({ a: ["b"] });
    s = selectionReducer(s, { type: "togglePhoto", momentId: "a", photoId: "c" });
    expect(chosenPhotos(s, moments[0]).photos.map((p) => p.id)).toEqual(["b", "c"]);
    s = selectionReducer(s, { type: "togglePhoto", momentId: "a", photoId: "b" });
    s = selectionReducer(s, { type: "togglePhoto", momentId: "a", photoId: "c" });
    expect(s.moments).toEqual({});
    // Att välja en bild i en händelse som inte är med tar med den.
    s = selectionReducer(s, { type: "togglePhoto", momentId: "a", photoId: "c" });
    expect(s.moments).toEqual({ a: ["c"] });
  });

  it("sparar och tar bort text till bilder", () => {
    let s = selectionReducer(emptySelection(), { type: "setCaption", photoId: "b", text: "Mormor fyller 90" });
    expect(s.captions).toEqual({ b: "Mormor fyller 90" });
    s = selectionReducer(s, { type: "setCaption", photoId: "b", text: "  " });
    expect(s.captions).toEqual({});
  });

  it("tar bildtexterna från Photos när urvalet läses in", () => {
    const withCaption = moments.map((m, i) => (i ? m : { ...m, photos: m.photos.map((p) => (p.id === "b" ? { ...p, caption: "Från Bilder" } : p)) }));
    const s = reconcile({ version: 1, moments: {}, captions: { b: "Gammal", c: "Bara här" } }, withCaption);
    expect(s.captions).toEqual({ b: "Från Bilder", c: "Bara här" });
  });

  it("fyller i bästa bilden för valda händelser utan bilder", () => {
    expect(reconcile(emptySelection(["a"]), moments).moments).toEqual({ a: [moments[0].best.id] });
  });

  it("flyttar valet när ögonblick slagits ihop", () => {
    // "b" var förr ett eget ögonblick; nu ingår bilden i ögonblicket "a".
    const s = reconcile({ version: 1, moments: { a: ["c"], b: ["b"] } }, moments);
    expect(s.moments).toEqual({ a: ["c", "b"] });
  });

  it("håller ihop ämnen: ett ögonblick i högst ett ämne, tomma ämnen försvinner", () => {
    let s = emptySelection(["a"]);
    s = selectionReducer(s, { type: "addTopic", topic: { id: "t1", title: "Resa", moments: ["a", "d"] } });
    s = selectionReducer(s, { type: "addTopic", topic: { id: "t2", title: "Curt", moments: ["d"] } });
    expect(s.topics?.map((x) => [x.id, x.moments])).toEqual([["t1", ["a"]], ["t2", ["d"]]]);
    s = selectionReducer(s, { type: "setMomentTopic", momentId: "d", topicId: null });
    expect(s.topics?.map((x) => x.id)).toEqual(["t1"]);
    // Ämnen följer med när ögonblick slagits ihop.
    const r = reconcile({ ...s, topics: [{ id: "t1", title: "Resa", moments: ["b", "a"] }] }, moments);
    expect(r.topics).toEqual([{ id: "t1", title: "Resa", moments: ["a"] }]);
  });

  it("rensar bort sådant som inte finns längre", () => {
    const s = reconcile({ version: 1, moments: { a: ["b", "zz"], gone: ["x"] } }, moments);
    expect(s.moments).toEqual({ a: ["b"] });
    expect(s.topics).toEqual([]);
  });
});

describe("rubriker", () => {
  const p = (extra: Partial<RawPhoto>) => photo("x", "2026-04-30T20:00", extra);
  it("tar högtid och plats före aktivitet", () => {
    expect(guessLabel([p({ holidays: ["Walpurgis Night"], venues: ["Kungsbackafjorden"], activities: ["Dinner"] })]))
      .toBe("Valborg · Kungsbackafjorden");
  });
  it("väljer den mest särskilda aktiviteten och hoppar över okända", () => {
    expect(guessLabel([p({ activities: ["Entertainment", "Dining", "Wedding"] }), p({ activities: ["Dining", "Wedding"] })])).toBe("Bröllop");
  });
  it("kräver att en del av bilderna håller med", () => {
    const many = Array.from({ length: 9 }, () => p({}));
    expect(guessLabel([...many, p({ venues: ["IKEA"] })])).toBe("");
  });
  it("tål Apples olika apostrofer", () => {
    expect(guessLabel([p({ holidays: ["New Year’s Eve"] })])).toBe("Nyårsafton");
  });
});

describe("händelser och kapitel", () => {
  // Hemma i Kungsbacka varannan dag med några bilder; tre dagar i Varberg med Kim; en resa till Visby.
  const raw: RawPhoto[] = [];
  for (let mo = 1; mo <= 12; mo++) for (let d = 1; d <= 28; d += 2) raw.push(photo(`s${mo}-${d}`, `2026-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}T12:00`));
  ["03", "04"].forEach((d) => raw.push(photo(`k${d}`, `2026-01-${d}T15:00`, { people: ["Kim Karlsson"], place: "Varberg", lat: 57.1, lon: 12.25 })));
  raw.push(photo("k20", "2026-01-20T15:00", { people: ["Kim Karlsson"] }));
  ["10", "11"].forEach((d) => ["09", "10"].forEach((h) => raw.push(photo(`v${d}${h}`, `2026-07-${d}T${h}:00`, { place: "Visby", lat: 57.64, lon: 18.29 }))));
  ["09", "11", "13"].forEach((h) => raw.push(photo(`j${h}`, `2026-07-12T${h}:00`, { place: "Gotland", lat: 57.5, lon: 18.5 })));
  const lib2 = hydrate({ year: 2026, source: "demo", screenshots: 0, photos: raw });
  const events = buildEvents(buildMoments(lib2.photos, lib2.home));
  const ids = (e: { photos: { id: string }[] }) => e.photos.map((p) => p.id);

  it("slår ihop dagar på samma ort borta, och samlar små vardagsdagar per månad", () => {
    const jan = events.filter((e) => e.month === 0);
    expect(jan.filter((e) => !e.everyday).map(ids)).toEqual([["k03", "k04"], ["k20"]]);
    const vardag = jan.find((e) => e.everyday)!;
    expect(vardag.id).toBe("vardag:2026-01");
    expect(vardag.photos.length).toBe(14);
  });

  it("delar inte en dag för en kort avstickare någon annanstans", () => {
    const at = (id: string, t: string, place: string, lat: number, lon: number) => photo(id, t, { place, lat, lon });
    const day = [
      ...["10", "11", "12", "13", "14"].map((h) => at(`t${h}`, `2026-03-14T${h}:00`, "Trelleborg", 55.38, 13.13)),
      at("v", "2026-03-14T15:42", "Väröbacka", 57.24, 12.18), // en video från någon annan
      ...["16", "17", "18"].map((h) => at(`u${h}`, `2026-03-14T${h}:00`, "Trelleborg", 55.38, 13.13)),
    ];
    const lib2 = hydrate({ year: 2026, source: "demo", screenshots: 0, photos: [...raw, ...day] });
    const evs = buildEvents(buildMoments(lib2.photos, lib2.home)).filter((e) => e.place === "Trelleborg");
    expect(evs.length).toBe(1);
    expect(evs[0].photos.map((p) => p.id)).not.toContain("v");
  });

  it("flyttar valet från ett gammalt ögonblick till händelsen som innehåller det", () => {
    const s = reconcile({ version: 1, moments: { k04: [], "s1-5": ["s1-5"] } }, events);
    const k = events.find((e) => e.id === "k03")!;
    expect(s.moments).toEqual({ k03: [k.best.id], "vardag:2026-01": ["s1-5"] });
  });

  it("föreslår resor, och inte det som fått nej", () => {
    const [trip] = suggestTopics(events);
    expect(trip.kind).toBe("trip");
    expect(trip.moments.length).toBe(2);
    expect(suggestTopics(events, [], [trip.key])).toEqual([]);
  });

  it("hittar andra händelser med samma ovanliga person", () => {
    const first = events.find((e) => ids(e).includes("k03"))!;
    expect(samePeople(first, events, new Set()).map((x) => [x.name, x.events.map(ids)])).toEqual([["Kim Karlsson", [["k20"]]]]);
  });

  it("skriver datumspann kort", () => {
    expect(fmtRange(new Date(2026, 0, 3), new Date(2026, 1, 26))).toBe("3 jan – 26 feb");
    expect(fmtRange(new Date(2026, 5, 4), new Date(2026, 5, 6))).toBe("4–6 jun");
  });
});
