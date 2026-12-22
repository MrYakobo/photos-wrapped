import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { api } from "../api/client";
import { suggest } from "../domain/moments";
import type { Event } from "../domain/types";
import type { Selection } from "../domain/types";
import { emptySelection, reconcile, selectionReducer, type SelectionAction } from "../state/selection";

export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * Urvalet sparas på Macen (~/.fotoar/urval-ÅR.json), så att det finns kvar nästa gång.
 * Första gången fylls det med appens förslag.
 */
export function useSelection(moments: Event[] | null) {
  const [sel, dispatch] = useReducer(selectionReducer, emptySelection());
  const [ready, setReady] = useState(false);
  const [save, setSave] = useState<SaveState>("idle");
  const loaded = useRef(false);

  useEffect(() => {
    if (!moments || loaded.current) return;
    loaded.current = true;
    api
      .selection()
      .catch(() => null)
      .then((stored) => {
        const s = reconcile(stored ?? emptySelection(suggest(moments.filter((e) => !e.everyday))), moments);
        dispatch({ type: "load", selection: s });
        setReady(true);
      });
  }, [moments]);

  useEffect(() => {
    if (!ready) return;
    setSave("saving");
    const t = setTimeout(() => {
      api
        .saveSelection(sel)
        .then(() => setSave("saved"))
        .catch(() => setSave("error"));
    }, 400);
    return () => clearTimeout(t);
  }, [sel, ready]);

  // Ångra: tidigare lägen, senaste sist. Att skriva ett namn bokstav för bokstav räknas som en ändring.
  const history = useRef<{ sel: Selection; what: string; key: string }[]>([]);
  const [undoLabel, setUndoLabel] = useState<string>();
  const selRef = useRef(sel);
  selRef.current = sel;

  const act = useCallback((a: SelectionAction) => {
    const key = a.type === "renameTopic" ? `rename:${a.id}` : a.type === "setCaption" ? `caption:${a.photoId}` : `${a.type}:${Math.random()}`;
    const last = history.current[history.current.length - 1];
    if (!last || last.key !== key) {
      history.current = [...history.current.slice(-49), { sel: selRef.current, what: describe(a), key }];
      setUndoLabel(describe(a));
    }
    dispatch(a);
  }, []);

  const undo = useCallback(() => {
    const last = history.current.pop();
    if (!last) return;
    dispatch({ type: "load", selection: last.sel });
    setUndoLabel(history.current[history.current.length - 1]?.what);
  }, []);

  return { sel, ready, save, act, undo, undoLabel };
}

/** Kort beskrivning av en ändring, för Ångra-knappen. */
function describe(a: SelectionAction): string {
  switch (a.type) {
    case "toggleMoment": case "includeMoment": return "valet";
    case "togglePhoto": return "bildvalet";
    case "includeMany": return "ta med alla";
    case "addTopic": return a.topic.moments.length > 1 ? `${a.topic.moments.length} händelser i slide` : "ny slide";
    case "dismissSuggestion": return "nej tack";
    case "renameTopic": return "namnbytet";
    case "setCaption": return "texten";
    case "removeTopic": return "upplöst slide";
    case "setMomentTopic": return a.topicId ? "flytt till slide" : "flytt till månaden";
    default: return "ändringen";
  }
}
