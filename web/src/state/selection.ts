import type { Moment, Photo, Selection, Topic } from "../domain/types";

export type SelectionAction =
  | { type: "load"; selection: Selection }
  | { type: "toggleMoment"; id: string; best?: string } // best: bilden som förväljs när händelsen tas med
  | { type: "includeMoment"; id: string; best: string }
  | { type: "togglePhoto"; momentId: string; photoId: string }
  | { type: "includeMany"; items: { id: string; best: string }[] }
  | { type: "addTopic"; topic: Topic }
  | { type: "dismissSuggestion"; key: string }
  | { type: "renameTopic"; id: string; title: string }
  | { type: "setCaption"; photoId: string; text: string }
  | { type: "removeTopic"; id: string }
  | { type: "setMomentTopic"; momentId: string; topicId: string | null };

/** Lägger ögonblicken i ämnet och tar bort dem ur andra ämnen. Tomma ämnen försvinner. */
function placeIn(topics: Topic[], ids: string[], into: Topic | null): Topic[] {
  const move = new Set(ids);
  const rest = topics.map((x) => ({ ...x, moments: x.moments.filter((id) => !move.has(id)) }));
  const next = into
    ? rest.some((x) => x.id === into.id)
      ? rest.map((x) => (x.id === into.id ? { ...x, moments: [...x.moments, ...ids] } : x))
      : [...rest, { ...into, moments: [...ids] }]
    : rest;
  return next.filter((x) => x.moments.length > 0);
}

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
      else moments[a.id] = a.best ? [a.best] : [];
      return { ...state, moments };
    }
    case "includeMoment":
      return a.id in state.moments ? state : { ...state, moments: { ...state.moments, [a.id]: [a.best] } };
    case "togglePhoto": {
      const cur = state.moments[a.momentId] ?? [];
      const next = cur.includes(a.photoId) ? cur.filter((x) => x !== a.photoId) : [...cur, a.photoId];
      // En händelse är med så länge minst en bild är vald.
      if (!next.length) {
        const { [a.momentId]: _, ...rest } = state.moments;
        return { ...state, moments: rest };
      }
      return { ...state, moments: { ...state.moments, [a.momentId]: next } };
    }
    case "includeMany": {
      const moments = { ...state.moments };
      a.items.forEach(({ id, best }) => (moments[id] ??= [best]));
      return { ...state, moments };
    }
    case "addTopic":
      return { ...state, topics: placeIn(state.topics ?? [], a.topic.moments, a.topic) };
    case "dismissSuggestion":
      return { ...state, dismissed: [...new Set([...(state.dismissed ?? []), a.key])] };
    case "renameTopic":
      return { ...state, topics: (state.topics ?? []).map((x) => (x.id === a.id ? { ...x, title: a.title } : x)) };
    case "setCaption": {
      const captions = { ...state.captions };
      const text = a.text.slice(0, 200);
      if (text.trim()) captions[a.photoId] = text;
      else delete captions[a.photoId];
      return { ...state, captions };
    }
    case "removeTopic":
      return { ...state, topics: (state.topics ?? []).filter((x) => x.id !== a.id) };
    case "setMomentTopic": {
      const topics = state.topics ?? [];
      const into = a.topicId ? topics.find((x) => x.id === a.topicId) ?? null : null;
      return { ...state, topics: placeIn(topics, [a.momentId], into) };
    }
  }
}

/**
 * Anpassar ett sparat urval till dagens ögonblick. Ett ögonblicks id är id:t på en av dess
 * bilder, så om uppdelningen ändrats (t.ex. när videor kom med och slog ihop två ögonblick)
 * flyttas valet till ögonblicket som nu innehåller den bilden. Det som inte längre finns,
 * t.ex. raderade bilder, tas bort.
 */
export function reconcile(sel: Selection, moments: Pick<Moment, "id" | "photos" | "best">[]): Selection {
  const byId = new Map(moments.map((m) => [m.id, m]));
  const byPhoto = new Map(moments.flatMap((m) => m.photos.map((p) => [p.id, m] as const)));
  const find = (id: string) => byId.get(id) ?? byPhoto.get(id);
  const out: Record<string, string[]> = {};
  for (const [id, photos] of Object.entries(sel.moments)) {
    const m = find(id);
    if (!m) continue;
    const ids = new Set(m.photos.map((p) => p.id));
    out[m.id] = [...new Set([...(out[m.id] ?? []), ...photos.filter((p) => ids.has(p))])];
  }
  // En vald händelse har alltid minst en vald bild; annars förväljs den med högst betyg.
  for (const id of Object.keys(out)) if (!out[id].length) out[id] = [byId.get(id)!.best.id];
  // Samma sak för ämnena; ett ögonblick hör till högst ett ämne, det första.
  const seen = new Set<string>();
  const topics = (sel.topics ?? [])
    .map((x) => ({
      id: x.id,
      title: x.title,
      moments: [...new Set(x.moments.map((id) => find(id)?.id).filter((id): id is string => !!id))].filter((id) => !seen.has(id) && !!seen.add(id)),
    }))
    .filter((x) => x.moments.length > 0);
  // Bildtexterna i Photos gäller; de skrivs dit när man ändrar dem (se captionSync).
  const fromPhotos = Object.fromEntries(moments.flatMap((m) => m.photos).filter((p) => p.caption).map((p) => [p.id, p.caption!]));
  return { version: 1, moments: out, topics, dismissed: sel.dismissed ?? [], captions: { ...sel.captions, ...fromPhotos } };
}

/** Ämnet ögonblicket hör till, per ögonblicks-id. */
export const topicIndex = (sel: Selection) => new Map((sel.topics ?? []).flatMap((x) => x.moments.map((id) => [id, x] as const)));

export const isIncluded = (sel: Selection, id: string) => id in sel.moments;

/** Valda bilder i ett ögonblick. Har man inte valt någon används den med högst betyg. */
export function chosenPhotos(sel: Selection, m: Moment): { photos: Photo[]; auto: boolean } {
  const ids = sel.moments[m.id] ?? [];
  if (!ids.length) return { photos: [m.best], auto: true };
  const byId = new Map(m.photos.map((p) => [p.id, p]));
  return { photos: ids.map((id) => byId.get(id)).filter((p): p is Photo => !!p), auto: false };
}

export function includedMoments<T extends { id: string }>(sel: Selection, moments: T[]): T[] {
  return moments.filter((m) => m.id in sel.moments);
}
