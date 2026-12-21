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
  // Ur Photos sökindex, på engelska. Saknas i äldre data.
  holidays?: string[];
  activities?: string[];
  venues?: string[];
  water?: string[];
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
  photos: Photo[]; // bilder och videor, i tidsordning
  start: Date;
  end: Date;
  month: number; // 0–11
  place: string;
  km: number; // avstånd hemifrån
  score: number;
  best: Photo; // bilden med högst betyg
  holiday: string; // högtid på svenska, eller tom
  label: string; // gissad rubrik, t.ex. "Midsommar" eller "Liseberg"; tom om inget passar
}

/**
 * En händelse: ögonblick samma dag, eller på samma ort borta flera dagar i rad.
 * Det är enheten man väljer till Wrapped och öppnar i panelen. Små vardagliga dagar
 * samlas i en händelse per månad ("Vardag"). Samma form som Moment, plus ögonblicken.
 */
export interface Event extends Moment {
  moments: Moment[]; // i tidsordning; visas som avdelare i panelen
  everyday: boolean;
  days: number; // antal kalenderdagar
}

/** Ett ämne: ögonblick som hör ihop, t.ex. en resa eller en svår tid. Blir ett eget kapitel i Wrapped. */
export interface Topic {
  id: string;
  title: string;
  moments: string[]; // ögonblickens id, ett ögonblick hör till högst ett ämne
  quiet: boolean; // stilla kapitel: lugn ton, ingen statistik, med i resten av Wrapped bara här
}

/** Användarens urval: vilka ögonblick som är med, valda bilder i varje, och ämnen. */
export interface Selection {
  version: 1;
  moments: Record<string, string[]>;
  topics?: Topic[];
  dismissed?: string[]; // förslag på ämnen som användaren tackat nej till
}
