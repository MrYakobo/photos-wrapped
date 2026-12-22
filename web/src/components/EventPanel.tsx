import { useEffect, useRef, useState } from "react";
import { Thumb } from "./Thumb";
import { VideoPlayer } from "./VideoPlayer";
import { api } from "../api/client";
import { capitalize, fmtDuration, fmtLong, fmtSpan, MONTHS, nf, WEEKDAYS, weekdayIndex } from "../domain/dates";
import { eventTitle } from "../domain/events";
import { fmtRange, samePeople } from "../domain/topics";
import type { Event, Moment, Photo, Topic } from "../domain/types";
import { syncCaption, useCaptionStatus } from "../state/captionSync";
import type { SelectionAction } from "../state/selection";

interface Props {
  e: Event;
  events: Event[];
  included: boolean;
  chosen: string[];
  act: (a: SelectionAction) => void;
  prev?: Event;
  next?: Event;
  step: (d: -1 | 1) => void;
  close: () => void;
  /** Text på nästa-knappen när det inte finns fler valda händelser. */
  last?: string;
  topics: Topic[];
  topic?: Topic;
  topicOf: Map<string, Topic>;
  captions: Record<string, string>;
  /** Tangentbordet styr bilderna (efter Enter i listan). leave() går tillbaka till listan. */
  active: boolean;
  leave: () => void;
}

const STAR = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" /></svg>;

