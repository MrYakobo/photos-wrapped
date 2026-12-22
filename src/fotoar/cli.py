"""Kommandoraden: fotoar [--year ÅR] [--demo] [--port PORT] [--no-open]"""
from __future__ import annotations

import argparse
import datetime as dt
import os
import subprocess
import sys
import threading
import webbrowser
from concurrent.futures import ThreadPoolExecutor

from .library import LibraryError, load_photos
from .server import App, serve
from .store import SelectionStore
from .thumbs import Thumbs
from .albums import Albums
from .captions import Captions
from .videos import Videos

HOME = os.path.expanduser("~/.fotoar")


def warm(app: App) -> None:
    """Gör miniatyrer i förväg för de bästa bilderna varje dag."""
    best: dict[str, list] = {}
    for p in app.lib.photos:
        if not p.video:
            best.setdefault(p.t[:10], []).append(p)
    pick = [p for ps in best.values() for p in sorted(ps, key=lambda p: -p.score)[:4]]
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(lambda p: app.thumbs.get(p, 240), pick))


def main() -> None:
    today = dt.date.today()
    ap = argparse.ArgumentParser(prog="fotoar", description="Wrapped för kamerarullen, lokalt på Macen.")
    ap.add_argument("--year", type=int, default=today.year if today.month >= 3 else today.year - 1)
    ap.add_argument("--demo", action="store_true", help="kör med påhittade bilder")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-open", action="store_true", help="öppna inte webbläsaren")
    a = ap.parse_args()

    print(f"Fotoår – läser {'exempelbilder' if a.demo else 'Photos-biblioteket'} för {a.year} …")
    if a.demo:
        from .demo import load_demo
        lib = load_demo(a.year)
    else:
        try:
            lib = load_photos(a.year)
        except LibraryError as e:
            if sys.platform == "darwin":
                subprocess.run(["open", "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"],
                               capture_output=True)
            sys.exit(f"\n{e}\nGe Terminal fullständig skivåtkomst under Systeminställningar → Integritet och "
                     "säkerhet → Fullständig skivåtkomst, starta om Terminal och försök igen.")
    if not lib.photos:
        sys.exit(f"Hittade inga bilder från {a.year}.")
    print(f"{len(lib.photos)} bilder och videor, {lib.screenshots} skärmdumpar.")

    store = SelectionStore(None if a.demo else os.path.join(HOME, f"urval-{a.year}.json"))
    app = App(lib, Thumbs(os.path.join(HOME, "cache"), demo=a.demo), store,
              Videos(os.path.join(HOME, "video"), demo=a.demo), captions=Captions(demo=a.demo),
              albums=Albums(None if a.demo else os.path.join(HOME, f"album-{a.year}.json"), demo=a.demo))
    srv = serve(app, a.port)
    if not srv:
        sys.exit("Hittade ingen ledig port.")
    url = f"http://localhost:{srv.server_port}/"
    threading.Thread(target=warm, args=(app,), daemon=True).start()
    print(f"\nÖppna {url}\nLåt fönstret vara öppet. Stoppa med Ctrl+C.")
    if not a.no_open:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nHejdå!")
