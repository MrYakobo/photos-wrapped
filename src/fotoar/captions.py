"""Bildtexter i Photos. Läses med resten av biblioteket; skrivs via AppleScript, som är det
sätt Apple stöder för att ändra i biblioteket. Photos öppnas om det inte redan är igång, och
första gången frågar macOS om Fotoår får styra Photos."""

import subprocess
import threading

# Texten och id:t skickas som argument, så att citattecken och radbrytningar inte kan ändra skriptet.
_SCRIPT = """
on run argv
    tell application "Photos"
        set theItem to media item id (item 1 of argv)
        set description of theItem to (item 2 of argv)
        set saved to description of theItem
        -- En tom bildtext läses tillbaka som "missing value".
        if saved is missing value then return ""
        return saved
    end tell
end run
"""


class CaptionError(Exception):
    pass


class Captions:
    def __init__(self, demo: bool = False):
        self.demo = demo
        self._lock = threading.Lock()  # en skrivning i taget; Photos tycker inte om fler

    def write(self, uuid: str, text: str) -> None:
        if self.demo:
            return
        with self._lock:
            try:
                r = subprocess.run(
                    ["osascript", "-e", _SCRIPT, f"{uuid}/L0/001", text],
                    capture_output=True, text=True, timeout=60,
                )
            except subprocess.TimeoutExpired as e:
                raise CaptionError("Photos svarade inte. Är det öppet?") from e
        if r.returncode != 0:
            err = r.stderr.strip()
            if "-1743" in err or "not allowed" in err.lower():
                raise CaptionError("Fotoår får inte styra Photos. Tillåt det under Systeminställningar › Integritet och säkerhet › Automatisering.")
            raise CaptionError(f"Photos kunde inte spara texten ({err or r.returncode}).")
        if r.stdout.rstrip("\n") != text:
            raise CaptionError("Photos sparade inte texten.")
