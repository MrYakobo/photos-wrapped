"""Hämtar en video ur iCloud via strömmen som Bilder själv spelar, när iCloud inte lämnar ut filen.

PhotoKit ger strömmen (HLS) som en signerad adress. Spellistorna under den saknar signaturen;
Apples spelare lägger på den själv, så det gör vi också. Resultatet är 1080p H.264 med ljud.

Strömmens adress levereras på huvudtråden, så den frågas efter i en egen process:
    python -m fotoar.stream <uuid>   skriver ut adressen
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import urllib.request
from urllib.parse import urlsplit


def stream_url(uuid: str, timeout: float = 120) -> str:
    """Strömmens adress, från en egen process (se ovan)."""
    r = subprocess.run([sys.executable, "-m", "fotoar.stream", uuid], capture_output=True, text=True, timeout=timeout + 30)
    url = r.stdout.strip()
    if r.returncode != 0 or not url.startswith("https://"):
        raise RuntimeError((r.stderr.strip().splitlines() or ["ingen ström"])[-1])
    return url


def _variant(master: str) -> str:
    """Bästa variant som alla webbläsare kan spela: H.264 med högst bandbredd, annars högst bandbredd."""
    lines = master.splitlines()
    found = []
    for i, line in enumerate(lines[:-1]):
        if line.startswith("#EXT-X-STREAM-INF"):
            bw = int((re.search(r"[:,]BANDWIDTH=(\d+)", line) or [0, 0])[1])
            found.append(("avc1" in line, bw, lines[i + 1].strip()))
    if not found:
        raise RuntimeError("tom spellista")
    return max(found)[2]


def download(uuid: str, out_base: str) -> str:
    """Hämtar strömmen till out_base + .mp4 och returnerar sökvägen."""
    url = stream_url(uuid).split("#")[0]
    query = urlsplit(url).query
    sign = lambda u: u if "?" in u else f"{u}?{query}"  # noqa: E731
    get = lambda u: urllib.request.urlopen(sign(u), timeout=60).read()  # noqa: E731

    playlist = get(_variant(get(url).decode())).decode()
    init = re.search(r'#EXT-X-MAP:URI="([^"]+)"', playlist)
    if re.search(r"#EXT-X-KEY:METHOD=(?!NONE)", playlist):
        raise RuntimeError("strömmen är krypterad")
    segments = [s.strip() for s in playlist.splitlines() if s.strip() and not s.startswith("#")]
    raw = out_base + ".frag.mp4"
    with open(raw, "wb") as f:
        if init:
            f.write(get(init.group(1)))
        for s in segments:
            f.write(get(s))
    out = out_base + ".mp4"
    # Bitarna ihop är redan en spelbar mp4. Med ffmpeg blir den en vanlig fil, som går fortare att spola i.
    ffmpeg = shutil.which("ffmpeg") or next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if os.path.exists(p)), None)
    if ffmpeg and subprocess.run([ffmpeg, "-v", "error", "-y", "-i", raw, "-c", "copy", "-movflags", "+faststart", out],
                                 capture_output=True).returncode == 0:
        os.remove(raw)
    else:
        os.replace(raw, out)
    return out


def _main(uuid: str) -> None:
    import threading
    import time

    import Foundation
    import Photos

    fetched = Photos.PHAsset.fetchAssetsWithLocalIdentifiers_options_([uuid], None)
    if not fetched.count():
        sys.exit("hittar inte videon")
    options = Photos.PHVideoRequestOptions.alloc().init()
    options.setNetworkAccessAllowed_(True)
    done, result = threading.Event(), {}

    def handler(item, info):
        result["item"], result["info"] = item, info
        done.set()

    Photos.PHImageManager.defaultManager().requestPlayerItemForVideo_options_resultHandler_(fetched.firstObject(), options, handler)
    start = time.time()
    while not done.is_set() and time.time() - start < 120:
        Foundation.NSRunLoop.currentRunLoop().runUntilDate_(Foundation.NSDate.dateWithTimeIntervalSinceNow_(0.2))
    item = result.get("item")
    asset = item.asset() if item is not None else None
    if asset is None or not hasattr(asset, "URL"):
        err = (result.get("info") or {}).get("PHImageErrorKey")
        sys.exit(f"ingen ström ({err})" if err else "ingen ström")
    print(asset.URL().absoluteString())


if __name__ == "__main__":
    _main(sys.argv[1])
