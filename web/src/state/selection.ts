import type { Moment, Photo, Selection } from "../domain/types";

export type SelectionAction =
  | { type: "load"; selection: Selection }
  | { type: "toggleMoment"; id: string }
  | { type: "includeMoment"; id: string }
  | { type: "togglePhoto"; momentId: string; photoId: string };

export const emptySelection = (ids: string[] = []): Selection => ({
  version: 1,
  moments: Object.fromEntries(ids.map((id) => [id, []])),
});

export function selectionReducer(state: Selection, a: SelectionAction): Selection {
  switch (a.type) {
    case "load":
      return a.selection;
    case "toggleMoment": {
      const moments = { ...state.moments };
      if (a.id in moments) delete moments[a.id];
      else moments[a.id] = [];
      return { ...state, moments };
    }
    case "includeMoment":
      return a.id in state.moments ? state : { ...state, moments: { ...state.moments, [a.id]: [] } };
    case "togglePhoto": {
      const cur = state.moments[a.momentId] ?? [];
      const next = cur.includes(a.photoId) ? cur.filter((x) => x !== a.photoId) : [...cur, a.photoId];
      return { ...state, moments: { ...state.moments, [a.momentId]: next } };
    }
  }
}

/** Tar bort sådant som inte längre finns i biblioteket, t.ex. raderade bilder. */
export function reconcile(sel: Selection, moments: Moment[]): Selection {
  const byId = new Map(moments.map((m) => [m.id, m]));
  const out: Record<string, string[]> = {};
  for (const [id, photos] of Object.entries(sel.moments)) {
    const m = byId.get(id);
    if (!m) continue;
    const ids = new Set(m.photos.map((p) => p.id));
    out[id] = photos.filter((p) => ids.has(p));
  }
  return { version: 1, moments: out };
}

export const isIncluded = (sel: Selection, id: string) => id in sel.moments;

/** Valda bilder i ett ögonblick. Har man inte valt någon används den med högst betyg. */
export function chosenPhotos(sel: Selection, m: Moment): { photos: Photo[]; auto: boolean } {
  const ids = sel.moments[m.id] ?? [];
  if (!ids.length) return { photos: [m.best], auto: true };
  const byId = new Map(m.photos.map((p) => [p.id, p]));
  return { photos: ids.map((id) => byId.get(id)).filter((p): p is Photo => !!p), auto: false };
}

export function includedMoments(sel: Selection, moments: Moment[]): Moment[] {
  return moments.filter((m) => m.id in sel.moments);
}
