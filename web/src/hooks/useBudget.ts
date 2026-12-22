import { useCallback, useEffect, useState } from "react";

/** Ett mål för urvalet: hur många bilder, och hur lång tid man har. Klockan går att pausa. */
export interface Budget {
  photos: number;
  minutes: number;
  spentMs: number; // tid som gått under tidigare körningar
  since?: number; // när klockan startades, om den går
}

const read = (key: string): Budget | null => {
  try {
    const b = JSON.parse(localStorage.getItem(key) ?? "null");
    return b && typeof b.photos === "number" && typeof b.minutes === "number" ? b : null;
  } catch {
    return null;
  }
};

/** Sparas i webbläsaren, per år, så att klockan finns kvar om man laddar om. */
export function useBudget(year: number) {
  const key = `fotoar-mal-${year}`;
  const [budget, setBudget] = useState<Budget | null>(() => read(key));
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (budget) localStorage.setItem(key, JSON.stringify(budget));
    else localStorage.removeItem(key);
  }, [budget, key]);

  const running = !!budget?.since;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const spent = budget ? budget.spentMs + (budget.since ? now - budget.since : 0) : 0;

  const toggle = useCallback(() => {
    setNow(Date.now());
    setBudget((b) => {
      if (!b) return b;
      const t = Date.now();
      return b.since ? { ...b, spentMs: b.spentMs + (t - b.since), since: undefined } : { ...b, since: t };
    });
  }, []);

  const set = useCallback((photos: number, minutes: number, start: boolean) => {
    setNow(Date.now());
    setBudget((b) => {
      const spentMs = b ? b.spentMs + (b.since ? Date.now() - b.since : 0) : 0;
      return { photos, minutes, spentMs, since: start ? Date.now() : undefined };
    });
  }, []);

  const resetClock = useCallback(() => setBudget((b) => (b ? { ...b, spentMs: 0, since: undefined } : b)), []);
  const clear = useCallback(() => setBudget(null), []);

  return { budget, spent, running, toggle, set, resetClock, clear };
}
