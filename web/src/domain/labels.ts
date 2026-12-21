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