/** En öppen händelse: ta med den eller inte, lägg den i ett kapitel och välj vilka bilder som ska med. */
export function EventPanel({ e, events, included, chosen, act, prev, next, step, close, last, topics, topic, topicOf, captions, active, leave }: Props) {
  const byId = new Map(e.photos.map((p) => [p.id, p]));
  const [playing, setPlaying] = useState<Photo>();
  const [menu, setMenu] = useState<{ x: number; y: number; photo: Photo }>();
  const [notice, setNotice] = useState<string>();
  const openInPhotos = async (p: Photo) => {
    setNotice("Öppnar i Bilder …");
    const err = await api.reveal(p.id);
    setNotice(err ?? undefined);
  };
  const writeCaption = (p: Photo) => {
    if (!chosen.includes(p.id)) toggle(p.id);
    requestAnimationFrame(() => document.getElementById(`cap-${p.id}`)?.focus({ preventScroll: true }));
  };
  const toggle = (pid: string) => {
    // En vald video hämtas i förväg, så att den är klar när Wrapped visas.
    if (byId.get(pid)?.video && !chosen.includes(pid)) api.prefetchVideo(pid);
    act({ type: "togglePhoto", momentId: e.id, photoId: pid });
  };
  const videos = e.photos.filter((p) => p.video).length;
  const title = eventTitle(e);
  const when = e.days > 1 ? fmtRange(e.start, e.end) : fmtLong(e.start);
  const person = e.everyday ? undefined : samePeople(e, events, new Set()).slice(0, 1)[0];

  // Markören bland bilderna, i den ordning de visas.
  const order = e.moments.flatMap((m) => m.photos);
  const [at, setAt] = useState(order[0]?.id);
  useEffect(() => setAt(order[0]?.id), [e.id]);
  // Följ markören när den flyttas (inte när händelsen bara blir aktiv, t.ex. när man rullat hit).
  const prevAt = useRef(at);
  useEffect(() => {
    const moved = prevAt.current !== at;
    prevAt.current = at;
    if (!active || !at || !moved) return;
    // Första bilden: till händelsens början, så att rubriken och knapparna syns.
    if (at === order[0]?.id) document.getElementById(`ev-${e.id}`)?.scrollIntoView({ block: "start" });
    else document.getElementById(`p-${at}`)?.scrollIntoView({ block: "nearest" });
  }, [active, at]);

  // En bild i remsan med valda: rulla dit, blinka till och flytta markören dit.
  const show = (pid: string) => {
    setAt(pid);
    const el = document.getElementById(`p-${pid}`);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.remove("flash");
    void el.offsetWidth; // starta om animationen
    el.classList.add("flash");
  };

  useEffect(() => {
    if (!active) return;
    const caption = (pid: string) => requestAnimationFrame(() => document.getElementById(`cap-${pid}`)?.focus({ preventScroll: true }));
    const on = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if ((ev.target as HTMLElement).closest("input, textarea, select")) return;
      if (document.querySelector(".player, .keyhelp")) return;
      const i = Math.max(0, order.findIndex((p) => p.id === at));
      const p = order[i];
      const k = ev.key;
      if (k === "h" || k === "l") setAt(order[Math.min(order.length - 1, Math.max(0, i + (k === "l" ? 1 : -1)))].id);
      else if (k === "j" || k === "k") setAt(below(e.id, at, k === "j") ?? at);
      else if (k === "g") setAt(order[0].id);
      else if (k === "G") setAt(order[order.length - 1].id);
      else if (k === "x") toggle(p.id);
      else if (k === " ") {
        // Mellanslag väljer bilden och går direkt till textraden; på en vald bild väljs den bort.
        toggle(p.id);
        if (!chosen.includes(p.id)) caption(p.id);
      }
      else if (k === "i") {
        if (!chosen.includes(p.id)) toggle(p.id);
        caption(p.id);
      } else if (k === "p" && p.video) setPlaying(p);
      else if (k === "o") openInPhotos(p);
      else if (k === "Escape") leave();
      else return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  });

  return (
    <div className="mp">
      <div className="mp-head">
        <div className="mp-title">
          <p className="mp-label">{title}</p>
          <h2>{e.everyday ? `${e.days} vardagar` : when}</h2>
          <p>
            {e.days === 1 ? `${fmtSpan(e.start, e.end)} · ` : ""}{e.photos.length - videos} bilder
            {videos ? ` · ${videos} ${videos === 1 ? "video" : "videor"}` : ""}{e.place && e.place !== title ? ` · ${e.place}` : ""}
            {e.km > 50 ? ` · ${nf(e.km)} km hemifrån` : ""}
          </p>
        </div>
        <button className="icon" onClick={close} aria-label="Stäng händelsen">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>

      <div className="mp-actions">
        <button className={`btn sm ${included ? "ghost" : "pri"}`} onClick={() => act({ type: "toggleMoment", id: e.id, best: e.best.id })} aria-pressed={included}>
          {included ? "Ta bort ur Wrapped" : "Ta med i Wrapped"}
        </button>
        <select className="mp-topic" value={topic?.id ?? ""} aria-label="Slide i Wrapped"
          onChange={(ev) => {
            const v = ev.target.value;
            if (v === "__new") act({ type: "addTopic", topic: { id: `egen:${e.id}`, title: "", moments: [e.id] } });
            else act({ type: "setMomentTopic", momentId: e.id, topicId: v || null });
          }}>
          <option value="">Slide: {capitalize(fmtMonth(e))}</option>
          {topics.map((x) => <option key={x.id} value={x.id}>Slide: {x.title || "Namnlös"}</option>)}
          <option value="__new">Egen slide …</option>
        </select>
        <span className="mp-step">
          <button className="btn ghost sm" disabled={!prev} onClick={() => step(-1)} aria-label="Föregående valda händelse">‹</button>
          <button className="btn ghost sm" disabled={!next && !last} onClick={() => step(1)} aria-label={next ? "Nästa valda händelse" : last}>
            {next ? "›" : last ?? "›"}
          </button>
        </span>
      </div>

      {person && <SamePerson e={e} name={person.name} others={person.events} topic={topic} topicOf={topicOf} act={act} />}

      <div className="strip" aria-live="polite">
        {chosen.length ? (
          <>
            <span className="strip-n">{chosen.length} {chosen.length === 1 ? "vald" : "valda"}</span>
            {chosen.map((pid) => (
              <button key={pid} className={byId.get(pid)?.video ? "is-video" : ""} onClick={() => show(pid)} aria-label="Visa bilden">
                <Thumb photo={byId.get(pid)} size={240} eager />
              </button>
            ))}
          </>
        ) : (
          <span className="strip-hint">
            Inte med i Wrapped. Tryck på en bild för att ta med händelsen.
          </span>
        )}
      </div>

      {e.moments.map((m) => (
        <section key={m.id} className="burst">
          {(e.moments.length > 1 || e.days > 1) && <h3 className="divider">{dividerText(m, e)}</h3>}
          <div className="grid">
            {m.photos.map((p) => {
              const on = chosen.includes(p.id);
              return (
                <div key={p.id} id={`p-${p.id}`} className={`phc ${active && at === p.id ? "at" : ""}`}
                  onContextMenu={(ev) => {
                    ev.preventDefault();
                    setAt(p.id);
                    setMenu({ x: ev.clientX, y: ev.clientY, photo: p });
                  }}>
                <div className={`ph ${on ? "on" : ""}`}>
                  <button className="ph-pick" onClick={() => toggle(p.id)} aria-pressed={on}
                    aria-label={`${p.video ? `Video, ${fmtDuration(p.dur)}` : "Bild"}. ${on ? "Vald" : "Inte vald"}`}>
                    <Thumb photo={p} size={480} />
                  </button>
                  {p.id === e.best.id && <span className="star" title="Högst betyg">{STAR}</span>}
                  <span className="check" aria-hidden="true" />
                  {p.video && (
                    <button className="play" onClick={() => setPlaying(p)} aria-label={`Spela upp videon, ${fmtDuration(p.dur)}`}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                      {fmtDuration(p.dur)}
                    </button>
                  )}
                </div>
                {on && <CaptionField photo={p} text={captions[p.id] ?? ""} act={act} />}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {playing && <VideoPlayer photo={playing} close={() => setPlaying(undefined)} />}
      {menu && (
        <PhotoMenu {...menu} chosen={chosen.includes(menu.photo.id)} close={() => setMenu(undefined)}
          items={[
            ["Öppna i Bilder", () => openInPhotos(menu.photo)],
            [chosen.includes(menu.photo.id) ? "Välj bort" : "Välj", () => toggle(menu.photo.id)],
            ["Skriv en rad …", () => writeCaption(menu.photo)],
            ...(menu.photo.video ? [["Spela upp", () => setPlaying(menu.photo)] as [string, () => void]] : []),
          ]} />
      )}
      {notice && <p className="notice" role="status" onClick={() => setNotice(undefined)}>{notice}</p>}
    </div>
  );
}

const fmtMonth = (e: Event) => MONTHS[e.month];

/** Egen högerklicksmeny för en bild. Stängs med Esc, ett klick utanför eller när man rullar. */
export function PhotoMenu({ x, y, items, close }: { x: number; y: number; photo: Photo; chosen: boolean; items: [string, () => void][]; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    // Håll menyn inom fönstret.
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.min(x, innerWidth - r.width - 8), top: Math.min(y, innerHeight - r.height - 8) });
    ref.current?.querySelector("button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
    };
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    addEventListener("keydown", key, true);
    addEventListener("pointerdown", away, true);
    addEventListener("scroll", close, true);
    addEventListener("blur", close);
    return () => {
      removeEventListener("keydown", key, true);
      removeEventListener("pointerdown", away, true);
      removeEventListener("scroll", close, true);
      removeEventListener("blur", close);
    };
  }, [x, y, close]);
  return (
    <div ref={ref} className="ctx" role="menu" style={pos}>
      {items.map(([label, run]) => (
        <button key={label} role="menuitem" onClick={() => { close(); run(); }}>{label}</button>
      ))}
    </div>
  );
}

/** Egen text till en vald bild. Sparas i urvalet direkt och skrivs till bildtexten i Photos. */
export function CaptionField({ photo, text, act, wrap = false }: { photo: Photo; text: string; act: (a: SelectionAction) => void; wrap?: boolean }) {
  const status = useCaptionStatus(photo.id);
  // wrap: hela texten syns, på flera rader (men Enter gör fortfarande klart, texten blir en rad).
  const Field = (wrap ? "textarea" : "input") as "input";
  return (
    <>
      <Field className={`caption ${wrap ? "wrap" : ""}`} id={`cap-${photo.id}`} value={text} maxLength={200} placeholder="Skriv en rad …" {...(wrap ? { rows: 1 } : {})}
        aria-label="Bildtext, sparas i Bilder och visas i Wrapped"
        onChange={(ev) => {
          act({ type: "setCaption", photoId: photo.id, text: ev.target.value });
          syncCaption(photo, ev.target.value, 1500);
        }}
        onBlur={(ev) => syncCaption(photo, ev.target.value, 0)}
        onKeyDown={(ev) => {
          // Esc eller Enter: klart, tillbaka till bilderna.
          if (ev.key === "Escape" || ev.key === "Enter") {
            ev.preventDefault();
            ev.nativeEvent.stopImmediatePropagation();
            ev.currentTarget.blur();
          }
        }} />
      {status && (
        <small className={`cap-status ${status.state}`} role={status.state === "error" ? "alert" : undefined}>
          {status.state === "saving" ? "Sparar i Bilder …" : status.state === "saved" ? "✓ Sparad i Bilder"
            : status.state === "local" ? "Sparas bara i Fotoår: bilden finns i Delat med dig, inte i ditt bibliotek." : status.message}
        </small>
      )}
    </>
  );
}

/** Bilden rakt under (eller över) i panelen, efter hur rutnätet faktiskt ligger. */
function below(eventId: string, id: string | undefined, down: boolean): string | undefined {
  const me = id && document.getElementById(`p-${id}`);
  if (!me) return;
  const r = me.getBoundingClientRect();
  const all = [...document.querySelectorAll<HTMLElement>(`#ev-${CSS.escape(eventId)} .phc`)]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter((t) => (down ? t.r.top > r.top + 4 : t.r.top < r.top - 4));
  if (!all.length) return;
  const row = down ? Math.min(...all.map((t) => t.r.top)) : Math.max(...all.map((t) => t.r.top));
  const best = all.filter((t) => Math.abs(t.r.top - row) < 4).sort((a, b) => Math.abs(a.r.left - r.left) - Math.abs(b.r.left - r.left))[0];
  return best.el.id.slice(2);
}

/**
 * Andra händelser med samma person, som knappar av och på: en bockad händelse ligger på samma
 * slide som den här. Finns ingen egen slide än skapas en, med personens namn.
 */
function SamePerson({ e, name, others, topic, topicOf, act }: {
  e: Event; name: string; others: Event[]; topic?: Topic; topicOf: Map<string, Topic>; act: (a: SelectionAction) => void;
}) {
  const first = name.split(" ")[0];
  const on = (x: Event) => !!topic && topicOf.get(x.id)?.id === topic.id;
  const add = (ids: string[]) =>
    topic
      ? act({ type: "addTopic", topic: { ...topic, moments: ids } })
      : act({ type: "addTopic", topic: { id: `egen:${e.id}`, title: first, moments: [e.id, ...ids] } });
  const missing = others.filter((x) => !on(x));
  return (
    <div className="same">
      <p>
        <b>{first}</b> är med i {others.length} {others.length === 1 ? "händelse" : "händelser"} till.{" "}
        <small>
          {topic
            ? `Bockade ligger på samma slide som den här, ”${topic.title || "Namnlös"}”. Tryck för att lägga till eller ta bort.`
            : `Tryck på en för att samla den med den här händelsen på en egen slide, ”${first}”.`}
        </small>
      </p>
      <span className="same-list">
        {others.map((x) => {
          const elsewhere = !on(x) && topicOf.get(x.id);
          return (
            <button key={x.id} className={`chip ${on(x) ? "on" : ""}`} aria-pressed={on(x)} title={eventTitle(x)}
              onClick={() => (on(x) ? act({ type: "setMomentTopic", momentId: x.id, topicId: null }) : add([x.id]))}>
              <span className="tick" aria-hidden="true">{on(x) ? "✓" : "+"}</span>
              {fmtRange(x.start, x.end)} <small>{elsewhere ? `på ”${elsewhere.title || "Namnlös"}”` : x.place}</small>
            </button>
          );
        })}
        {missing.length > 1 && (
          <button className="link" onClick={() => add(missing.map((x) => x.id))}>
            {topic ? `Lägg till alla ${missing.length}` : `Samla alla ${others.length + 1} på en slide`}
          </button>
        )}
      </span>
    </div>
  );
}

/** Avdelare mellan ögonblicken: tid och ort, och dag om händelsen sträcker sig över flera. */
function dividerText(m: Moment, e: Event): string {
  const day = e.days > 1 ? `${capitalize(WEEKDAYS[weekdayIndex(m.start)]).slice(0, 3)} ${m.start.getDate()}/${m.start.getMonth() + 1} · ` : "";
  return `${day}${fmtSpan(m.start, m.end)}${m.place && m.place !== e.place ? ` · ${m.place}` : ""} · ${m.photos.length}`;
}
