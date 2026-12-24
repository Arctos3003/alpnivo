# AlpNivo

<img src="assets/logo.png" width="220" alt="AlpNivo">

Private 3D-Skikarte für Österreich, für iOS, Android und Web. Ohne Abo, ohne Konto.


Fertig: 3D-Karte mit Pisten und Liften, Suche, Details zu Gebiet, Piste und Lift, Favoriten,
Skitage aufzeichnen mit Lift-Erkennung und Taschenmodus.
Als Nächstes: auf echten Handys testen, dann Konto und Sync. Plan in `replica/architecture.md`, Funktionsliste in `replica/features.csv`.

## Starten

    npm install
    npx expo start

`w` öffnet die Web-Version. Am Handy Expo Go installieren und den QR-Code scannen.

- `npm test` prüft die Lift-Erkennung, `npm run typecheck` die Typen, `npm run build` baut die Web-Version nach `dist/`.
- `npm run data` holt die Pistendaten neu (rund 1 GB Download, höchstens einmal am Tag).

## Online stellen

GitHub Pages, sobald das Repo öffentlich ist und unter Settings → Pages als Quelle „GitHub Actions“ steht.
Danach veröffentlicht jeder Push auf `main` automatisch: `https://arctos3003.github.io/<Name des Repos>/`
Am iPhone in Safari öffnen → Teilen → „Zum Home-Bildschirm“. Danach startet die App auch ohne Netz.

## Aufzeichnung

Bei gesperrtem iPhone: mit einer anderen App aufzeichnen, als GPX exportieren und unter „Meine Tage“ einlesen.

Im Browser und in Expo Go muss der Bildschirm an bleiben, dafür gibt es den Taschenmodus. Am Handy braucht die
Web-Version HTTPS, sonst gibt der Browser keinen Standort frei. Skitage liegen nur auf dem jeweiligen Gerät.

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
