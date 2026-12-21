"""Miniatyrer: görs vid behov med macOS egna sips och sparas i en cache."""
from __future__ import annotations

import glob
import hashlib
import os
import shutil
import subprocess
import tempfile
import threading
from collections import defaultdict
from typing import Optional, Tuple

from .library import Photo

SIZES = (240, 480, 720)


class Thumbs:
    def __init__(self, cache_dir: str, demo: bool = False):
        self.dir = cache_dir
        self.demo = demo
        self._locks: dict[str, threading.Lock] = defaultdict(threading.Lock)
        os.makedirs(cache_dir, exist_ok=True)
        self.has_sips = shutil.which("sips") is not None

    @staticmethod
    def size(requested: int) -> int:
        return next((s for s in SIZES if s >= requested), SIZES[-1])

    def get(self, photo: Photo, size: int) -> Optional[Tuple[bytes, str]]:
        """Returnerar (bilddata, mimetyp) eller None."""
        if self.demo:
            return demo_svg(photo).encode(), "image/svg+xml"
        size = self.size(size)
        out = os.path.join(self.dir, f"{photo.id}-{size}.jpg")
        with self._locks[out]:
            if not os.path.exists(out):
                src = photo.src() if photo.src else None
                if not src or not self.has_sips:
                    return None
                if not self._render(src, size, out):
                    return None
        with open(out, "rb") as f:
            return f.read(), "image/jpeg"


    def _render(self, src: str, size: int, out: str) -> bool:
        tmp = out + ".tmp.jpg"
        if self._sips(src, size, tmp):
            os.replace(tmp, out)
            return True
        # En videofil: låt Quick Look ta en bild ur den och gör sedan jpeg av den.
        with tempfile.TemporaryDirectory(prefix="fotoar-") as d:
            subprocess.run(["qlmanage", "-t", "-s", str(size), "-o", d, src], capture_output=True)
            png = next(iter(glob.glob(os.path.join(d, "*.png"))), None)
            if png and self._sips(png, size, tmp):
                os.replace(tmp, out)
                return True
        return False

    @staticmethod
    def _sips(src: str, size: int, dest: str) -> bool:
        r = subprocess.run(
            ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "72", "-Z", str(size), src, "--out", dest],
            capture_output=True,
        )
        return r.returncode == 0 and os.path.exists(dest)


def demo_svg(p: Photo) -> str:
    """Ett enkelt landskap som platshållare, färgat efter årstid och tid på dygnet."""
    h = int(hashlib.md5(p.id.encode()).hexdigest(), 16)
    month, hour = int(p.t[5:7]), int(p.t[11:13])
    evening = hour >= 18
    sky = f"hsl({15 + h % 30},85%,60%)" if evening else f"hsl({200 + h % 15},70%,{72 if month in (1, 2, 12) else 58}%)"
    sky2 = f"hsl({300 + h % 30},45%,45%)" if evening else "hsl(195,60%,86%)"
    if p.place == "Visby":
        land = ("#2a7fb8", "#e9d9a8")
    elif month in (1, 2, 12) or p.place == "Åre":
        land = ("#c9d6e0", "#f4f7fa")
    elif month in (9, 10, 11):
        land = ("#b8572a", "#e08a3c")
    else:
        land = ("#3f7d4a", "#6fa65a")
    sx, sy, r = 40 + h % 160, 40 + (h >> 8) % 60, 14 + (h >> 16) % 18
    y1, y2 = 140 + (h >> 4) % 30, 190 + (h >> 12) % 20
    w1 = (h >> 20) % 40
    blur = '<filter id="b"><feGaussianBlur stdDeviation="3"/></filter>' if p.score < -0.3 else ""
    g = ' filter="url(#b)"' if blur else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">'
        f'<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{sky}"/>'
        f'<stop offset="1" stop-color="{sky2}"/></linearGradient>{blur}</defs><g{g}>'
        f'<rect width="240" height="240" fill="url(#s)"/>'
        f'<circle cx="{sx}" cy="{sy}" r="{r}" fill="{"#ffd27a" if evening else "#fff7d6"}"/>'
        f'<path d="M0 {y1} Q60 {y1 - 25 - w1} 120 {y1} T240 {y1 - 10} V240 H0Z" fill="{land[0]}"/>'
        f'<path d="M0 {y2} Q80 {y2 - 18} 160 {y2} T240 {y2} V240 H0Z" fill="{land[1]}"/></g></svg>'
    )
