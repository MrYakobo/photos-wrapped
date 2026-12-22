import { useLibrary } from "./hooks/useLibrary";
import { useRoute } from "./hooks/useRoute";
import { useSelection } from "./hooks/useSelection";
import { Overview } from "./views/Overview";
import { Wrapped } from "./views/Wrapped";

export function App() {
  const data = useLibrary();
  const ready = data.state === "ready" ? data : null;
  const { sel, ready: selReady, save, act, undo, undoLabel } = useSelection(ready?.events ?? null);
  const [route, go] = useRoute();

  if (data.state === "error") {
    return (
      <div className="center">
        <h1>Kunde inte läsa bilderna</h1>
        <p>Kör <code>fotoar</code> i Terminal och ladda om sidan. ({data.message})</p>
      </div>
    );
  }
  if (!ready || !selReady) {
    return (
      <div className="center" aria-live="polite">
        <div className="spinner" aria-hidden="true" />
        <p>Läser ditt bildår …</p>
      </div>
    );
  }

  const { lib, events, stats } = ready;
  return (
    <>
      {lib.source === "demo" && <p className="demo-flag">Exempeldata</p>}
      {route.view !== "wrapped" && <Overview lib={lib} events={events} sel={sel} act={act} go={go} open={route.view === "overview" ? route.open : undefined}
        tab={route.view === "chosen" ? "chosen" : "events"} save={save} undo={undo} undoLabel={undoLabel} />}
      {route.view === "wrapped" && <Wrapped lib={lib} stats={stats} moments={events} sel={sel} go={go} />}
    </>
  );
}
