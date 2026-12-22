import type { RawLibrary, Selection } from "../domain/types";

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

export const api = {
  library: () => fetch("/api/library").then((r) => json<RawLibrary>(r)),
  selection: () => fetch("/api/selection").then((r) => json<Selection | null>(r)),
  saveSelection: (s: Selection) =>
    fetch("/api/selection", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) }).then((r) =>
      json<{ ok: boolean }>(r),
    ),
  thumb: (id: string, size: 240 | 480 | 720 = 240) => `/api/thumb/${encodeURIComponent(id)}?s=${size}`,
  video: (id: string) => `/api/video/${encodeURIComponent(id)}`,
  /** Ber servern hämta videon från iCloud i förväg. */
  prefetchVideo: (id: string) => fetch(`/api/video/${encodeURIComponent(id)}`, { method: "POST" }).catch(() => undefined),
  /** Skriver bildtexten till Photos. Svarar med felet om det inte gick. */
  setCaption: (id: string, text: string) =>
    fetch(`/api/caption/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) })
      .then(async (r) => (r.ok ? null : ((await r.json().catch(() => null))?.error as string | undefined) ?? `Fel ${r.status}`))
      .catch(() => "Servern svarar inte"),
  /** Gör ett album i Photos av bilderna, i den ordningen. Ersätter albumet från förra gången. */
  saveAlbum: (name: string, ids: string[]) =>
    fetch("/api/album", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, ids }) })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        return r.ok ? { count: body?.count as number, skipped: (body?.skipped as number) ?? 0 } : { error: (body?.error as string | undefined) ?? `Fel ${r.status}` };
      })
      .catch(() => ({ error: "Servern svarar inte" })),
  /** Visar bilden i Photos-appen. Svarar med felet om det inte gick. */
  reveal: (id: string) =>
    fetch(`/api/reveal/${encodeURIComponent(id)}`, { method: "POST" })
      .then(async (r) => (r.ok ? null : ((await r.json().catch(() => null))?.error as string | undefined) ?? `Fel ${r.status}`))
      .catch(() => "Servern svarar inte"),
  /** Felet bakom en video som inte gick att spela, t.ex. att Terminal saknar åtkomst till Bilder. */
  videoError: (id: string) =>
    fetch(`/api/video/${encodeURIComponent(id)}`, { headers: { Range: "bytes=0-0" } })
      .then(async (r) => (r.ok ? null : ((await r.json().catch(() => null))?.error as string | undefined) ?? `Fel ${r.status}`))
      .catch(() => "Servern svarar inte"),
};
