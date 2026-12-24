# ski-app

Private 3D-Skikarte für Österreich, für iOS, Android und Web. Ohne Abo, ohne Konto.
„Ski Österreich“ ist nur ein Arbeitstitel.

Fertig: 3D-Karte mit Pisten und Liften, Suche, Details zu Gebiet, Piste und Lift, Favoriten.
Als Nächstes: Skitage aufzeichnen. Plan in `replica/architecture.md`, Funktionsliste in `replica/features.csv`.

## Starten

    npm install
    npx expo start

`w` öffnet die Web-Version. Am Handy Expo Go installieren und den QR-Code scannen.

- `npm run typecheck` prüft die Typen, `npm run build` baut die Web-Version nach `dist/`.
- `npm run data` holt die Pistendaten neu (rund 1 GB Download, höchstens einmal am Tag).

## Daten

Die Dateien in `data/` sind aus OpenSkiData abgeleitet und stehen unter der
[ODbL](https://opendatacommons.org/licenses/odbl/):
Data from OpenSkiData / OpenSkiMap.org, © OpenStreetMap contributors (ODbL), Skimap.org, Who's On First, © Mapterhorn.
Hintergrundkarte: OpenFreeMap. Gelände: Tilezen Joerd. Die Quellenangabe auf der Karte muss bleiben.

Die App zeigt nicht, was gerade offen ist. Maßgeblich sind immer Skigebiet und Lawinenwarndienst.

## Replica-Skills

In `.claude/skills/` liegen die elf Skills aus
[replica-skill](https://github.com/Jakeschincariol/replica-skill)
(MIT, Stand `77c9436`, Lizenz in `.claude/skills/REPLICA-LICENSE`). Start mit `/replica-recon`.
