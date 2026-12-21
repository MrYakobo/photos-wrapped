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
};
