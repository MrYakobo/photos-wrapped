import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChapterRow } from "../components/ChapterRow";
import { EventPanel } from "../components/EventPanel";
import { Thumb } from "../components/Thumb";
import { capitalize, MONTHS, nf } from "../domain/dates";
import { eventTitle } from "../domain/events";
import { fmtRange, suggestTopics } from "../domain/topics";
import type { Event, Library, Selection, Topic } from "../domain/types";
import type { SaveState } from "../hooks/useSelection";
import type { Route } from "../hooks/useRoute";
import { includedMoments, isIncluded, topicIndex, type SelectionAction } from "../state/selection";
import "../styles/overview.css";

interface Props {
  lib: Library;
  events: Event[];
  sel: Selection;
  act: (a: SelectionAction) => void;
  go: (r: Route, replace?: boolean) => void;
  open?: string;
  save: SaveState;
  undo: () => void;
  undoLabel?: string;
}

interface Chapter {
  key: string;
  title: string;
  sub: string;
  events: Event[];
  topic?: Topic;
  month?: number;
}

/**
 * Hela urvalet på en skärm, i tre nivåer: slides (månader och egna slides) → händelser →
 * bilder i panelen till höger (på mobil ett blad över listan).
 */
export function Overview({ lib, events, sel, act, go, open, save, undo, undoLabel }: Props) {
  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const topicOf = useMemo(() => topicIndex(sel), [sel]);
  const chosen = useMemo(() => includedMoments(sel, events), [sel, events]);
  const perMonth = MONTHS.map((_, i) => chosen.filter((e) => e.month === i).length);
  const maxPer = Math.max(1, ...perMonth);
  const suggestions = useMemo(() => suggestTopics(events, sel.topics, sel.dismissed), [events, sel.topics, sel.dismissed]);

  // Året som en lista slides i tidsordning: egna slides, och månaderna med det som är kvar.
  const chapters = useMemo<Chapter[]>(() => {
    const own: Chapter[] = (sel.topics ?? []).map((topic) => {
      const evs = topic.moments.map((id) => byId.get(id)).filter((e): e is Event => !!e).sort((a, b) => a.start.getTime() - b.start.getTime());
      return { key: topic.id, title: topic.title, sub: evs.length ? fmtRange(evs[0].start, evs[evs.length - 1].end) : "", events: evs, topic };
    }).filter((c) => c.events.length > 0);
    const months: Chapter[] = MONTHS.map((name, i) => ({
      key: `month:${i}`, title: capitalize(name), sub: "", month: i,
      // Vardagen sist i månaden.
      events: events.filter((e) => e.month === i && !topicOf.has(e.id)).sort((a, b) => Number(a.everyday) - Number(b.everyday)),
    })).filter((c) => c.events.length > 0);
    const first = (c: Chapter) => Math.min(...c.events.map((e) => e.start.getTime()));
    return [...own, ...months].sort((a, b) => first(a) - first(b));
  }, [sel.topics, events, byId, topicOf]);

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const expand = (key: string) => setExpanded((x) => (x.has(key) ? x : new Set(x).add(key)));
  const toggle = (key: string) => setExpanded((x) => {
    const n = new Set(x);
    if (!n.delete(key)) n.add(key);
    return n;
  });

  const cur = open ? byId.get(open) : undefined;
  const curChapter = cur && chapters.find((c) => c.events.includes(cur))?.key;
  const prev = cur && [...chosen].reverse().find((e) => e.start < cur.start);
  const next = cur && chosen.find((e) => e.start > cur.start);
  const panelRef = useRef<HTMLElement>(null);

  const openEvent = useCallback((id?: string) => go({ view: "overview", open: id }, true), [go]);
  const step = useCallback(
    (d: -1 | 1) => {
      const e = d < 0 ? prev : next;
      if (e) openEvent(e.id);
      else if (d > 0 && chosen.length) go({ view: "wrapped" });
    },
    [prev, next, chosen.length, openEvent, go],
  );

  // Kapitlet med den öppna händelsen är utfällt, händelsen syns i listan och panelen börjar överst.
  useEffect(() => {
    if (curChapter) expand(curChapter);
  }, [curChapter]);
  useEffect(() => {
    if (!cur) return;
    requestAnimationFrame(() => document.getElementById(`t-${cur.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    panelRef.current?.scrollTo({ top: 0 });
  }, [cur?.id]);

  // Cmd+Z ångrar senaste ändringen i urvalet (men inte i ett textfält, där ångrar det texten).
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey) return;
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      e.preventDefault();
      undo();
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [undo]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!cur || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "Escape") openEvent(undefined);
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [cur, step, openEvent]);

  const jump = (i: number) => {
    const key = `month:${i}`;
    expand(key);
    requestAnimationFrame(() => document.getElementById(key)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className={`ws ${cur ? "has-open" : ""}`}>
      <header className="bar">
        <p className="brand">Fotoår <span>{lib.year}</span></p>
        <nav className="months" aria-label="Valda händelser per månad">
          {MONTHS.map((name, i) => (
            <button key={name} className={perMonth[i] ? "" : "none"} onClick={() => jump(i)}
              aria-current={cur?.month === i ? "true" : undefined} title={`${capitalize(name)}: ${perMonth[i]} valda`}>
              <span>{name.slice(0, 3)}<b>{perMonth[i]}</b></span>
              <i style={{ transform: `scaleX(${perMonth[i] / maxPer})` }} />
            </button>
          ))}
        </nav>
        {undoLabel && (
          <button className="btn ghost sm undo" onClick={undo} title={`Ångra ${undoLabel} (⌘Z)`}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11" /></svg>
            <span className="wide">Ångra</span>
          </button>
        )}
        <p className="tally">
          <b>{chosen.length}</b> valda
          <small>{save === "error" ? "Kunde inte spara" : save === "saving" ? "Sparar …" : "Sparat på din Mac"}</small>
        </p>
        <button className="btn pri sm" disabled={!chosen.length} onClick={() => go({ view: "wrapped" })}><span className="wide">Visa </span>Wrapped</button>
      </header>

      <div className="ws-body">
        <main className="ws-list">
          <div className="intro">
            <h1>Ditt år i slides</h1>
            <p>
              {nf(lib.photos.length)} bilder, uppdelade i händelser. Varje månad blir en slide i Wrapped. Bocka för det som ska
              med och tryck på en händelse för att välja bilder. Det som hör ihop kan få en egen slide.
            </p>
          </div>

          {chapters.map((c) => {
            const n = c.events.filter((e) => isIncluded(sel, e.id)).length;
            const inChapter = new Set(c.events.map((e) => e.id));
            const here = c.month === undefined ? [] : suggestions.filter((s) => inChapter.has(s.moments[0]));
            return (
              <ChapterRow key={c.key} id={c.key} title={c.title} sub={c.sub} events={c.events} chosen={n} topic={c.topic}
                open={expanded.has(c.key)} toggleOpen={() => toggle(c.key)} act={act}>
                {here.map((s) => {
                  const evs = s.moments.map((id) => byId.get(id)).filter((e): e is Event => !!e);
                  return (
                    <div key={s.key} className="sugg">
                      <p>
                        <small>Förslag på egen slide</small>
                        <b>{s.title}</b> · {fmtRange(evs[0].start, evs[evs.length - 1].end)} · {evs.length} händelser
                      </p>
                      <button className="btn pri sm" onClick={() => {
                        act({ type: "addTopic", topic: { id: s.key, title: s.title, moments: s.moments, quiet: false } });
                        expand(s.key);
                      }}>Gör till slide</button>
                      <button className="btn ghost sm" onClick={() => act({ type: "dismissSuggestion", key: s.key })}>Nej tack</button>
                    </div>
                  );
                })}
                <div className="tiles">
                  {c.events.map((e) => (
                    <EventTile key={e.id} e={e} on={isIncluded(sel, e.id)} cur={e.id === cur?.id}
                      toggle={() => act({ type: "toggleMoment", id: e.id, best: e.best.id })} open={() => openEvent(e.id)} />
                  ))}
                </div>
              </ChapterRow>
            );
          })}
        </main>

        <aside className="ws-panel" ref={panelRef} aria-label="Öppen händelse">
          {cur ? (
            <EventPanel e={cur} events={events} included={isIncluded(sel, cur.id)} chosen={sel.moments[cur.id] ?? []} act={act}
              prev={prev} next={next} step={step} close={() => openEvent(undefined)}
              last={chosen.length ? "Visa Wrapped" : undefined}
              topics={sel.topics ?? []} topic={topicOf.get(cur.id)} topicOf={topicOf} />
          ) : (
            <div className="ws-hint">
              <p>Tryck på en händelse för att se alla bilder och välja vilka som ska med.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function EventTile({ e, on, cur, toggle, open }: { e: Event; on: boolean; cur: boolean; toggle: () => void; open: () => void }) {
  const title = eventTitle(e);
  const when = fmtRange(e.start, e.end);
  return (
    <div className={`tile ${on ? "on" : ""} ${cur ? "cur" : ""} ${e.everyday ? "everyday" : ""}`} id={`t-${e.id}`}>
      <button className="pick" onClick={open} aria-current={cur ? "true" : undefined}
        aria-label={`${when}, ${title}, ${e.photos.length} bilder. Öppna och välj bilder`}>
        <Thumb photo={e.best} size={240} />
        <span className="cap">
          <b>{e.everyday ? "Vardag" : when}</b>
          {e.everyday ? `${e.days} dagar` : title}
        </span>
        <span className="n">{e.photos.length}</span>
      </button>
      <button className="check" onClick={toggle} aria-pressed={on} aria-label={`${when}: ${on ? "ta bort ur Wrapped" : "ta med i Wrapped"}`} />
    </div>
  );
}
