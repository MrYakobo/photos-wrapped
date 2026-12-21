import { useEffect, useReducer, useRef, useState } from "react";
import { api } from "../api/client";
import { suggest } from "../domain/moments";
import type { Moment } from "../domain/types";
import { emptySelection, reconcile, selectionReducer, type SelectionAction } from "../state/selection";

export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * Urvalet sparas på Macen (~/.fotoar/urval-ÅR.json), så att det finns kvar nästa gång.
 * Första gången fylls det med appens förslag.
 */
export function useSelection(moments: Moment[] | null) {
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
        const s = stored ? reconcile(stored, moments) : emptySelection(suggest(moments));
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

  const act = (a: SelectionAction) => dispatch(a);
  return { sel, ready, save, act };
}
