import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Media, Thumb } from "../components/Thumb";
import { capitalize, dayKey, fmtDay, fmtLong, fromDayKey, MONTHS, nf } from "../domain/dates";
import { describe } from "../domain/moments";
import { argmax, timeOfDay, type YearStats } from "../domain/stats";
import { fmtRange } from "../domain/topics";
import type { Library, Moment, Photo, Selection, Topic } from "../domain/types";
import type { Route } from "../hooks/useRoute";
import { chosenPhotos, includedMoments } from "../state/selection";
import "../styles/wrapped.css";

interface Props {
  lib: Library;
  stats: YearStats;
  moments: Moment[];
  sel: Selection;
  go: (r: Route) => void;
}

/** Ett valt ögonblick med de bilder som ska visas. */
interface Pick {
  m: Moment;
  photos: Photo[];
}

interface Card {
  key: string;
  kicker: string;
  body: ReactNode;
  quiet?: boolean; // stilla kapitel: lugn färg och ton
}

// Bakgrund, text, accent. Rullar runt mellan korten.
const PAL = [
  ["#1d2bd6", "#fff6e8", "#f7d64a"],
  ["#ff5a36", "#14110f", "#fff6e8"],
  ["#14110f", "#fff6e8", "#ff7ac2"],
  ["#f7d64a", "#14110f", "#1d2bd6"],
  ["#2fd1c5", "#14110f", "#ff5a36"],
  ["#ff7ac2", "#14110f", "#1d2bd6"],
];

// Stilla kapitel: mörkt, varmt och dämpat.
const QUIET = ["#1f2228", "#ece6dc", "#c9b99a"];

const isLeap = (y: number) => new Date(y, 1, 29).getMonth() === 1;
const spread = <T,>(a: T[], n: number) => (a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor((i * a.length) / n)]));

/** Ett kapitel: stor bild, några till och dagarna. Används för månader och ämnen. */
function chapter(inIt: Pick[], quiet: boolean): ReactNode {
  const photos = inIt.flatMap((p) => p.photos);
  const lead = [...inIt].sort((a, b) => b.m.score - a.m.score)[0];
  const rest = photos.filter((p) => p.id !== lead.photos[0].id);
  // I ett stilla kapitel visas inte Photos gissade rubriker ("Fest" och liknande), bara dag och ort.
  const caps = [...new Map(inIt.map((p) => [`${fmtDay(p.m.start)}|${p.m.place}`, { key: p.m.id, day: fmtDay(p.m.start), place: p.m.place, label: quiet ? "" : p.m.label }])).values()];
  return (
    <>
      <Media photo={lead.photos[0]} size={720} className="hero" />
      {rest.length > 0 && <div className={`gal ${rest.length >= 4 ? "g4" : "g3"}`}>{rest.slice(0, rest.length >= 4 ? 4 : 3).map((p) => <Media key={p.id} photo={p} size={240} />)}</div>}
      <ul className="caps">
        {caps.slice(0, 4).map((c) => <li key={c.key}><b>{c.day}</b>{c.label ? ` · ${c.label}` : c.place ? ` i ${c.place}` : ""}</li>)}
        {caps.length > 4 && <li>och {caps.length - 4} dagar till</li>}
      </ul>
    </>
  );
}

