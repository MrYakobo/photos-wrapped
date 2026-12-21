/** Apples motivetiketter kommer på engelska. De vanligaste översätts. */
const SV: Record<string, string> = {
  dog: "hund", cat: "katt", beach: "strand", food: "mat", tree: "träd", people: "människor", child: "barn",
  children: "barn", baby: "bebis", snow: "snö", water: "vatten", sunset: "solnedgång", "sunset sunrise": "solnedgång",
  car: "bil", flower: "blomma", flowers: "blommor", plant: "växt", building: "byggnad", grass: "gräs", mountain: "berg",
  ocean: "hav", sea: "hav", lake: "sjö", forest: "skog", bicycle: "cykel", boat: "båt", "christmas tree": "julgran",
  cake: "tårta", coffee: "kaffe", drink: "dryck", toy: "leksak", animal: "djur", bird: "fågel", horse: "häst",
  playground: "lekplats", park: "park", city: "stad", street: "gata", night: "natt", fireworks: "fyrverkerier",
  dessert: "efterrätt", pizza: "pizza", selfie: "selfie", portrait: "porträtt", group: "grupp", hiking: "vandring",
  swimming: "bad", pool: "pool", garden: "trädgård", kitchen: "kök", furniture: "möbler", guitar: "gitarr",
  concert: "konsert", church: "kyrka", train: "tåg", airplane: "flygplan", bridge: "bro", sand: "sand",
  clouds: "moln", rain: "regn", winter: "vinter", summer: "sommar", autumn: "höst", fall: "höst", spring: "vår",
};

/** Etiketter som säger för lite om bilden för att vara ett motiv. */
const GENERIC = new Set(["outdoor", "indoor", "adult", "document", "text", "screenshot", "paper", "machine", "material", "structure", "sky"]);

export const translateLabel = (n: string) => SV[n.toLowerCase()] ?? n;
export const isMeaningfulLabel = (n: string) => !GENERIC.has(n.toLowerCase());

/* ---- Rubrik per ögonblick, ur Photos sökindex ---- */

const HOLIDAYS: Record<string, string> = {
  "new year's eve": "Nyårsafton", "new year's day": "Nyårsdagen", "walpurgis night": "Valborg",
  "may day": "Första maj", "midsummer eve": "Midsommarafton", "midsummer day": "Midsommar",
  "valentine's day": "Alla hjärtans dag", easter: "Påsk", "easter sunday": "Påskdagen", "good friday": "Långfredag",
  halloween: "Halloween", "all saints' day": "Allhelgona", "father's day": "Fars dag", "mother's day": "Mors dag",
  "christmas eve": "Julafton", "christmas day": "Juldagen", christmas: "Jul", "st. lucia's day": "Lucia",
  "saint lucy's day": "Lucia", "national day": "Nationaldagen", "national day of sweden": "Nationaldagen",
  "shrove tuesday": "Fettisdagen", "boxing day": "Annandag jul", "epiphany": "Trettondagen",
};

/** Aktiviteter i den ordning de vinner: det mer särskilda före det vardagliga. */
const ACTIVITIES: [string, string][] = [
  ["wedding", "Bröllop"], ["birthday", "Födelsedag"], ["graduation", "Examen"], ["funeral", "Begravning"],
  ["concert", "Konsert"], ["festival", "Festival"], ["theater", "Teater"], ["sports", "Sport"],
  ["skiing", "Skidåkning"], ["hiking", "Vandring"], ["camping", "Camping"], ["beach", "Stranddag"],
  ["swimming", "Bad"], ["picnic", "Picknick"], ["celebration", "Fest"], ["party", "Fest"],
  ["night out", "Utekväll"], ["performance", "Föreställning"], ["museum", "Museum"], ["shopping", "Shopping"],
  ["dinner", "Middag"], ["brunch", "Brunch"], ["lunch", "Lunch"], ["breakfast", "Frukost"], ["dining", "Middag"],
];
const ACTIVITY_RANK = new Map(ACTIVITIES.map(([k], i) => [k, i]));
const ACTIVITY_SV = new Map(ACTIVITIES);

const WATER: Record<string, string> = {
  "baltic sea": "Östersjön", "north atlantic ocean": "havet", "north sea": "Nordsjön", kattegat: "Kattegatt", skagerrak: "Skagerrak", "the sound": "Öresund",
};

/** Apple skriver ibland ’ och ibland ' i namnen. */
const key = (s: string) => s.toLowerCase().replace(/[’`]/g, "'").trim();

interface Tagged {
  holidays?: string[];
  activities?: string[];
  venues?: string[];
  water?: string[];
}

/** Värden som finns på minst `share` av bilderna, vanligast först. */
function common(photos: Tagged[], pick: (p: Tagged) => string[] | undefined, share: number): string[] {
  const c = new Map<string, number>();
  for (const p of photos) for (const v of new Set(pick(p) ?? [])) c.set(v, (c.get(v) ?? 0) + 1);
  const min = Math.max(1, Math.ceil(photos.length * share));
  return [...c].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1]).map(([v]) => v);
}

/** Högtiden ett ögonblick infaller på, på svenska, eller tom sträng. */
export function momentHoliday(photos: Tagged[]): string {
  return common(photos, (p) => p.holidays, 0.3).map((h) => HOLIDAYS[key(h)] ?? h)[0] ?? "";
}

/**
 * Gissar en rubrik för ett ögonblick ur det Photos redan vet: högtid, namngiven plats,
 * aktivitet och vatten. Högst två delar, t.ex. "Valborg · Kungsbackafjorden" eller "Bröllop".
 * Tom sträng om inget passar.
 */
export function guessLabel(photos: Tagged[]): string {
  const holiday = momentHoliday(photos) || undefined;
  const venue = common(photos, (p) => p.venues, 0.3)[0];
  const activity = common(photos, (p) => p.activities, 0.25)
    .filter((a) => ACTIVITY_RANK.has(key(a)))
    .sort((a, b) => ACTIVITY_RANK.get(key(a))! - ACTIVITY_RANK.get(key(b))!)
    .map((a) => ACTIVITY_SV.get(key(a))!)[0];
  const water = common(photos, (p) => p.water, 0.3).map((w) => WATER[key(w)] ?? w)[0];
  const parts = [holiday, venue ?? activity, venue || activity ? undefined : water && `Vid ${water}`];
  return [...new Set(parts.filter((x): x is string => !!x))].slice(0, 2).join(" · ");
}
