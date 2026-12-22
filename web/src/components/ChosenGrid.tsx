import { useState } from "react";
import { api } from "../api/client";
import { fmtShort } from "../domain/dates";
import { eventTitle } from "../domain/events";
import type { Event, Photo, Selection } from "../domain/types";
import type { SelectionAction } from "../state/selection";
import { AlbumButton } from "./AlbumButton";
import { CaptionField, PhotoMenu } from "./EventPanel";
import { Thumb } from "./Thumb";
import { VideoPlayer } from "./VideoPlayer";

type Filter = "all" | "with" | "without";

/**
 * Alla valda bilder i ett rutnät, slide för slide, med bildtexten under varje: för att se över
 * helheten och rätta texterna. Högerklick tar en till bilden i dess händelse.
 */
export function ChosenGrid({ year, chapters, sel, act, goToPhoto }: {
  year: number;
  chapters: { key: string; title: string; events: Event[] }[];
  sel: Selection;
  act: (a: SelectionAction) => void;
  goToPhoto: (eventId: string, photoId: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [menu, setMenu] = useState<{ x: number; y: number; photo: Photo; event: Event }>();
  const [playing, setPlaying] = useState<Photo>();
  const [notice, setNotice] = useState<string>();
  const captions = sel.captions ?? {};
  const has = (p: Photo) => !!captions[p.id]?.trim();

  const groups = chapters
    .map((c) => ({
      ...c,
      events: c.events
        .map((e) => {
          const ids = new Set(sel.moments[e.id] ?? []);
          const photos = e.moments.flatMap((m) => m.photos).filter((p) => ids.has(p.id));
          return { e, photos: photos.filter((p) => filter === "all" || (filter === "with") === has(p)) };
        })
        .filter((x) => x.photos.length),
    }))
    .filter((c) => c.events.length);
  const all = chapters.flatMap((c) => c.events.flatMap((e) => {
    const ids = new Set(sel.moments[e.id] ?? []);
    return e.moments.flatMap((m) => m.photos).filter((p) => ids.has(p.id));
  }));
  const withText = all.filter(has).length;

  const openInPhotos = async (p: Photo) => {
    setNotice("Öppnar i Bilder …");
    setNotice((await api.reveal(p.id)) ?? undefined);
  };

  return (
    <main className="chosen">
      <div className="chosen-head">
        <h1>Valda bilder</h1>
        <p>{all.length} bilder, {withText} med text. Skriv eller rätta texten direkt under bilden. Högerklicka för att gå till händelsen.</p>
        <AlbumButton year={year} photos={all} />
        <div className="seg" role="group" aria-label="Visa">
          {([["all", `Alla ${all.length}`], ["without", `Utan text ${all.length - withText}`], ["with", `Med text ${withText}`]] as [Filter, string][]).map(([f, label]) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{label}</button>
          ))}
        </div>
      </div>
      {!groups.length && <p className="chosen-empty">{all.length ? "Inga bilder här." : "Du har inte valt några bilder än."}</p>}
      {groups.map((c) => (
        <section key={c.key} id={`v-${c.key}`} className="chosen-ch">
          <h2>{c.title}</h2>
          <div className="grid">
            {c.events.flatMap(({ e, photos }) => photos.map((p, i) => (
              <div key={p.id} className="phc"
                onContextMenu={(ev) => {
                  ev.preventDefault();
                  setMenu({ x: ev.clientX, y: ev.clientY, photo: p, event: e });
                }}>
                <p className={`chosen-ev ${i ? "more" : ""}`} title={`${eventTitle(e)}, ${fmtShort(e.start)}`}>
                  <button className="link" onClick={() => goToPhoto(e.id, p.id)}>{fmtShort(e.start)} · {eventTitle(e)}</button>
                </p>
                <div className="ph on">
                  <button className="ph-pick" onClick={() => goToPhoto(e.id, p.id)} aria-label="Gå till bilden i händelsen">
                    <Thumb photo={p} size={480} />
                  </button>
                  {p.video && (
                    <button className="play" onClick={() => setPlaying(p)} aria-label="Spela upp videon">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                    </button>
                  )}
                </div>
                <CaptionField photo={p} text={captions[p.id] ?? ""} act={act} wrap />
              </div>
            )))}
          </div>
        </section>
      ))}
      {menu && (
        <PhotoMenu {...menu} chosen close={() => setMenu(undefined)}
          items={[
            ["Gå till händelsen", () => goToPhoto(menu.event.id, menu.photo.id)],
            ["Öppna i Bilder", () => openInPhotos(menu.photo)],
            ...(menu.photo.video ? [["Spela upp", () => setPlaying(menu.photo)] as [string, () => void]] : []),
            ["Välj bort", () => act({ type: "togglePhoto", momentId: menu.event.id, photoId: menu.photo.id })],
          ]} />
      )}
      {playing && <VideoPlayer photo={playing} close={() => setPlaying(undefined)} />}
      {notice && <p className="notice" role="status" onClick={() => setNotice(undefined)}>{notice}</p>}
    </main>
  );
}
