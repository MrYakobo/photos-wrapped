import { useEffect, useState } from "react";
import { api } from "../api/client";
import { hydrate } from "../domain/library";
import { buildMoments } from "../domain/moments";
import { computeStats, type YearStats } from "../domain/stats";
import type { Library, Moment } from "../domain/types";

export interface LibraryState {
  lib: Library;
  moments: Moment[];
  stats: YearStats;
}

type Status = { state: "loading" } | { state: "error"; message: string } | ({ state: "ready" } & LibraryState);

/** Hämtar året från servern och räknar fram ögonblick och statistik en gång. */
export function useLibrary(): Status {
  const [status, setStatus] = useState<Status>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    api
      .library()
      .then((raw) => {
        const lib = hydrate(raw);
        const moments = buildMoments(lib.photos, lib.home);
        if (alive) setStatus({ state: "ready", lib, moments, stats: computeStats(lib) });
      })
      .catch((e: unknown) => alive && setStatus({ state: "error", message: String(e) }));
    return () => {
      alive = false;
    };
  }, []);
  return status;
}
