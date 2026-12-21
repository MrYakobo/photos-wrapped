import { useEffect, useState } from "react";
import { api } from "../api/client";
import { fmtLong } from "../domain/dates";
import type { Photo } from "../domain/types";

/** Spelar en video över allt annat. Esc eller klick utanför stänger. */
export function VideoPlayer({ photo, close }: { photo: Photo; close: () => void }) {
  const [state, setState] = useState<"loading" | "ready" | string>("loading");

  useEffect(() => {
    // Fånga tangenterna innan översikten gör det, så att Esc bara stänger spelaren.
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (["Escape", "ArrowLeft", "ArrowRight"].includes(e.key)) e.stopImmediatePropagation();
    };
    addEventListener("keydown", on, true);
    return () => removeEventListener("keydown", on, true);
  }, [close]);

  const failed = state !== "loading" && state !== "ready";
  return (
    <div className="player" role="dialog" aria-modal="true" aria-label={`Video från ${fmtLong(photo.date)}`} onClick={close}>
      <div className="player-in" onClick={(e) => e.stopPropagation()}>
        {failed ? (
          <p className="player-msg">{state}</p>
        ) : (
          <video src={api.video(photo.id)} poster={api.thumb(photo.id, 720)} controls autoPlay playsInline
            onCanPlay={() => setState("ready")}
            onError={() => api.videoError(photo.id).then((err) => setState(err ?? "Videon gick inte att spela upp i den här webbläsaren."))} />
        )}
        {state === "loading" && <p className="player-msg wait">Hämtar videon från iCloud …</p>}
      </div>
      <button className="icon player-close" onClick={close} aria-label="Stäng videon">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  );
}