export function buildCards(lib: Library, stats: YearStats, everything: Pick[], topics: Topic[] = [], moments: Moment[] = []): Card[] {
  const cards: Card[] = [];
  const topicOf = new Map(topics.flatMap((t) => t.moments.map((id) => [id, t] as const)));
  // Ögonblick i stilla kapitel syns bara där, inte i årets höjdpunkter och statistik.
  const quietIds = new Set(topics.filter((t) => t.quiet).flatMap((t) => t.moments));
  const picks = everything.filter((p) => !quietIds.has(p.m.id));
  const all = picks.flatMap((p) => p.photos);
  const byScore = [...picks].sort((a, b) => b.m.score - a.m.score);

  cards.push({
    key: "intro",
    kicker: `Ditt ${lib.year}`,
    body: (
      <>
        <div className="gal g3">{spread(all, 6).map((p) => <Media key={p.id} photo={p} size={480} eager />)}</div>
        <h2>{lib.year} i {everything.length} ögonblick</h2>
        <p className="sub">Utvalda ur {nf(stats.total)} bilder och videor. Häng med genom året.</p>
      </>
    ),
  });

  if (byScore.length >= 3) {
    cards.push({
      key: "top",
      kicker: "Årets största ögonblick",
      body: (
        <>
          <h2>De här kommer du minnas</h2>
          <ol className="top5">
            {byScore.slice(0, 5).map((p, i) => (
              <li key={p.m.id}>
                <b>{i + 1}</b>
                <Thumb photo={p.photos[0]} size={240} />
                <span><strong>{fmtLong(p.m.start)}</strong>{describe(p.m)}</span>
              </li>
            ))}
          </ol>
        </>
      ),
    });
  }

  // Kapitel i tidsordning: ett per ämne, och ett per månad för det som inte hör till något ämne.
  const chapters: { start: number; card: Card }[] = [];
  for (const t of topics) {
    const inIt = everything.filter((p) => topicOf.get(p.m.id) === t);
    if (!inIt.length) continue;
    const first = inIt[0].m.start, last = inIt[inIt.length - 1].m.start;
    chapters.push({
      start: first.getTime(),
      card: {
        key: `topic-${t.id}`,
        kicker: fmtRange(first, last),
        quiet: t.quiet,
        body: (
          <>
            <h2 className="chapter-title">{t.title || "Ett kapitel"}</h2>
            {chapter(inIt, t.quiet)}
          </>
        ),
      },
    });
  }
  for (let mo = 0; mo < 12; mo++) {
    const inMonth = everything.filter((p) => p.m.month === mo && !topicOf.has(p.m.id));
    if (!inMonth.length) continue;
    chapters.push({
      start: inMonth[0].m.start.getTime(),
      card: { key: `month-${mo}`, kicker: capitalize(MONTHS[mo]), body: chapter(inMonth, false) },
    });
  }
  chapters.sort((a, b) => a.start - b.start).forEach((c) => cards.push(c.card));

  // Personerna du var med, med deras bilder.
  const quietPhotos = new Set(moments.filter((m) => quietIds.has(m.id)).flatMap((m) => m.photos.map((p) => p.id)));
  const mostlyQuiet = (name: string) => {
    const theirs = lib.photos.filter((p) => p.people.includes(name));
    return theirs.filter((p) => quietPhotos.has(p.id)).length / Math.max(1, theirs.length) >= 0.5;
  };
  const people = stats.people.filter(([n]) => !mostlyQuiet(n)).slice(0, 3);
  if (people.length) {
    const [name] = people[0];
    const theirs = [...all.filter((p) => p.people.includes(name)), ...lib.photos.filter((p) => !p.video && !quietPhotos.has(p.id) && p.people.includes(name)).sort((a, b) => b.score - a.score)];
    const unique = [...new Map(theirs.map((p) => [p.id, p])).values()].slice(0, 4);
    cards.push({
      key: "people",
      kicker: "Med dig i år",
      body: (
        <>
          <div className="gal g2">{unique.map((p) => <Media key={p.id} photo={p} size={480} />)}</div>
          <h2>{name} var med på flest bilder</h2>
          {people.length > 1 && <p className="sub">Tätt följd av {people.slice(1).map(([n]) => n).join(" och ")}.</p>}
        </>
      ),
    });
  }

  // Längst hemifrån bland de valda.
  const far = picks.filter((p) => p.m.km > 50).sort((a, b) => b.m.km - a.m.km)[0];
  if (far) {
    cards.push({
      key: "far",
      kicker: "Längst bort",
      body: (
        <>
          <Media photo={far.photos[0]} size={720} className="hero" />
          <h2>{nf(far.m.km)} km hemifrån</h2>
          <p className="sub">{fmtLong(far.m.start)}{far.m.place ? ` i ${far.m.place}` : ""}, {far.m.photos.length} bilder.</p>
        </>
      ),
    });
  }

  // All statistik samlad på ett kort. En dag i ett stilla kapitel kallas inte "bästa dagen".
  const quietDays = new Set(moments.filter((m) => quietIds.has(m.id)).map((m) => dayKey(m.start)));
  const th = argmax(stats.hours);
  const tm = argmax(stats.months);
  const facts: [string, string][] = [
    ["Bilder och videor", nf(stats.total)],
    ["Dagar med bilder", `${stats.activeDays} av ${isLeap(lib.year) ? 366 : 365}`],
    ["Mest fotade månad", capitalize(MONTHS[tm])],
    ...(stats.bestDay && !quietDays.has(stats.bestDay.key)
      ? [["Bästa dagen", `${fmtDay(fromDayKey(stats.bestDay.key))}, ${stats.bestDay.count} st`] as [string, string]]
      : []),
    ["Längsta streak", `${stats.streak.days} dagar`],
    ["Fotar mest", capitalize(timeOfDay(th))],
  ];
  if (stats.videos) facts.push(["Video", `${nf(stats.videoSeconds / 60)} minuter`]);
  if (stats.places) facts.push(["Platser", `${nf(stats.places)} st`]);
  if (stats.screenshots) facts.push(["Skärmdumpar", nf(stats.screenshots)]);
  cards.push({
    key: "facts",
    kicker: "Året i siffror",
    body: (
      <>
        <h2>Resten av året, i siffror</h2>
        <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </>
    ),
  });

  cards.push({
    key: "end",
    kicker: `Ditt ${lib.year}`,
    body: (
      <>
        <div className="gal g4">{spread(all, 16).map((p) => <Thumb key={p.id} photo={p} size={240} />)}</div>
        <h2>Det var ditt {lib.year}</h2>
        <p className="sub">{everything.flatMap((p) => p.photos).length} bilder från {everything.length} ögonblick.</p>
      </>
    ),
  });
  return cards;
}

