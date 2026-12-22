"""En liten HTTP-server som bara lyssnar på den här datorn.

API:
  GET  /api/library          alla bilder för året (utan själva bilderna)
  GET  /api/thumb/<id>?s=240 en miniatyr, 240 eller 720 px (för video: en stillbild)
  GET  /api/video/<id>       videon, med stöd för Range (hämtas från iCloud vid behov)
  POST /api/video/<id>       börja hämta videon i bakgrunden
  GET  /api/selection        sparat urval, eller null
  PUT  /api/selection        spara urval
Allt annat serveras från den byggda React-appen i web/.
"""
from __future__ import annotations

import json
import mimetypes
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Optional
from urllib.parse import parse_qs, urlparse

from .library import Library
from .store import SelectionStore
from .thumbs import Thumbs
from .albums import AlbumError, Albums
from .captions import CaptionError, Captions
from .reveal import RevealError, reveal
from .videos import VideoError, Videos

WEB = os.path.join(os.path.dirname(__file__), "web")
SHARED_ONLY = (
    "Den här bilden finns bara i Delat med dig. Spara den i ditt bibliotek i Bilder först "
    "(högerklicka på den › Spara i biblioteket), så går det."
)
ALLOWED_HOSTS = ("localhost", "127.0.0.1")


class App:
    def __init__(self, lib: Library, thumbs: Thumbs, store: SelectionStore, videos: Optional[Videos] = None,
                 web_dir: str = WEB, captions: Optional[Captions] = None, albums: Optional[Albums] = None):
        self.lib = lib
        self.photos = lib.by_id()
        self.thumbs = thumbs
        self.videos = videos
        self.store = store
        self.web = os.path.realpath(web_dir)
        self.captions = captions or Captions(demo=True)
        self.albums = albums or Albums(None, demo=True)
        self._library_json: Optional[bytes] = None

    @property
    def library_json(self) -> bytes:
        # Görs om när en bildtext ändrats, så att en omladdning visar den nya texten.
        if self._library_json is None:
            self._library_json = json.dumps(self.lib.to_json(), ensure_ascii=False).encode()
        return self._library_json

    def set_caption(self, pid: str, text: str) -> None:
        photo = self.photos[pid]
        self.captions.write(pid, text)
        photo.caption = text
        self._library_json = None


