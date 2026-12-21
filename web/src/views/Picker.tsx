import { useCallback, useEffect, useMemo, useRef } from "react";
import { Thumb } from "../components/Thumb";
import { fmtLong, fmtSpan, MONTHS, nf } from "../domain/dates";
import type { Moment, Selection } from "../domain/types";
import type { Route } from "../hooks/useRoute";
import { includedMoments, type SelectionAction } from "../state/selection";
import "../styles/picker.css";

interface Props {
  moments: Moment[];
  sel: Selection;
  act: (a: SelectionAction) => void;
  go: (r: Route, replace?: boolean) => void;
  id?: string;
}

/** Steg 2: ett ögonblick i taget, alla bilder i en lista. Svep i sidled för nästa ögonblick. */
export function Picker({ moments, sel, act, go, id }: Props) {
  const list = useMemo(() => includedMoments(sel, moments), [sel, moments]);
  const found = list.findIndex((m) => m.id === id);
  const idx = found < 0 ? 0 : found;
  const cur = list[idx];
  const pager = useRef<HTMLDivElement>(null);
  const settle = useRef<number>();

  // Visa rätt sida när adressen ändras (t.ex. via tidslinjen).
  useEffect(() => {
    const el = pager.current;
    if (!el) return;
    const target = idx * el.clientWidth;
    if (Math.abs(el.scrollLeft - target) > 2) el.scrollTo({ left: target, behavior: Math.abs(el.scrollLeft - target) > el.clientWidth * 1.5 ? "auto" : "smooth" });
  }, [idx, list.length]);

  useEffect(() => {
    if (cur && cur.id !== id) go({ view: "pick", id: cur.id }, true);
  }, [cur, id, go]);

  const onScroll = () => {
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = pager.current;
      if (!el) return;
      const i = Math.round(el.scrollLeft / el.clientWidth);
      if (list[i] && list[i].id !== cur?.id) go({ view: "pick", id: list[i].id }, true);
    }, 90);
  };

  const step = useCallback((d: number) => {
    const m = list[idx + d];
    if (m) go({ view: "pick", id: m.id }, true);
    else if (d > 0) go({ view: "wrapped" });
  }, [list, idx, go]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [step]);

  if (!cur) {
    return (
      <div className="pk-empty">
        <p>Du har inte valt några ögonblick än.</p>
        <button className="btn pri" onClick={() => go({ view: "overview" })}>Till översikten</button>
      </div>
    );
  }

  const remove = () => {
    const next = list[idx + 1] ?? list[idx - 1];
    act({ type: "toggleMoment", id: cur.id });
    go(next ? { view: "pick", id: next.id } : { view: "overview" }, true);
  };

  return (
    <div className="pk">
      <header className="pk-top">
        <button className="btn ghost sm" onClick={() => go({ view: "overview", focus: cur.id })}>Översikt</button>
        <p>
          <span className="step">Steg 2 av 2</span> Ögonblick {idx + 1} av {list.length}
        </p>
        <button className="btn ghost sm" onClick={() => go({ view: "wrapped" })}>Wrapped</button>
      </header>

      <Timeline list={list} sel={sel} cur={idx} pick={(m) => go({ view: "pick", id: m.id }, true)} />

      <div className="pager" ref={pager} onScroll={onScroll}>
        {list.map((m, i) => (
          <section key={m.id} className="page" aria-hidden={i !== idx}>
            {Math.abs(i - idx) <= 1 ? <MomentPage m={m} chosen={sel.moments[m.id] ?? []} act={act} remove={remove} active={i === idx} /> : null}
          </section>
        ))}
      </div>

      <footer className="pk-nav">
        <button className="btn ghost" disabled={idx === 0} onClick={() => step(-1)}>Föregående</button>
        <button className="btn pri" onClick={() => step(1)}>{idx === list.length - 1 ? "Skapa Wrapped" : "Nästa ögonblick"}</button>
      </footer>
    </div>
  );
}

function Timeline({ list, sel, cur, pick }: { list: Moment[]; sel: Selection; cur: number; pick: (m: Moment) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector(".cur")?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [cur]);
  return (
    <div className="tl" ref={ref} aria-label="Dina valda ögonblick">
      {list.map((m, i) => {
        const first = i === 0 || list[i - 1].month !== m.month;
        const done = (sel.moments[m.id] ?? []).length > 0;
        return (
          <span key={m.id} className="tl-item">
            {first && <small>{MONTHS[m.month].slice(0, 3)}</small>}
            <button className={`dot ${i === cur ? "cur" : ""} ${done ? "done" : ""}`} onClick={() => pick(m)}
              aria-label={`${fmtLong(m.start)}${done ? ", bilder valda" : ""}`} aria-current={i === cur} />
          </span>
        );
      })}
    </div>
  );
}

function MomentPage({ m, chosen, act, remove, active }: { m: Moment; chosen: string[]; act: (a: SelectionAction) => void; remove: () => void; active: boolean }) {
  const byId = new Map(m.photos.map((p) => [p.id, p]));
  const toggle = (pid: string) => act({ type: "togglePhoto", momentId: m.id, photoId: pid });
  return (
    <div className="mp" tabIndex={active ? 0 : -1}>
      <div className="mp-head">
        <h2>{fmtLong(m.start)}</h2>
        <p>
          {fmtSpan(m.start, m.end)} · {m.photos.length} bilder{m.place ? ` · ${m.place}` : ""}{m.km > 50 ? ` · ${nf(m.km)} km hemifrån` : ""}
        </p>
        <button className="link" onClick={remove}>Ta bort ögonblicket</button>
      </div>

      <div className="strip" aria-live="polite">
        {chosen.length ? (
          <>
            <span className="strip-n">{chosen.length} {chosen.length === 1 ? "vald" : "valda"}</span>
            {chosen.map((pid) => (
              <button key={pid} onClick={() => toggle(pid)} aria-label="Ta bort ur urvalet">
                <Thumb photo={byId.get(pid)} size={240} eager />
              </button>
            ))}
          </>
        ) : (
          <span className="strip-hint">Tryck på en eller flera bilder. Väljer du ingen tar vi den som är märkt med stjärna.</span>
        )}
      </div>

      <div className="grid">
        {m.photos.map((p) => {
          const on = chosen.includes(p.id);
          return (
            <button key={p.id} className={`ph ${on ? "on" : ""}`} onClick={() => toggle(p.id)} aria-pressed={on}>
              <Thumb photo={p} size={480} />
              {p.id === m.best.id && <span className="star" title="Högst betyg"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg></span>}
              <span className="check" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
