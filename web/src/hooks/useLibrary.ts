import { useEffect, useState } from "react";
import { api } from "../api/client";
import { hydrate } from "../domain/library";
import { buildEvents } from "../domain/events";
import { buildMoments } from "../domain/moments";
import { computeStats, type YearStats } from "../domain/stats";
import type { Event, Library } from "../domain/types";

export interface LibraryState {
  lib: Library;
  events: Event[]; // det man väljer och öppnar; ögonblicken finns inuti
  stats: YearStats;
}

type Status = { state: "loading" } | { state: "error"; message: string } | ({ state: "ready" } & LibraryState);

/** Hämtar året från servern och räknar fram händelser och statistik en gång. */
export function useLibrary(): Status {
  const [status, setStatus] = useState<Status>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    api
      .library()
      .then((raw) => {
        const lib = hydrate(raw);
        const events = buildEvents(buildMoments(lib.photos, lib.home));
        if (alive) setStatus({ state: "ready", lib, events, stats: computeStats(lib) });
      })
      .catch((e: unknown) => alive && setStatus({ state: "error", message: String(e) }));
    return () => {
      alive = false;
    };
  }, []);
  return status;
}
