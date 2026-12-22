import { useSyncExternalStore } from "react";
import { api } from "../api/client";
import type { Photo } from "../domain/types";

/**
 * Skriver bildtexter till Photos: en kort stund efter att man slutat skriva, eller direkt när
 * man lämnar fältet. Bara det som ändrats skickas, och en text i taget per bild.
 */
export type CaptionStatus = { state: "saving" } | { state: "saved" } | { state: "local" } | { state: "error"; message: string };

const sent = new Map<string, string>(); // senaste texten som finns i Photos
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const busy = new Set<string>();
const pending = new Map<string, string>();
const status = new Map<string, CaptionStatus>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());
const setStatus = (id: string, s: CaptionStatus | undefined) => {
  if (s) status.set(id, s);
  else status.delete(id);
  notify();
};

async function send(id: string, text: string) {
  if (busy.has(id)) {
    pending.set(id, text); // skickas när den förra är klar
    return;
  }
  if (sent.get(id) === text) return;
  busy.add(id);
  setStatus(id, { state: "saving" });
  const error = await api.setCaption(id, text);
  busy.delete(id);
  if (error) setStatus(id, { state: "error", message: error });
  else {
    sent.set(id, text);
    setStatus(id, { state: "saved" });
  }
  const next = pending.get(id);
  pending.delete(id);
  if (next !== undefined) send(id, next);
}

export function syncCaption(photo: Photo, text: string, delay: number) {
  // En bild som bara finns i "Delat med dig" kan inte få bildtext i Photos; texten finns kvar i Fotoår.
  if (photo.shared_only) {
    setStatus(photo.id, { state: "local" });
    return;
  }
  if (!sent.has(photo.id)) sent.set(photo.id, photo.caption ?? "");
  clearTimeout(timers.get(photo.id));
  const t = text.trim();
  if (sent.get(photo.id) === t && !busy.has(photo.id)) return;
  timers.set(photo.id, setTimeout(() => send(photo.id, t), delay));
}

export function useCaptionStatus(id: string): CaptionStatus | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status.get(id),
  );
}
