import type { ReactNode } from "react";
import { Thumb } from "./Thumb";
import type { Event, Topic } from "../domain/types";
import type { SelectionAction } from "../state/selection";

interface Props {
  id: string; // för att kunna hoppa hit
  title: string;
  sub: string; // t.ex. "3 jan – 26 feb"
  events: Event[];
  chosen: number;
  open: boolean;
  toggleOpen: () => void;
  act: (a: SelectionAction) => void;
  /** En egen slide kan döpas om, göras stilla och lösas upp. Månaderna kan inte det. */
  topic?: Topic;
  children: ReactNode; // förslag och händelser, visas när kapitlet är öppet
}

/** En slide i Wrapped (en månad eller en egen): en hopfälld rad som fälls ut till sina händelser. */
export function ChapterRow({ id, title, sub, events, chosen, open, toggleOpen, act, topic, children }: Props) {
  const covers = [...events].filter((e) => !e.everyday).sort((a, b) => b.score - a.score).slice(0, 3);
  const items = events.map((e) => ({ id: e.id, best: e.best.id }));
  return (
    <section id={id} className={`ch ${open ? "open" : ""} ${topic ? "own" : ""} ${topic?.quiet ? "quiet" : ""}`}>
      <button className="ch-head" onClick={toggleOpen} aria-expanded={open}>
        <span className="stack" aria-hidden="true">
          {(covers.length ? covers : events.slice(0, 1)).map((e) => <Thumb key={e.id} photo={e.best} size={240} />)}
        </span>
        <span className="ch-txt">
          <b>{title || "Namnlös slide"}</b>
          <small>
            {sub}{sub ? " · " : ""}{events.length} {events.length === 1 ? "händelse" : "händelser"} · {chosen ? `${chosen} med i Wrapped` : <em>inget med i Wrapped</em>}
            {topic?.quiet ? " · stilla" : ""}
          </small>
        </span>
        <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>

      {open && topic && (
        <div className="ch-edit">
          <label className="ch-name">
            <span>Namn</span>
            <input value={topic.title} maxLength={120} placeholder="Döp sliden" onChange={(e) => act({ type: "renameTopic", id: topic.id, title: e.target.value })} />
          </label>
          <label className="ch-quiet">
            <input type="checkbox" checked={topic.quiet} onChange={(e) => act({ type: "setQuiet", id: topic.id, quiet: e.target.checked })} />
            <span>
              <b>Stilla slide</b>
              <small>Lugn ton i Wrapped, utan statistik. Bilderna visas bara på den här sliden.</small>
            </span>
          </label>
          <span className="ch-btns">
            {chosen < events.length && <button className="btn ghost sm" onClick={() => act({ type: "includeMany", items })}>Ta med alla i Wrapped</button>}
            <button className="link" onClick={() => act({ type: "removeTopic", id: topic.id })}>Lös upp sliden</button>
          </span>
        </div>
      )}
      {open && <div className="ch-body">{children}</div>}
    </section>
  );
}