def make_handler(app: App):
    class Handler(BaseHTTPRequestHandler):
        server_version = "Fotoar"

        def _send(self, code: int, body: bytes, ctype: str, cache: str = "no-store"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, code: int, obj):
            self._send(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8")

        def _host_ok(self) -> bool:
            # Skydd mot DNS-rebinding: svara bara på anrop till localhost.
            host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]")
            return host in ALLOWED_HOSTS

        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            if not self._host_ok():
                return self._send(403, b"Forbidden", "text/plain")
            url = urlparse(self.path)
            path = url.path
            if path == "/api/library":
                return self._send(200, app.library_json, "application/json; charset=utf-8")
            if path == "/api/selection":
                return self._json(200, app.store.load())
            if path.startswith("/api/thumb/"):
                photo = app.photos.get(path[len("/api/thumb/"):])
                if not photo:
                    return self._send(404, b"Not found", "text/plain")
                try:
                    size = int(parse_qs(url.query).get("s", ["240"])[0])
                except ValueError:
                    size = 240
                res = app.thumbs.get(photo, size)
                if not res:
                    return self._send(404, b"No thumbnail", "text/plain")
                return self._send(200, res[0], res[1], "private, max-age=604800")
            if path.startswith("/api/video/"):
                return self._video(path[len("/api/video/"):])
            if path.startswith("/api/"):
                return self._send(404, b"Not found", "text/plain")
            return self._static(path)

        def do_POST(self):
            path = urlparse(self.path).path
            if self._host_ok() and path.startswith("/api/caption/"):
                return self._caption(path[len("/api/caption/"):])
            if self._host_ok() and path == "/api/album":
                return self._album()
            if self._host_ok() and path.startswith("/api/reveal/"):
                pid = path[len("/api/reveal/"):]
                if pid not in app.photos:
                    return self._send(404, b"Not found", "text/plain")
                if app.photos[pid].shared_only:
                    return self._json(409, {"error": SHARED_ONLY})
                try:
                    reveal(pid, demo=app.lib.source == "demo")
                except RevealError as e:
                    return self._json(503, {"error": str(e)})
                return self._json(200, {"ok": True})
            if not self._host_ok() or not path.startswith("/api/video/"):
                return self._send(404, b"Not found", "text/plain")
            photo = app.photos.get(path[len("/api/video/"):])
            if not photo or not photo.video or not app.videos:
                return self._send(404, b"Not found", "text/plain")
            app.videos.prefetch(photo)
            self._json(202, {"ok": True})

        def _caption(self, pid: str):
            """Skriver bildtexten till Photos. Svarar när Photos har sparat den."""
            if pid not in app.photos:
                return self._send(404, b"Not found", "text/plain")
            if "application/json" not in (self.headers.get("Content-Type") or ""):
                return self._send(415, b"JSON only", "text/plain")
            n = int(self.headers.get("Content-Length") or 0)
            if n > 10_000:
                return self._send(413, b"Too large", "text/plain")
            try:
                text = json.loads(self.rfile.read(n)).get("text")
            except (ValueError, AttributeError):
                text = None
            if not isinstance(text, str) or len(text) > 200:
                return self._json(400, {"error": "felaktig text"})
            if app.photos[pid].shared_only:
                return self._json(409, {"error": SHARED_ONLY})
            try:
                app.set_caption(pid, text.strip())
            except CaptionError as e:
                return self._json(503, {"error": str(e)})
            self._json(200, {"ok": True, "text": app.photos[pid].caption})

        def _album(self):
            """Gör ett album i Photos av de valda bilderna. Svarar när albumet är klart."""
            if "application/json" not in (self.headers.get("Content-Type") or ""):
                return self._send(415, b"JSON only", "text/plain")
            n = int(self.headers.get("Content-Length") or 0)
            if n > 500_000:
                return self._send(413, b"Too large", "text/plain")
            try:
                body = json.loads(self.rfile.read(n))
                name, ids = body.get("name"), body.get("ids")
            except (ValueError, AttributeError):
                name = ids = None
            if (not isinstance(name, str) or not name.strip() or len(name) > 100 or not isinstance(ids, list)
                    or len(ids) > 5000 or not all(isinstance(i, str) and i in app.photos for i in ids)):
                return self._json(400, {"error": "felaktigt album"})
            skipped = sum(1 for i in ids if app.photos[i].shared_only)
            ids = [i for i in ids if not app.photos[i].shared_only]
            try:
                count = app.albums.save(name.strip(), ids)
            except AlbumError as e:
                return self._json(503, {"error": str(e)})
            self._json(200, {"ok": True, "name": name.strip(), "count": count, "skipped": skipped})

        def _video(self, pid: str):
            photo = app.photos.get(pid)
            if not photo or not photo.video or not app.videos:
                return self._send(404, b"Not found", "text/plain")
            try:
                full = app.videos.get(photo)
            except VideoError as e:
                return self._json(503, {"error": str(e)})
            # .mov är samma behållare som .mp4; som video/mp4 spelar även Chrome upp den.
            ctype = "video/mp4" if full.lower().endswith((".mov", ".mp4", ".m4v")) else (mimetypes.guess_type(full)[0] or "application/octet-stream")
            size = os.path.getsize(full)
            start, end = 0, size - 1
            m = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range") or "")
            if m and (m.group(1) or m.group(2)):
                if m.group(1):
                    start = int(m.group(1))
                    end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
                else:  # de sista N byten
                    start = max(0, size - int(m.group(2)))
                if start > end or start >= size:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.end_headers()
                    return
                self.send_response(206)
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            else:
                self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(end - start + 1))
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Cache-Control", "private, max-age=604800")
            self.end_headers()
            if self.command == "HEAD":
                return
            with open(full, "rb") as f:
                f.seek(start)
                left = end - start + 1
                try:
                    while left > 0:
                        chunk = f.read(min(1 << 20, left))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        left -= len(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    pass  # webbläsaren hoppade i videon och avbröt

        def do_PUT(self):
            if not self._host_ok() or urlparse(self.path).path != "/api/selection":
                return self._send(404, b"Not found", "text/plain")
            if "application/json" not in (self.headers.get("Content-Type") or ""):
                return self._send(415, b"JSON only", "text/plain")
            n = int(self.headers.get("Content-Length") or 0)
            if n > 2_000_000:
                return self._send(413, b"Too large", "text/plain")
            try:
                app.store.save(json.loads(self.rfile.read(n)))
            except (ValueError, json.JSONDecodeError) as e:
                return self._json(400, {"error": str(e)})
            self._json(200, {"ok": True})

        def _static(self, path: str):
            rel = path.lstrip("/") or "index.html"
            full = os.path.realpath(os.path.join(app.web, rel))
            if not full.startswith(app.web + os.sep) or not os.path.isfile(full):
                full = os.path.join(app.web, "index.html")  # appen sköter sina egna vyer
            if not os.path.isfile(full):
                return self._send(500, b"Appen saknas: bygg web/ med npm run build", "text/plain")
            ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype.endswith("javascript"):
                ctype += "; charset=utf-8"
            cache = "public, max-age=31536000, immutable" if "/assets/" in full else "no-store"
            with open(full, "rb") as f:
                self._send(200, f.read(), ctype, cache)

        def log_message(self, *args):
            pass

    return Handler


def serve(app: App, port: int) -> Optional[ThreadingHTTPServer]:
    for p in range(port, port + 20):
        try:
            return ThreadingHTTPServer(("127.0.0.1", p), make_handler(app))
        except OSError:
            continue
    return None
