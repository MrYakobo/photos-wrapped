import { useState } from "react";
import { Thumb } from "./Thumb";
import { VideoPlayer } from "./VideoPlayer";
import { api } from "../api/client";
import { capitalize, fmtDuration, fmtLong, fmtSpan, MONTHS, nf, WEEKDAYS, weekdayIndex } from "../domain/dates";
import { eventTitle } from "../domain/events";
import { fmtRange, samePeople } from "../domain/topics";
import type { Event, Moment, Photo, Topic } from "../domain/types";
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
}

const STAR = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" /></svg>;

/** En öppen händelse: ta med den eller inte, lägg den i ett kapitel och välj vilka bilder som ska med. */
export function EventPanel({ e, events, included, chosen, act, prev, next, step, close, last, topics, topic, topicOf }: Props) {
  const byId = new Map(e.photos.map((p) => [p.id, p]));
  const [playing, setPlaying] = useState<Photo>();
  const toggle = (pid: string) => {
    // En vald video hämtas i förväg, så att den är klar när Wrapped visas.
    if (byId.get(pid)?.video && !chosen.includes(pid)) api.prefetchVideo(pid);
    act({ type: "togglePhoto", momentId: e.id, photoId: pid });
  };
  const videos = e.photos.filter((p) => p.video).length;
  const title = eventTitle(e);
  const when = e.days > 1 ? fmtRange(e.start, e.end) : fmtLong(e.start);
  const person = e.everyday ? undefined : samePeople(e, events, new Set()).slice(0, 1)[0];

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
            if (v === "__new") act({ type: "addTopic", topic: { id: `egen:${e.id}`, title: "", moments: [e.id], quiet: false } });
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
              <button key={pid} className={byId.get(pid)?.video ? "is-video" : ""} onClick={() => toggle(pid)} aria-label="Ta bort ur urvalet">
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
                <div key={p.id} className={`ph ${on ? "on" : ""}`}>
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
              );
            })}
          </div>
        </section>
      ))}
      {playing && <VideoPlayer photo={playing} close={() => setPlaying(undefined)} />}
    </div>
  );
}

const fmtMonth = (e: Event) => MONTHS[e.month];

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
      : act({ type: "addTopic", topic: { id: `egen:${e.id}`, title: first, moments: [e.id, ...ids], quiet: false } });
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
