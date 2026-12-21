import { useEffect, useState } from "react";

export type Route = { view: "overview"; focus?: string } | { view: "pick"; id?: string } | { view: "wrapped" };

/** Enkel routing på #-delen av adressen: #/, #/valj/<id>, #/wrapped */
export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "valj") return { view: "pick", id: parts[1] };
  if (parts[0] === "wrapped") return { view: "wrapped" };
  return { view: "overview", focus: parts[0] === "oversikt" ? parts[1] : undefined };
}

export function href(r: Route): string {
  if (r.view === "pick") return r.id ? `#/valj/${encodeURIComponent(r.id)}` : "#/valj";
  if (r.view === "wrapped") return "#/wrapped";
  return r.focus ? `#/oversikt/${encodeURIComponent(r.focus)}` : "#/";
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
