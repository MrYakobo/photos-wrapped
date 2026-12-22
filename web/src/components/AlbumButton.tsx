import { useState } from "react";
import { api } from "../api/client";
import type { Photo } from "../domain/types";

type State = { state: "idle" } | { state: "saving" } | { state: "done"; count: number; skipped: number } | { state: "error"; message: string };

/** Sparar Wrapped som ett album i Bilder, med bilderna i tidsordning. */
export function AlbumButton({ year, photos }: { year: number; photos: Photo[] }) {
  const [s, setS] = useState<State>({ state: "idle" });
  const name = `Fotoår ${year}`;
  const ids = [...new Map(photos.map((p) => [p.id, p])).values()].sort((a, b) => a.date.getTime() - b.date.getTime()).map((p) => p.id);
  const save = async () => {
    setS({ state: "saving" });
    const r = await api.saveAlbum(name, ids);
    setS("error" in r ? { state: "error", message: r.error! } : { state: "done", count: r.count, skipped: r.skipped });
  };
  return (
    <div className="album">
      <button className="btn sm album-btn" onClick={save} disabled={s.state === "saving" || !ids.length}>
        {s.state === "saving" ? "Gör albumet …" : s.state === "done" ? "Spara albumet igen" : "Spara som album i Bilder"}
      </button>
      <small aria-live="polite">
        {s.state === "done" ? `✓ ”${name}” finns nu i Bilder, med ${s.count} bilder.${s.skipped ? ` ${s.skipped} kom inte med: de finns bara i Delat med dig och måste sparas i biblioteket först.` : ""}`
          : s.state === "error" ? s.message
          : s.state === "saving" ? "Det kan ta en stund om Bilder behöver startas."
          : `${ids.length} bilder i tidsordning. Sparar du igen ersätts albumet; bilderna rörs inte.`}
      </small>
    </div>
  );
}