export function Wrapped({ lib, stats, moments, sel, go }: Props) {
  const picks = useMemo<Pick[]>(() => includedMoments(sel, moments).map((m) => ({ m, photos: chosenPhotos(sel, m).photos })), [sel, moments]);
  const cards = useMemo(() => buildCards(lib, stats, picks, sel.topics, moments), [lib, stats, picks, sel.topics, moments]);
  const track = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [seen, setSeen] = useState(() => new Set([0]));

  const to = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const n = Math.max(0, Math.min(cards.length - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  }, [cards.length]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") to(idx + 1);
      if (e.key === "ArrowLeft") to(idx - 1);
      if (e.key === "Escape") go({ view: "overview" });
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [idx, to, go]);

  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== idx) {
      setIdx(i);
      setSeen((s) => new Set(s).add(i));
    }
  };

  return (
    <div className="wr">
      <div className="prog" aria-hidden="true">{cards.map((c, i) => <i key={c.key} className={i <= idx ? "on" : ""} />)}</div>
      <button className="close" onClick={() => go({ view: "overview" })} aria-label="Tillbaka till urvalet">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <div className="track" ref={track} onScroll={onScroll} onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        to(idx + (e.clientX > innerWidth / 3 ? 1 : -1));
      }}>
        {cards.map((c, i) => {
          // Färgerna roterar bara bland de vanliga korten, så att stilla kapitel inte rubbar ordningen.
          const loud = cards.slice(0, i).filter((x) => !x.quiet).length;
          const [bg, ink, ac] = c.quiet ? QUIET : PAL[loud % PAL.length];
          return (
            <article key={c.key} className={`card ${c.quiet ? "quiet" : ""} ${seen.has(i) ? "seen" : ""}`} style={{ ["--cb" as string]: bg, ["--ci" as string]: ink, ["--ca" as string]: ac }}>
              <div className="in">
                <p className="k">{c.kicker}</p>
                {Math.abs(i - idx) <= 2 ? c.body : null}
              </div>
            </article>
          );
        })}
      </div>
      <button className="nav prev" onClick={() => to(idx - 1)} disabled={idx === 0} aria-label="Föregående">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <button className="nav next" onClick={() => to(idx + 1)} disabled={idx === cards.length - 1} aria-label="Nästa">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </button>
    </div>
  );
}
