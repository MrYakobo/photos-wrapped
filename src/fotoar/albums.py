"""Sparar urvalet som ett album i Photos, via AppleScript (samma väg som bildtexterna).

Photos kan inte ta bort enstaka bilder ur ett album via AppleScript. Albumet som Fotoår gjorde
förra gången tas därför bort och görs om. Bilderna rörs aldrig, bara albumet."""

import json
import os
import subprocess
import threading
from typing import Optional

# Namn, förra albumets id och bildernas id skickas som argument, så att inget kan ändra skriptet.
_SCRIPT = """
on run argv
    set albumName to item 1 of argv
    set oldId to item 2 of argv
    tell application "Photos"
        if oldId is not "" then
            try
                delete album id oldId
            end try
        end if
        set theItems to {}
        repeat with i from 3 to count of argv
            try
                set end of theItems to media item id (item i of argv)
            end try
        end repeat
        set newAlbum to make new album named albumName
        if (count of theItems) > 0 then add theItems to newAlbum
        return (id of newAlbum) & tab & (count of media items of newAlbum)
    end tell
end run
"""


class AlbumError(Exception):
    pass


class Albums:
    def __init__(self, state_path: Optional[str], demo: bool = False):
        self.path = state_path  # kommer ihåg albumets id mellan gångerna
        self.demo = demo
        self._lock = threading.Lock()

    def _old_id(self) -> str:
        try:
            with open(self.path) as f:
                return str(json.load(f).get("id", ""))
        except (OSError, ValueError, TypeError, AttributeError):
            return ""

    def save(self, name: str, uuids: list[str]) -> int:
        """Gör albumet och returnerar hur många bilder som kom med."""
        if self.demo or not self.path:
            return len(uuids)
        with self._lock:
            try:
                r = subprocess.run(
                    ["osascript", "-e", _SCRIPT, name, self._old_id(), *[f"{u}/L0/001" for u in uuids]],
                    capture_output=True, text=True, timeout=300,
                )
            except subprocess.TimeoutExpired as e:
                raise AlbumError("Photos svarade inte. Är det öppet?") from e
            if r.returncode != 0:
                err = r.stderr.strip()
                if "-1743" in err or "not allowed" in err.lower():
                    raise AlbumError("Fotoår får inte styra Photos. Tillåt det under Systeminställningar › Integritet och säkerhet › Automatisering.")
                raise AlbumError(f"Photos kunde inte göra albumet ({err or r.returncode}).")
            album_id, _, count = r.stdout.strip().partition("\t")
            os.makedirs(os.path.dirname(self.path), exist_ok=True)
            with open(self.path, "w") as f:
                json.dump({"id": album_id, "name": name}, f)
            return int(count or 0)
