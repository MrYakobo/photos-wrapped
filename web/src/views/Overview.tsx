import { useEffect, useMemo, useState } from "react";
import { Thumb } from "../components/Thumb";
import { capitalize, fmtShort, MONTHS, nf } from "../domain/dates";
import { isNotable } from "../domain/moments";
import type { Library, Moment, Selection } from "../domain/types";
import type { SaveState } from "../hooks/useSelection";
import type { Route } from "../hooks/useRoute";
import { includedMoments, isIncluded, type SelectionAction } from "../state/selection";
import "../styles/overview.css";

interface Props {
  lib: Library;
  moments: Moment[];
  sel: Selection;
  act: (a: SelectionAction) => void;
  go: (r: Route) => void;
  focus?: string;
  save: SaveState;
}

/** Steg 1: hela året utzoomat. Tryck på ögonblick för att ta med eller ta bort dem. */
export function Overview({ lib, moments, sel, act, go, focus, save }: Props) {
  const [showAll, setShowAll] = useState(false);
  const visible = useMemo(
    () => moments.filter((m) => showAll || isNotable(m) || isIncluded(sel, m.id)),
    [moments, showAll, sel],
  );
  const byMonth = useMemo(() => MONTHS.map((_, i) => visible.filter((m) => m.month === i)), [visible]);
  const chosen = includedMoments(sel, moments);
  const perMonth = MONTHS.map((_, i) => chosen.filter((m) => m.month === i).length);
  const maxPer = Math.max(1, ...perMonth);
  const hidden = moments.length - moments.filter(isNotable).length;

  useEffect(() => {
    if (focus) document.getElementById(`t-${focus}`)?.scrollIntoView({ block: "center" });
  }, [focus]);

  const jump = (i: number) => document.getElementById(`m-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="ov">
      <header className="ov-head">
        <p className="step">Steg 1 av 2</p>
        <h1>Välj årets ögonblick</h1>
        <p className="lead">
          Ett ögonblick är bilder du tog i ett svep, på samma ställe. Vi har föreslagit {chosen.length ? "några" : "inga"} av
          årets {nf(lib.photos.length)} bilder. Tryck på ett ögonblick för att ta med det eller ta bort det.
        </p>
      </header>

      <nav className="year" aria-label="Valda ögonblick per månad">
        {MONTHS.map((name, i) => (
          <button key={name} className={perMonth[i] ? "" : "none"} onClick={() => jump(i)} title={`${capitalize(name)}: ${perMonth[i]} valda`}>
            <span className="bar">
              <i style={{ height: `${(perMonth[i] / maxPer) * 100}%` }} />
            </span>
            <b>{perMonth[i] || "–"}</b>
            <small>{name.slice(0, 3)}</small>
          </button>
        ))}
      </nav>

      {byMonth.map((list, i) => {
        const n = list.filter((m) => isIncluded(sel, m.id)).length;
        return (
          <section key={i} id={`m-${i}`} className="month">
            <h2>
              {capitalize(MONTHS[i])}
              <span className={n ? "" : "warn"}>{list.length ? (n ? `${n} av ${list.length} valda` : "Inget valt") : "Inga ögonblick"}</span>
            </h2>
            {list.length > 0 && (
              <div className="tiles">
                {list.map((m) => (
                  <MomentTile key={m.id} m={m} on={isIncluded(sel, m.id)} toggle={() => act({ type: "toggleMoment", id: m.id })}
                    open={() => { act({ type: "includeMoment", id: m.id }); go({ view: "pick", id: m.id }); }} />
                ))}
              </div>
            )}
          </section>
        );
      })}

      {hidden > 0 && (
        <p className="more">
          <button className="btn ghost" onClick={() => setShowAll((x) => !x)}>
            {showAll ? "Dölj små ögonblick" : `Visa även ${hidden} små ögonblick (1–2 bilder)`}
          </button>
        </p>
      )}

      <footer className="dock">
        <p>
          <b>{chosen.length}</b> ögonblick valda
          <small>{save === "error" ? "Kunde inte spara" : save === "saving" ? "Sparar …" : "Sparat på din Mac"}</small>
        </p>
        <button className="btn ghost" disabled={!chosen.length} onClick={() => go({ view: "wrapped" })}>Visa Wrapped</button>
        <button className="btn pri" disabled={!chosen.length} onClick={() => go({ view: "pick", id: chosen[0]?.id })}>Välj bilder</button>
      </footer>
    </div>
  );
}

function MomentTile({ m, on, toggle, open }: { m: Moment; on: boolean; toggle: () => void; open: () => void }) {
  return (
    <div className={`tile ${on ? "on" : ""}`} id={`t-${m.id}`}>
      <button className="pick" onClick={toggle} aria-pressed={on} aria-label={`${fmtShort(m.start)}, ${m.photos.length} bilder. ${on ? "Vald" : "Inte vald"}`}>
        <Thumb photo={m.best} size={240} />
        <span className="check" aria-hidden="true" />
        <span className="cap">
          <b>{fmtShort(m.start)}</b>
          {m.km > 50 ? `${nf(m.km)} km bort` : m.place || `${m.photos.length} bilder`}
        </span>
        <span className="n">{m.photos.length}</span>
      </button>
      <button className="open" onClick={open} aria-label="Öppna ögonblicket och välj bilder">Bilder</button>
    </div>
  );
}
