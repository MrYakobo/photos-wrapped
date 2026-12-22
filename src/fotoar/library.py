"""Läser bilder ur Photos-biblioteket och gör om dem till en enkel datamodell.

Det här är den enda modulen som känner till osxphotos. Resten av appen
arbetar med Photo-objekt, vilket gör det lätt att byta källa (se demo.py).
"""
from __future__ import annotations

import datetime as dt
from dataclasses import asdict, dataclass, field
from typing import Callable, Optional


@dataclass
class Photo:
    id: str
    t: str  # lokal tid, "YYYY-MM-DDTHH:MM"
    video: bool
    fav: bool
    dur: float
    lat: Optional[float]
    lon: Optional[float]
    score: float  # Apples kvalitetspoäng, ungefär -1 till 1
    people: list[str] = field(default_factory=list)
    labels: list[str] = field(default_factory=list)
    place: str = ""
    # Ur Photos sökindex: högtid, aktivitet, namngiven plats och vatten (på engelska).
    holidays: list[str] = field(default_factory=list)
    activities: list[str] = field(default_factory=list)
    venues: list[str] = field(default_factory=list)
    water: list[str] = field(default_factory=list)
    caption: str = ""  # bildtexten i Photos
    # Bara i "Delat med dig" (skickad i Meddelanden, inte sparad i biblioteket). Photos låter inte
    # AppleScript komma åt sådana, så de går inte att öppna, ge bildtext eller lägga i album.
    shared_only: bool = False
    # Varifrån en miniatyr kan göras. Skickas inte till webbläsaren.
    src: Optional[Callable[[], Optional[str]]] = field(default=None, repr=False, compare=False)
    # Videons originalfil, om den finns på Macen. Skickas inte heller.
    orig: Optional[Callable[[], Optional[str]]] = field(default=None, repr=False, compare=False)

    def to_json(self) -> dict:
        d = asdict(self)
        d.pop("src", None)
        d.pop("orig", None)
        for k in ("lat", "lon"):
            if d[k] is not None:
                d[k] = round(d[k], 5)
        return d


@dataclass
class Library:
    year: int
    photos: list[Photo]
    screenshots: int
    source: str  # "photos" eller "demo"

    def by_id(self) -> dict[str, Photo]:
        return {p.id: p for p in self.photos}

    def to_json(self) -> dict:
        return {
            "year": self.year,
            "source": self.source,
            "screenshots": self.screenshots,
            "photos": [p.to_json() for p in self.photos],
        }


class LibraryError(Exception):
    pass


def _get(fn, default=None):
    try:
        v = fn()
        return default if v is None else v
    except Exception:
        return default


def _clean(s) -> str:
    return str(s).replace("\n", " ").strip()


def _city(p) -> str:
    pl = _get(lambda: p.place)
    if not pl:
        return ""
    c = _get(lambda: pl.names.city, [])
    return _clean(c[0] if c else (_get(lambda: pl.name, "") or "").split(",")[0])


def _search(p, attr: str) -> list[str]:
    """Ett fält ur Photos sökindex, utan dubbletter."""
    v = _get(lambda: getattr(p.search_info, attr), [])
    vals = [v] if isinstance(v, str) else list(v)
    return list(dict.fromkeys(_clean(x) for x in vals if x))[:4]


# Photos namnger ofta närmaste ställe på kartan, som en paketbox eller en butik.
# Bara platser av de här typerna är värda att bli rubrik på ett ögonblick.
_VENUE_TYPES = {
    "Travel and Leisure", "Dining", "Restaurant", "Arts & Entertainment", "Music Venue",
    "Park", "Beach", "Stadium", "Museum", "Zoo", "Aquarium",
}


def _venues(p) -> list[str]:
    types = set(_get(lambda: p.search_info.venue_types, []) or [])
    return _search(p, "venues") if types & _VENUE_TYPES else []


def _source(p) -> Callable[[], Optional[str]]:
    import os

    def find() -> Optional[str]:
        for d in _get(lambda: p.path_derivatives, []) or []:
            if d and os.path.exists(d):
                return d
        path = _get(lambda: p.path)
        return path if path and os.path.exists(path) else None

    return find


def _original(p) -> Callable[[], Optional[str]]:
    import os

    def find() -> Optional[str]:
        for path in (_get(lambda: p.path_edited), _get(lambda: p.path)):
            if path and os.path.exists(path):
                return path
        return None

    return find


def load_photos(year: int) -> Library:
    try:
        import osxphotos
    except ImportError as e:
        raise LibraryError("osxphotos saknas. Den finns bara på macOS. Prova  fotoar --demo") from e
    try:
        db = osxphotos.PhotosDB()
    except Exception as e:
        raise LibraryError(f"Kunde inte läsa Photos-biblioteket ({e}).") from e

    items = [
        p for p in db.photos(from_date=dt.datetime(year, 1, 1), to_date=dt.datetime(year + 1, 1, 1))
        if p.date.year == year and not _get(lambda: p.hidden, False)
    ]
    shots = 0
    photos: list[Photo] = []
    for p in sorted(items, key=lambda p: p.date):
        if _get(lambda: p.screenshot, False):
            shots += 1
            continue
        lat, lon = _get(lambda: p.location, (None, None)) or (None, None)
        photos.append(Photo(
            id=p.uuid,
            t=p.date.strftime("%Y-%m-%dT%H:%M"),
            video=bool(p.ismovie),
            fav=bool(p.favorite),
            dur=float(_get(lambda: p.exif_info.duration, 0) or 0) if p.ismovie else 0.0,
            lat=lat,
            lon=lon,
            score=float(_get(lambda: p.score.overall, 0.0) or 0.0),
            people=[_clean(n) for n in _get(lambda: p.persons, []) if n and n != "_UNKNOWN_"],
            labels=[_clean(n) for n in _get(lambda: p.labels, [])][:6],
            place=_city(p),
            holidays=_search(p, "holidays"),
            activities=_search(p, "activities"),
            venues=_venues(p),
            water=_search(p, "bodies_of_water"),
            caption=_get(lambda: p.description, "") or "",
            shared_only=bool(_get(lambda: p.syndicated, False)) and not _get(lambda: p.saved_to_library, False),
            src=_source(p),
            orig=_original(p) if p.ismovie else None,
        ))
    return Library(year=year, photos=photos, screenshots=shots, source="photos")
