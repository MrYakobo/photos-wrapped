import { useEffect, useState } from "react";

export type Route = { view: "overview"; open?: string } | { view: "chosen" } | { view: "wrapped" };

/**
 * Enkel routing på #-delen av adressen: #/, #/valj/<id> (ögonblick öppet), #/wrapped.
 * Gamla #/oversikt/<id> öppnar samma ögonblick.
 */
export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "wrapped") return { view: "wrapped" };
  if (parts[0] === "valda") return { view: "chosen" };
  if (parts[0] === "valj" || parts[0] === "oversikt") return { view: "overview", open: parts[1] };
  return { view: "overview" };
}

export function href(r: Route): string {
  if (r.view === "wrapped") return "#/wrapped";
  if (r.view === "chosen") return "#/valda";
  return r.open ? `#/valj/${encodeURIComponent(r.open)}` : "#/";
}

export function useRoute(): [Route, (r: Route, replace?: boolean) => void] {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash));
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const go = (r: Route, replace = false) => {
    const h = href(r);
    if (replace) {
      history.replaceState(null, "", h);
      setRoute(parseRoute(h));
    } else location.hash = h;
  };
  return [route, go];
}
