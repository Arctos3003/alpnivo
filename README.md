# AlpNivo

<img src="assets/logo.png" width="220" alt="AlpNivo">

Private 3D-Ski-App für Österreich, für iOS, Android und Web. Ohne Abo. Ein Konto braucht nur, wer Freunde oder Sicherung will.

Fertig: 3D-Karte mit gemaltem Gelände, fahrenden Liften, Bäumen und Häusern, Suche, eigener Standort, Hangneigung,
Skitouren (in den Einstellungen einschaltbar), Lieblings-Skigebiete mit Startgebiet, Bundesländer und Bezirke zum
Ausblenden, Skitage mit Namen der Lifte und Pisten, Höhenprofil und Abspielen,
Konto mit Sicherung, Freunde mit Rangliste, Kudos und befristetem Live-Standort.
Als Nächstes: Test auf echten Handys, dann Schnee, Wetter und Lawinen. Plan in `replica/architecture.md`, Funktionsliste in `replica/features.csv`.

## Starten

    npm install
    npx expo start

`w` öffnet die Web-Version. Am Handy Expo Go installieren und den QR-Code scannen.

- `npm test` prüft die Lift-Erkennung, `npm run typecheck` die Typen, `npm run build` baut die Web-Version nach `dist/`.
- `npm run data` holt die Pistendaten neu (rund 1 GB Download, höchstens einmal am Tag) und ordnet sie den Bezirken zu.
  Die Bezirksgrenzen in `data/bezirke.json` stammen aus OpenStreetMap (ODbL).

## Online stellen

Läuft über GitHub Pages (Settings → Pages → Quelle „GitHub Actions“, Repo muss öffentlich sein).
Jeder Push auf `main` veröffentlicht automatisch: https://arctos3003.github.io/alpnivo/
Am iPhone in Safari öffnen → Teilen → „Zum Home-Bildschirm“. Danach startet die App auch ohne Netz.

## Aufzeichnung

Bei gesperrtem iPhone: mit einer anderen App aufzeichnen, als GPX exportieren und unter „Meine Tage“ einlesen.

Im Browser und in Expo Go muss der Bildschirm an bleiben, dafür gibt es den Taschenmodus. Am Handy braucht die
Web-Version HTTPS, sonst gibt der Browser keinen Standort frei. Ohne Konto liegen Skitage nur auf dem Gerät.

„Testfahrt starten“ unter „Skitag“ spielt eine Runde im Lieblingsgebiet nach, zehnmal so schnell. So lässt sich alles auch
drinnen ausprobieren. Sie wird weder gespeichert noch geteilt.

## Konten (Supabase)

Projekt `ski-app`, Tabellen und Regeln in `supabase/migrations/`. Nach jeder Änderung an den Regeln `supabase/tests/zugriff.sql`
im SQL-Editor ausführen: Der Test legt drei erfundene Personen an, prüft, wer was sieht, und bricht am Ende absichtlich ab,
damit nichts gespeichert bleibt. Er muss mit „0 Fehler“ enden.

Einstellungen, die nur im Dashboard gehen:

- Neue Konten erlauben oder sperren: Authentication → Sign In / Providers → „Allow new users to sign up“
- „Confirm email“ aus, weil der Gratis-Versand Mails nur an Mitglieder der eigenen Supabase-Organisation schickt.
  Aus demselben Grund setzt man das Passwort anderer Personen im Dashboard zurück.
- Authentication → URL Configuration: Site URL und Redirect URL `https://arctos3003.github.io/alpnivo/`

In der App steht nur der öffentliche Schlüssel (`src/config.ts`). Der geheime gehört nie in dieses Repo.
`npm audit` meldet Schwachstellen in `domutils`, `css-what` und `minimatch`. Sie betreffen das Einlesen fremder SVG-Dateien und
das Bauen der App; AlpNivo liest keine fremden SVG-Dateien.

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
