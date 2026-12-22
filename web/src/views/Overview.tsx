import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BudgetBar } from "../components/BudgetBar";
import { ChosenGrid } from "../components/ChosenGrid";
import { ChapterRow } from "../components/ChapterRow";
import { EventPanel } from "../components/EventPanel";
import { Thumb } from "../components/Thumb";
import { capitalize, MONTHS, nf } from "../domain/dates";
import { eventTitle } from "../domain/events";
import { fmtRange, suggestTopics } from "../domain/topics";
import type { Event, Library, Selection, Topic } from "../domain/types";
import { useBudget } from "../hooks/useBudget";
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
  /** Händelselistan, eller alla valda bilder i ett rutnät. */
  tab?: "events" | "chosen";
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
export function Overview({ lib, events, sel, act, go, open, save, undo, undoLabel, tab = "events" }: Props) {
  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const topicOf = useMemo(() => topicIndex(sel), [sel]);
  const chosen = useMemo(() => includedMoments(sel, events), [sel, events]);
  const perMonth = MONTHS.map((_, i) => chosen.filter((e) => e.month === i).length);
  const maxPer = Math.max(1, ...perMonth);
  const budget = useBudget(lib.year);
  const chosenPhotos = chosen.reduce((n, e) => n + (sel.moments[e.id]?.length ?? 0), 0);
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

  // Flödet i högerspalten (se längre ner). Att öppna en händelse börjar ett nytt flöde vid den.
  const [feed, setFeed] = useState<{ from: string; to: string }>({ from: "", to: "" });
  const fromScroll = useRef(false);
  const toTop = useRef(false);
  const openEvent = useCallback(
    (id?: string) => {
      if (id) {
        setFeed({ from: id, to: id });
        toTop.current = true;
      }
      go({ view: "overview", open: id }, true);
    },
    [go],
  );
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
    const scrolled = fromScroll.current;
    fromScroll.current = false;
    requestAnimationFrame(() => document.getElementById(`t-${cur.id}`)?.scrollIntoView({ block: "nearest", behavior: scrolled ? "auto" : "smooth" }));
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

  // Händelserna i den ordning de står i listan, över alla slides.
  const order = useMemo(() => chapters.flatMap((c) => c.events), [chapters]);

  // Högerspalten är ett flöde av händelser i listans ordning. Det börjar vid den man öppnade och
  // växer åt båda hållen när man rullar; den händelse som ligger överst räknas som öppen.
  const shown = useMemo(() => {
    if (!cur) return [];
    let a = order.findIndex((e) => e.id === feed.from), b = order.findIndex((e) => e.id === feed.to);
    const c = order.indexOf(cur);
    if (a < 0 || b < 0 || c < a || c > b) a = b = c;
    return order.slice(a, b + 1);
  }, [order, feed, cur]);
  const lastTop = useRef(0);
  const prepended = useRef<number | null>(null);
  const quietUntil = useRef(0);
  const onPanelScroll = () => {
    if (performance.now() < quietUntil.current) return; // appen rullade själv nyss
    {
      const el = panelRef.current;
      if (!el || !shown.length) return;
      const up = el.scrollTop < lastTop.current;
      lastTop.current = el.scrollTop;
      const first = order.indexOf(shown[0]), last = order.indexOf(shown[shown.length - 1]);
      if (el.scrollTop + el.clientHeight > el.scrollHeight - 1500 && last < order.length - 1) {
        setFeed({ from: shown[0].id, to: order[last + 1].id });
      } else if (up && el.scrollTop < 600 && first > 0) {
        prepended.current = el.scrollHeight;
        setFeed({ from: order[first - 1].id, to: shown[shown.length - 1].id });
      }
      // Den händelse vars början senast passerat toppen av spalten är den öppna.
      const top = el.getBoundingClientRect().top + 120;
      let active: string | undefined;
      for (const sec of el.querySelectorAll<HTMLElement>("[data-ev]")) {
        if (sec.getBoundingClientRect().top <= top) active = sec.dataset.ev;
        else break;
      }
      if (active && active !== cur?.id) {
        fromScroll.current = true;
        go({ view: "overview", open: active }, true); // inte openEvent: flödet ska vara kvar
      }
    }
  };
  // En händelse som lagts till ovanför ska inte flytta det man tittar på.
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (el && toTop.current) {
      // Ett nytt flöde börjar överst. Rullningen det ger upphov till ska inte byta händelse.
      toTop.current = false;
      prepended.current = null;
      el.scrollTop = 0;
      lastTop.current = 0;
      quietUntil.current = performance.now() + 250;
      return;
    }
    if (el && prepended.current !== null) {
      el.scrollTop += el.scrollHeight - prepended.current;
      lastTop.current = el.scrollTop;
      prepended.current = null;
    }
  }, [shown]);
  const [help, setHelp] = useState(false);
  // Fritextsök i listan: ort, bildtext, personer eller händelsens namn.
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase("sv");
  const matches = useCallback(
    (e: Event) =>
      eventTitle(e).toLocaleLowerCase("sv").includes(q) ||
      e.moments.some((m) => m.photos.some((p) =>
        p.place.toLocaleLowerCase("sv").includes(q) ||
        p.people.some((n) => n.toLocaleLowerCase("sv").includes(q)) ||
        (sel.captions?.[p.id] ?? "").toLocaleLowerCase("sv").includes(q))),
    [q, sel.captions],
  );
  const listed = useMemo(
    () => (q ? chapters.map((c) => ({ ...c, events: c.events.filter(matches) })).filter((c) => c.events.length) : chapters),
    [q, chapters, matches],
  );
  // Var tangentbordet är: i listan med händelser, eller bland bilderna i panelen.
  const [mode, setMode] = useState<"list" | "photos">("list");
  useEffect(() => {
    if (!cur) setMode("list");
  }, [cur]);

  /** hjkl: h/l föregående/nästa händelse, j/k raden under/över i samma slide, sedan nästa/förra slide. */
  const move = useCallback(
    (k: "h" | "j" | "k" | "l") => {
      if (!order.length) return;
      if (!cur) {
        const first = order.find((e) => expanded.has(chapters.find((c) => c.events.includes(e))!.key)) ?? order[0];
        return openEvent(first.id);
      }
      const i = order.indexOf(cur);
      if (k === "h" || k === "l") {
        const e = order[Math.min(order.length - 1, Math.max(0, i + (k === "l" ? 1 : -1)))];
        return openEvent(e.id);
      }
      const me = document.getElementById(`t-${cur.id}`);
      const ch = me?.closest(".ch");
      if (me && ch) {
        const r = me.getBoundingClientRect();
        const down = k === "j";
        const tiles = [...ch.querySelectorAll<HTMLElement>(".tile")]
          .map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter((t) => (down ? t.r.top > r.top + 4 : t.r.top < r.top - 4));
        if (tiles.length) {
          const row = down ? Math.min(...tiles.map((t) => t.r.top)) : Math.max(...tiles.map((t) => t.r.top));
          const best = tiles.filter((t) => Math.abs(t.r.top - row) < 4).sort((a, b) => Math.abs(a.r.left - r.left) - Math.abs(b.r.left - r.left))[0];
          return openEvent(best.el.id.slice(2));
        }
      }
      // Ingen rad till i den här sliden: till första händelsen i nästa, eller sista i förra.
      const ci = chapters.findIndex((c) => c.events.includes(cur));
      const other = chapters[ci + (k === "j" ? 1 : -1)];
      if (other) openEvent((k === "j" ? other.events[0] : other.events[other.events.length - 1]).id);
    },
    [order, cur, chapters, expanded, openEvent],
  );

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (document.querySelector(".player")) return; // videospelaren har egna tangenter
      if (tab === "chosen") return; // rutnätet med valda bilder har inga listtangenter
      if (e.key === "/" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setMode("list");
        document.getElementById("search")?.focus();
        return;
      }
      // Ctrl+e / Ctrl+y rullar, som i vim: listan eller bilderna, beroende på var man är.
      if (e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "e" || e.key === "y")) {
        const el = mode === "photos" ? panelRef.current : document.querySelector<HTMLElement>(".ws-list");
        const by = e.key === "e" ? 60 : -60;
        if (el && el.scrollHeight > el.clientHeight) el.scrollBy({ top: by });
        else scrollBy({ top: by });
        e.preventDefault();
        return;
      }
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      // Bland bilderna sköter panelen tangenterna; här bara pilarna och hjälpen.
      if (mode === "photos" && !["ArrowLeft", "ArrowRight", "?", "t"].includes(e.key)) return;
      if ("hjkl".includes(e.key) && e.key.length === 1) move(e.key as "h" | "j" | "k" | "l");
      else if (e.key === "Enter" && cur) setMode("photos");
      else if (e.key === "x" || e.key === " ") {
        if (!cur) return;
        act({ type: "toggleMoment", id: cur.id, best: cur.best.id });
      }
      else if (e.key === "?") setHelp((h) => !h);
      else if (e.key === "t" && budget.budget) budget.toggle();
      else if (e.key === "ArrowRight" && cur) step(1);
      else if (e.key === "ArrowLeft" && cur) step(-1);
      else if (e.key === "Escape") {
        if (help) setHelp(false);
        else if (cur) openEvent(undefined);
        else return;
      } else return;
      e.preventDefault();
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [cur, step, openEvent, move, act, help, mode, budget, tab]);

  // Från rutnätet: öppna händelsen och visa bilden i panelen.
  const goToPhoto = (eventId: string, photoId: string) => {
    openEvent(eventId);
    let tries = 0;
    const look = () => {
      const el = document.getElementById(`p-${photoId}`);
      if (!el) return void (++tries < 30 && requestAnimationFrame(look));
      el.scrollIntoView({ block: "center" });
      el.classList.remove("flash");
      void el.offsetWidth;
      el.classList.add("flash");
    };
    requestAnimationFrame(look);
  };

  const jump = (i: number) => {
    const key = `month:${i}`;
    if (tab === "chosen") return document.getElementById(`v-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    expand(key);
    requestAnimationFrame(() => document.getElementById(key)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className={`ws ${cur ? "has-open" : ""} kb-${mode}`}>
      <header className="bar">
        <p className="brand">Fotoår <span>{lib.year}</span></p>
        <nav className="tabs" aria-label="Vy">
          <button aria-current={tab === "events" ? "page" : undefined} onClick={() => go(cur ? { view: "overview", open: cur.id } : { view: "overview" })}>Händelser</button>
          <button aria-current={tab === "chosen" ? "page" : undefined} onClick={() => go({ view: "chosen" })}>Valda bilder <b>{chosenPhotos}</b></button>
        </nav>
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
        <BudgetBar b={budget} chosen={chosenPhotos} />
        <p className="tally">
          <b>{chosen.length}</b> {chosen.length === 1 ? "händelse" : "händelser"}
          <small>{save === "error" ? "Kunde inte spara" : save === "saving" ? "Sparar …" : "Sparat på din Mac"}</small>
        </p>
        <button className="btn pri sm" disabled={!chosen.length} onClick={() => go({ view: "wrapped" })}><span className="wide">Visa </span>Wrapped</button>
      </header>

      {tab === "chosen" ? (
        <ChosenGrid year={lib.year} chapters={chapters} sel={sel} act={act} goToPhoto={goToPhoto} />
      ) : (
      <div className="ws-body">
        <main className="ws-list">
          <div className="intro">
            <h1>Ditt år i slides</h1>
            <p>
              {nf(lib.photos.length)} bilder, uppdelade i händelser. Varje månad blir en slide i Wrapped. Bocka för det som ska
              med och tryck på en händelse för att välja bilder. Det som hör ihop kan få en egen slide.
            </p>
          </div>

          <div className="search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
            <input id="search" type="search" value={query} placeholder="Sök ort, person eller text …" aria-label="Sök bland händelserna"
              onChange={(ev) => setQuery(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === "Escape") {
                  ev.preventDefault();
                  ev.nativeEvent.stopImmediatePropagation();
                  if (query) setQuery("");
                  else ev.currentTarget.blur();
                } else if (ev.key === "Enter") ev.currentTarget.blur();
              }} />
            {q && (() => {
              const n = listed.reduce((n, c) => n + c.events.length, 0);
              return <small>{n} {n === 1 ? "händelse" : "händelser"}</small>;
            })()}
          </div>
          {q && !listed.length && <p className="search-none">Inget som matchar ”{query.trim()}”.</p>}

          {listed.map((c) => {
            const n = c.events.filter((e) => isIncluded(sel, e.id)).length;
            const inChapter = new Set(c.events.map((e) => e.id));
            const here = c.month === undefined || q ? [] : suggestions.filter((s) => inChapter.has(s.moments[0]));
            return (
              <ChapterRow key={c.key} id={c.key} title={c.title} sub={c.sub} events={c.events} chosen={n} topic={c.topic}
                open={!!q || expanded.has(c.key)} toggleOpen={() => toggle(c.key)} act={act}>
                {here.map((s) => {
                  const evs = s.moments.map((id) => byId.get(id)).filter((e): e is Event => !!e);
                  return (
                    <div key={s.key} className="sugg">
                      <p>
                        <small>Förslag på egen slide</small>
                        <b>{s.title}</b> · {fmtRange(evs[0].start, evs[evs.length - 1].end)} · {evs.length} händelser
                      </p>
                      <button className="btn pri sm" onClick={() => {
                        act({ type: "addTopic", topic: { id: s.key, title: s.title, moments: s.moments } });
                        expand(s.key);
                      }}>Gör till slide</button>
                      <button className="btn ghost sm" onClick={() => act({ type: "dismissSuggestion", key: s.key })}>Nej tack</button>
                    </div>
                  );
                })}
                <div className="tiles">
                  {c.events.map((e) => (
                    <EventTile key={e.id} e={e} on={isIncluded(sel, e.id)} cur={e.id === cur?.id}
                      toggle={() => act({ type: "toggleMoment", id: e.id, best: e.best.id })} open={() => openEvent(e.id)}
                      add={() => act({ type: "includeMoment", id: e.id, best: e.best.id })} />
                  ))}
                </div>
              </ChapterRow>
            );
          })}
        </main>

        <aside className="ws-panel" ref={panelRef} aria-label="Öppen händelse" onScroll={onPanelScroll}>
          {cur ? (
            shown.map((e) => (
              <section key={e.id} data-ev={e.id} id={`ev-${e.id}`} className={`feed-ev ${e.id === cur.id ? "is-cur" : ""}`}>
                <EventPanel e={e} events={events} included={isIncluded(sel, e.id)} chosen={sel.moments[e.id] ?? []} act={act}
                  prev={prev} next={next} step={step} close={() => openEvent(undefined)}
                  last={chosen.length ? "Visa Wrapped" : undefined}
                  topics={sel.topics ?? []} topic={topicOf.get(e.id)} topicOf={topicOf} captions={sel.captions ?? {}}
                  active={mode === "photos" && e.id === cur.id} leave={() => setMode("list")} />
              </section>
            ))
          ) : (
            <div className="ws-hint">
              <p>Tryck på en händelse för att se alla bilder och välja vilka som ska med.</p>
              <p className="keys-tip">Eller tangentbordet: <kbd>h</kbd><kbd>j</kbd><kbd>k</kbd><kbd>l</kbd> flyttar, <kbd>x</kbd> tar med, <kbd>Enter</kbd> går till bilderna. <button className="link" onClick={() => setHelp(true)}>Alla kortkommandon</button></p>
            </div>
          )}
        </aside>
      </div>
      )}
      {help && <KeyHelp close={() => setHelp(false)} />}
    </div>
  );
}

function EventTile({ e, on, cur, toggle, open, add }: { e: Event; on: boolean; cur: boolean; toggle: () => void; open: () => void; add: () => void }) {
  const title = eventTitle(e);
  const when = fmtRange(e.start, e.end);
  return (
    <div className={`tile ${on ? "on" : ""} ${cur ? "cur" : ""} ${e.everyday ? "everyday" : ""}`} id={`t-${e.id}`}>
      <button className="pick" onClick={open} onDoubleClick={add} aria-current={cur ? "true" : undefined} title="Dubbelklicka för att ta med"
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

const KEYS: [string, [string[], string][]][] = [
  ["I listan", [
    [["h", "l"], "Föregående / nästa händelse"],
    [["j", "k"], "Händelsen under / över (vidare till nästa slide)"],
    [["x"], "Ta med eller ta bort händelsen (även mellanslag)"],
    [["Enter"], "Till bilderna i händelsen"],
    [["Esc"], "Stäng händelsen"],
    [["Ctrl", "e"], "Rulla listan nedåt (Ctrl+y uppåt)"],
  ]],
  ["Bland bilderna", [
    [["h", "j", "k", "l"], "Flytta mellan bilderna"],
    [["Mellanslag"], "Välj bilden och skriv en rad till den direkt (Enter eller Esc när du är klar)"],
    [["x"], "Välj bilden eller välj bort den, utan att skriva"],
    [["i"], "Skriv en rad till en bild (väljer den om den inte är vald)"],
    [["p"], "Spela upp videon"],
    [["o"], "Öppna bilden i Bilder (även högerklick)"],
    [["g"], "Första bilden (G sista)"],
    [["Ctrl", "e"], "Rulla bilderna nedåt (Ctrl+y uppåt)"],
    [["Esc"], "Tillbaka till listan"],
  ]],
  ["Överallt", [
    [["←", "→"], "Föregående / nästa valda händelse"],
    [["t"], "Starta eller pausa klockan"],
    [["⌘", "z"], "Ångra"],
    [["/"], "Sök ort, person eller text (Esc tömmer)"],
    [["?"], "Visa eller dölj den här listan"],
  ]],
];

function KeyHelp({ close }: { close: () => void }) {
  return (
    <div className="keyhelp" role="dialog" aria-label="Kortkommandon" onClick={close}>
      <div className="keyhelp-in" onClick={(e) => e.stopPropagation()}>
        <h2>Kortkommandon</h2>
        {KEYS.map(([group, keys]) => (
          <section key={group}>
            <h3>{group}</h3>
            <dl>
              {keys.map(([ks, what]) => (
                <div key={what}>
                  <dt>{ks.map((k) => <kbd key={k}>{k}</kbd>)}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <button className="btn ghost sm" onClick={close}>Stäng</button>
      </div>
    </div>
  );
}
