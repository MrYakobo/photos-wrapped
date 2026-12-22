import { useState } from "react";
import type { useBudget } from "../hooks/useBudget";

type B = ReturnType<typeof useBudget>;

const clock = (ms: number) => {
  const s = Math.round(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = h ? `${h}:${String(m).padStart(2, "0")}` : String(m);
  return `${mm}:${String(sec).padStart(2, "0")}`;
};

/**
 * Målet i listen: valda bilder av målet, tid kvar och om man ligger i fas.
 * "I fas" betyder att man valt minst så stor del av bilderna som det gått av tiden.
 */
export function BudgetBar({ b, chosen }: { b: B; chosen: number }) {
  const [editing, setEditing] = useState(false);
  const { budget, spent, running, toggle } = b;

  if (!budget) {
    return (
      <>
        <button className="btn ghost sm budget-set" onClick={() => setEditing(true)}>
          <ClockIcon /> <span className="wide">Sätt ett mål</span>
        </button>
        {editing && <BudgetForm b={b} close={() => setEditing(false)} />}
      </>
    );
  }

  const total = budget.minutes * 60_000;
  const left = total - spent;
  const timeShare = Math.min(1, spent / total);
  const photoShare = Math.min(1, chosen / budget.photos);
  const expected = Math.round(budget.photos * timeShare);
  const diff = chosen - expected;
  const done = chosen >= budget.photos;
  const state = done ? "done" : left <= 0 ? "over" : spent === 0 ? "idle" : diff >= 0 ? "ahead" : "behind";
  const note = {
    done: chosen > budget.photos ? `${chosen - budget.photos} för många` : "Klart!",
    over: "Tiden är ute",
    idle: "Starta klockan",
    ahead: diff > 0 ? `${diff} före` : "I fas",
    behind: `${-diff} efter`,
  }[state];

  return (
    <>
      <div className={`budget ${state}`}>
        <button className="budget-main" onClick={() => setEditing(true)} title="Ändra målet">
          <span className="budget-row">
            <b>{chosen}</b>/{budget.photos} bilder
            <span className="budget-time">{left < 0 ? `+${clock(left)}` : clock(left)}</span>
          </span>
          <span className="budget-bars" aria-hidden="true">
            <i className="p" style={{ transform: `scaleX(${photoShare})` }} />
            <i className="t" style={{ transform: `scaleX(${timeShare})` }} />
          </span>
          <small>{note}</small>
        </button>
        <button className="icon budget-play" onClick={toggle} aria-label={running ? "Pausa klockan" : "Starta klockan"} title={`${running ? "Pausa" : "Starta"} (t)`}>
          {running ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" className="fill" /></svg>}
        </button>
      </div>
      {editing && <BudgetForm b={b} close={() => setEditing(false)} />}
    </>
  );
}

function BudgetForm({ b, close }: { b: B; close: () => void }) {
  const [photos, setPhotos] = useState(String(b.budget?.photos ?? 100));
  const [minutes, setMinutes] = useState(String(b.budget?.minutes ?? 60));
  const p = Math.max(1, Math.round(Number(photos) || 0));
  const m = Math.max(1, Math.round(Number(minutes) || 0));
  const ok = Number(photos) > 0 && Number(minutes) > 0;
  const save = (start: boolean) => {
    if (!ok) return;
    b.set(p, m, start);
    close();
  };
  return (
    <div className="keyhelp" role="dialog" aria-label="Mål för urvalet" onClick={close}
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); close(); }
      }}>
      <form className="keyhelp-in budget-form" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); save(!b.budget || b.running || !b.budget.spentMs); }}>
        <h2>Mål för urvalet</h2>
        <div className="budget-fields">
          <label>
            <span>Antal bilder</span>
            <input type="number" min={1} inputMode="numeric" value={photos} onChange={(e) => setPhotos(e.target.value)} autoFocus />
          </label>
          <label>
            <span>Tid, minuter</span>
            <input type="number" min={1} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>
        </div>
        {ok && <p className="budget-pace">Det blir ungefär {p / m >= 1 ? `${Math.round((p / m) * 10) / 10} bilder i minuten` : `en bild var ${Math.round((m / p) * 10) / 10}:e minut`}.</p>}
        <div className="budget-btns">
          <button className="btn pri sm" type="submit" disabled={!ok}>{b.budget ? "Spara" : "Starta klockan"}</button>
          {!b.budget && <button className="btn ghost sm" type="button" disabled={!ok} onClick={() => save(false)}>Spara utan att starta</button>}
          {b.budget && b.spent > 0 && <button className="link" type="button" onClick={() => { b.resetClock(); close(); }}>Nollställ klockan</button>}
          {b.budget && <button className="link" type="button" onClick={() => { b.clear(); close(); }}>Ta bort målet</button>}
        </div>
      </form>
    </div>
  );
}

const ClockIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="clock"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2.5h6" /></svg>
);
