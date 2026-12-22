"""Sparar användarens urval (ögonblick och bilder) som JSON i ~/.fotoar."""
from __future__ import annotations

import json
import os
import threading
from typing import Optional


class SelectionStore:
    def __init__(self, path: Optional[str]):
        self.path = path  # None = bara i minnet (demoläge)
        self._mem: Optional[dict] = None
        self._lock = threading.Lock()

    def load(self) -> Optional[dict]:
        with self._lock:
            if self.path is None:
                return self._mem
            try:
                with open(self.path, encoding="utf-8") as f:
                    return json.load(f)
            except (FileNotFoundError, json.JSONDecodeError):
                return None

    def save(self, data: dict) -> None:
        validate(data)
        with self._lock:
            if self.path is None:
                self._mem = data
                return
            os.makedirs(os.path.dirname(self.path), exist_ok=True)
            tmp = self.path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False)
            os.replace(tmp, self.path)


def validate(data: dict) -> None:
    """Urvalet ska se ut som {"version": 1, "moments": {momentId: [photoId, ...]},
    "topics": [{"id", "title", "moments": [momentId, ...]}], "dismissed": [nyckel, ...],
    "captions": {photoId: text}}. topics, dismissed och captions kan saknas (äldre filer)."""
    if not isinstance(data, dict) or data.get("version") != 1:
        raise ValueError("okänd version")
    moments = data.get("moments")
    if not isinstance(moments, dict) or len(moments) > 5000:
        raise ValueError("moments saknas")
    for k, v in moments.items():
        if not isinstance(k, str) or not isinstance(v, list) or len(v) > 500 or not all(isinstance(x, str) for x in v):
            raise ValueError("felaktigt ögonblick")
    topics = data.get("topics", [])
    if not isinstance(topics, list) or len(topics) > 500:
        raise ValueError("felaktiga ämnen")
    for t in topics:
        if (not isinstance(t, dict) or not isinstance(t.get("id"), str) or not isinstance(t.get("title"), str)
                or len(t["title"]) > 200 or not isinstance(t.get("moments"), list)
                or len(t["moments"]) > 5000 or not all(isinstance(x, str) for x in t["moments"])):
            raise ValueError("felaktigt ämne")
    dismissed = data.get("dismissed", [])
    if not isinstance(dismissed, list) or len(dismissed) > 5000 or not all(isinstance(x, str) for x in dismissed):
        raise ValueError("felaktiga nej")
    captions = data.get("captions", {})
    if (not isinstance(captions, dict) or len(captions) > 5000
            or not all(isinstance(k, str) and isinstance(v, str) and len(v) <= 200 for k, v in captions.items())):
        raise ValueError("felaktiga texter")
