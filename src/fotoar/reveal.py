"""Visar en bild i Photos-appen, via AppleScript (samma väg som bildtexterna)."""

import subprocess

# Id:t skickas som argument, så att det inte kan ändra skriptet.
_SCRIPT = """
on run argv
    tell application "Photos"
        activate
        spotlight media item id (item 1 of argv)
    end tell
end run
"""


class RevealError(Exception):
    pass


def reveal(uuid: str, demo: bool = False) -> None:
    if demo:
        return
    try:
        r = subprocess.run(["osascript", "-e", _SCRIPT, f"{uuid}/L0/001"], capture_output=True, text=True, timeout=60)
    except subprocess.TimeoutExpired as e:
        raise RevealError("Photos svarade inte.") from e
    if r.returncode != 0:
        err = r.stderr.strip()
        if "-1743" in err or "not allowed" in err.lower():
            raise RevealError("Fotoår får inte styra Photos. Tillåt det under Systeminställningar › Integritet och säkerhet › Automatisering.")
        raise RevealError(f"Photos kunde inte visa bilden ({err or r.returncode}).")
