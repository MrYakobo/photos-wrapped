"""Ett påhittat bildår, så att appen kan köras och utvecklas utan Photos."""
from __future__ import annotations

import datetime as dt
import hashlib
import random

from .library import Library, Photo

SPOTS = {
    "Kungsbacka": (57.487, 12.076),
    "Göteborg": (57.707, 11.967),
    "Visby": (57.640, 18.290),
    "Åre": (63.399, 13.081),
}
PEOPLE = ["Kim", "Robin", "Sam", "Alex"]


def load_demo(year: int, seed: int = 7) -> Library:
    rnd = random.Random(seed)
    photos: list[Photo] = []
    day = dt.date(year, 1, 1)
    while day.year == year:
        trip = "Visby" if (day.month == 7 and 8 <= day.day <= 16) else "Åre" if (day.month == 2 and 14 <= day.day <= 17) else None
        weekend = day.weekday() >= 5
        if trip or rnd.random() > 0.2:
            n = int(rnd.random() * (45 if trip else 14 if weekend else 6) * (1.5 if 5 <= day.month <= 8 else 1))
            if day.month == 12 and day.day == 24:
                n = 60
            # Bilder kommer i skurar: några tillfällen per dag.
            for _ in range(rnd.randint(1, 3) if n else 0):
                hour = min(22, max(7, int(rnd.gauss(16, 4))))
                start = dt.datetime(day.year, day.month, day.day, hour, rnd.randint(0, 59))
                place = trip or ("Kungsbacka" if rnd.random() < 0.7 else "Göteborg")
                base = SPOTS[place]
                act = [rnd.choice(["Dinner", "Celebration", "Hiking", "Lunch"])] if rnd.random() < 0.4 else []
                for k in range(max(1, n // 2)):
                    t = start + dt.timedelta(minutes=k * rnd.choice([0, 0, 1, 2, 5]))
                    video = rnd.random() < 0.07
                    has_loc = rnd.random() > 0.08
                    labels = (["Beach", "Sea", "Boat"] if place == "Visby" else ["Snow", "Mountain"] if place == "Åre"
                              else ["Food", "Dog", "Tree", "Child", "Coffee", "Christmas Tree" if day.month == 12 else "Park"])
                    photos.append(Photo(
                        id=hashlib.sha1(f"{t.isoformat()}-{k}-{rnd.random()}".encode()).hexdigest()[:16],
                        t=t.strftime("%Y-%m-%dT%H:%M"),
                        video=video,
                        fav=rnd.random() < 0.02,
                        dur=float(rnd.randint(4, 90)) if video else 0.0,
                        lat=base[0] + rnd.uniform(-0.01, 0.01) if has_loc else None,
                        lon=base[1] + rnd.uniform(-0.02, 0.02) if has_loc else None,
                        score=round(rnd.uniform(-0.6, 0.9), 3),
                        people=rnd.sample(PEOPLE, rnd.choice([0, 0, 1, 1, 2])),
                        labels=[rnd.choice(labels)],
                        place=place if has_loc else "",
                        holidays=["Christmas Eve"] if (day.month, day.day) == (12, 24) else [],
                        activities=act,
                        venues=["Almedalen"] if place == "Visby" and has_loc else [],
                        water=["Baltic Sea"] if place == "Visby" else [],
                        caption="Hela gänget på stranden" if place == "Visby" and rnd.random() < 0.05 else "",
                    ))
        day += dt.timedelta(days=1)
    photos.sort(key=lambda p: p.t)
    return Library(year=year, photos=photos, screenshots=640, source="demo")
