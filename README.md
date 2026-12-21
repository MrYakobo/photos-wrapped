# Fotoår – photos-wrapped

**Spotify Wrapped, fast för din kamerarulle.** Fotoår går igenom årets bilder på din Mac, hittar ögonblicken som betydde något och låter dig berätta året med dina egna bilder. Inga fun facts om att du är en söndagsfotograf: det handlar om minnena du faktiskt vill prata om.

<p align="center">
  <img src="docs/1-ogonblick.png" width="23%" alt="Välj årets ögonblick, månad för månad">
  <img src="docs/2-bilder.png" width="23%" alt="Välj bilder i varje ögonblick">
  <img src="docs/4-kapitel.png" width="23%" alt="Ett kapitel per månad i din Wrapped">
  <img src="docs/3-storsta.png" width="23%" alt="Årets största ögonblick">
</p>

- **Hittar ögonblicken åt dig.** Bilder tagna i ett svep på samma plats blir ett ögonblick, och Apples egen kvalitetspoäng föreslår de bästa.
- **Du har sista ordet.** Se hela året utzoomat, ta med eller ta bort ögonblick, och välj exakt vilka bilder som får vara med. Ingen bild där du blundar.
- **En Wrapped att visa upp.** Årets största ögonblick, ett kapitel per månad, personerna du var med och resan längst hemifrån. Statistiken får plats på en enda slide.
- **Allt stannar på din Mac.** Servern lyssnar bara lokalt och läser Photos-biblioteket direkt. Inget laddas upp, inget konto behövs.

<sub>Skärmdumparna visar exempeldata (`fotoar --demo`).</sub>

## Kör

```
pipx install git+https://github.com/MrYakobo/photos-wrapped
fotoar                     # året som gått
fotoar --year 2025
fotoar --demo              # påhittade bilder, fungerar utan Photos
```

Webbläsaren öppnas på `http://localhost:8765`. Ditt urval sparas i `~/.fotoar/urval-ÅR.json` och miniatyrer i `~/.fotoar/cache`.

Om biblioteket inte går att läsa: ge Terminal fullständig skivåtkomst under Systeminställningar → Integritet och säkerhet.

## Flöde

1. **Översikt** (`#/`): hela året utzoomat, med valda ögonblick per månad överst. Tryck på ett ögonblick för att ta med det eller ta bort det.
2. **Välj bilder** (`#/valj/<id>`): ett ögonblick per sida med alla bilder. Svep i sidled till nästa ögonblick eller hoppa via tidslinjen. Väljer du ingen bild används den med högst betyg.
3. **Wrapped** (`#/wrapped`): intro, årets största ögonblick, ett kapitel per månad, personer, längst bort, året i siffror och ett avslutande galleri.

## Arkitektur

```
src/fotoar/            Python-paketet (servern)
  cli.py               kommandoraden, startar servern
  library.py           Photo/Library-modellen; enda stället som använder osxphotos
  demo.py              påhittat bildår för utveckling
  thumbs.py            miniatyrer med macOS sips, cachade på disk
  store.py             sparar och validerar urvalet
  server.py            HTTP: /api/library, /api/thumb/<id>, /api/selection, plus appen
  web/                 den byggda React-appen (från npm run build; incheckad så att pipx inte kräver Node)
web/                   React-appen (Vite + TypeScript)
  src/domain/          ren logik utan React: ögonblick, statistik, datum, geo
  src/state/           urvalet som reducer
  src/hooks/           hämtning, sparning och routing
  src/views/           Overview, Picker, Wrapped
```

Servern är ett tunt data-API: den läser biblioteket, gör miniatyrer och sparar urvalet. All logik om ögonblick och statistik ligger i `web/src/domain` och är testad.

## Utveckla

```
python -m fotoar --demo --no-open        # API på :8765 (från src/, eller efter pip install -e .)
cd web && npm install && npm run dev     # Vite skickar /api vidare
npm test                                 # domäntester
npm run build                            # bygger in appen i src/fotoar/web
```
