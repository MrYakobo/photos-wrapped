"""Videor för uppspelning.

Ligger originalet på Macen används det direkt. Annars hämtas videon från iCloud
via PhotoKit (osxphotos) första gången den behövs och sparas i ~/.fotoar/video.
Första hämtningen gör att macOS frågar om Terminal får komma åt Bilder.
"""
from __future__ import annotations

import glob
import os
import shutil
import tempfile
import threading
from collections import defaultdict
from typing import Optional

from .library import Photo


class VideoError(Exception):
    pass


class Videos:
    def __init__(self, cache_dir: str, demo: bool = False):
        self.dir = cache_dir
        self.demo = demo
        self._locks: dict[str, threading.Lock] = defaultdict(threading.Lock)
        self._photokit = None
        self._pk_lock = threading.Lock()
        os.makedirs(cache_dir, exist_ok=True)

    def cached(self, photo: Photo) -> Optional[str]:
        local = photo.orig() if photo.orig else None
        if local:
            return local
        hits = glob.glob(os.path.join(self.dir, f"{glob.escape(photo.id)}.*"))
        return next((h for h in hits if not h.endswith(".part")), None)

    def get(self, photo: Photo) -> str:
        """Sökväg till en spelbar fil. Hämtar från iCloud om det behövs (kan ta en stund)."""
        if self.demo or not photo.video:
            raise VideoError("Ingen video")
        with self._locks[photo.id]:
            hit = self.cached(photo)
            if hit:
                return hit
            return self._download(photo)

    def prefetch(self, photo: Photo) -> None:
        if self.demo or not photo.video or self.cached(photo):
            return

        def run():
            try:
                self.get(photo)
            except VideoError:
                pass

        threading.Thread(target=run, daemon=True).start()

    def _library(self):
        with self._pk_lock:
            if self._photokit is None:
                try:
                    from osxphotos.photokit import PhotoLibrary, check_photokit_authorization, request_photokit_authorization
                except ImportError as e:
                    raise VideoError("PhotoKit saknas") from e
                if not check_photokit_authorization():
                    request_photokit_authorization()
                if not check_photokit_authorization():
                    raise VideoError("Ge Terminal åtkomst till Bilder under Systeminställningar → Integritet och säkerhet → Bilder.")
                self._photokit = PhotoLibrary()
            return self._photokit

    def _download(self, photo: Photo) -> str:
        lib = self._library()
        tmp = tempfile.mkdtemp(prefix="fotoar-", dir=self.dir)
        try:
            asset = lib.fetch_uuid(photo.id)
            files = asset.export(tmp, filename=photo.id)
            if not files or not os.path.isfile(files[0]):
                raise VideoError("Kunde inte hämta videon")
            ext = os.path.splitext(files[0])[1].lower() or ".mov"
            out = os.path.join(self.dir, photo.id + ext)
            os.replace(files[0], out)
            return out
        except VideoError:
            raise
        except Exception as e:  # PhotoKit kastar många olika fel, t.ex. vid nätverksproblem
            raise VideoError(f"Kunde inte hämta videon från iCloud ({e})") from e
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
