/** Så som servern skickar en bild (se src/fotoar/library.py). */
export interface RawPhoto {
  id: string;
  t: string; // lokal tid "YYYY-MM-DDTHH:MM"
  video: boolean;
  fav: boolean;
  dur: number;
  lat: number | null;
  lon: number | null;
  score: number;
  people: string[];
  labels: string[];
  place: string;
}

export interface RawLibrary {
  year: number;
  source: "photos" | "demo";
  screenshots: number;
  photos: RawPhoto[];
}

export interface Photo extends RawPhoto {
  date: Date;
}

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Library {
  year: number;
  source: "photos" | "demo";
  screenshots: number;
  photos: Photo[];
  home: LatLon | null;
}

/** Ett ögonblick: bilder tagna nära varandra i tid och plats. */
export interface Moment {
  id: string; // samma som första bildens id, så att sparade urval håller
  photos: Photo[]; // bara stillbilder, i tidsordning
  start: Date;
  end: Date;
  month: number; // 0–11
  place: string;
  km: number; // avstånd hemifrån
  score: number;
  best: Photo; // bilden med högst betyg
}

/** Användarens urval: vilka ögonblick som är med, och valda bilder i varje. */
export interface Selection {
  version: 1;
  moments: Record<string, string[]>;
}
