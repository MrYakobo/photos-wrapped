"""En liten HTTP-server som bara lyssnar på den här datorn.

API:
  GET  /api/library          alla bilder för året (utan själva bilderna)
  GET  /api/thumb/<id>?s=240 en miniatyr, 240 eller 720 px
  GET  /api/selection        sparat urval, eller null
  PUT  /api/selection        spara urval
Allt annat serveras från den byggda React-appen i web/.
"""
from __future__ import annotations

import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Optional
from urllib.parse import parse_qs, urlparse

from .library import Library
from .store import SelectionStore
from .thumbs import Thumbs

WEB = os.path.join(os.path.dirname(__file__), "web")
ALLOWED_HOSTS = ("localhost", "127.0.0.1")


class App:
    def __init__(self, lib: Library, thumbs: Thumbs, store: SelectionStore, web_dir: str = WEB):
        self.lib = lib
        self.photos = lib.by_id()
        self.thumbs = thumbs
        self.store = store
        self.web = os.path.realpath(web_dir)
        self.library_json = json.dumps(lib.to_json(), ensure_ascii=False).encode()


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
                if not photo or photo.video:
                    return self._send(404, b"Not found", "text/plain")
                try:
                    size = int(parse_qs(url.query).get("s", ["240"])[0])
                except ValueError:
                    size = 240
                res = app.thumbs.get(photo, size)
                if not res:
                    return self._send(404, b"No thumbnail", "text/plain")
                return self._send(200, res[0], res[1], "private, max-age=604800")
            if path.startswith("/api/"):
                return self._send(404, b"Not found", "text/plain")
            return self._static(path)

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
