# Architektur und Daten (Entwurf)

## Stack (Vorschlag)

- App: Expo (React Native) + TypeScript für iOS und Android, Web aus derselben Codebasis.
- Aufzeichnung: Im Browser und in Expo Go nur bei eingeschaltetem Bildschirm (Taschenmodus).
  Bei gesperrtem Handy nur in installierter App, am iPhone also mit Apple-Entwicklerkonto.
- Lift-Erkennung über Höhenwechsel ab 25 m (`src/track/analyse.ts`). Grenzen: Eine Autofahrt bergauf zählt als Lift,
  sehr flache Lifte werden übersehen.
- Karte: MapLibre GL JS 5 als Expo-DOM-Komponente, damit 3D auf iOS, Android und Web gleich läuft.
  Version 5, weil 6 nur als ES-Modul mit separatem Worker kommt.
- Backend: Supabase-Projekt `ski-app` (xxkfvdrauisahiyzhsay), Region eu-central-1.
- 3D: Gelände malt ein Web Worker (`src/map/relief.ts`), Lifte, Kabinen und Bäume zeichnet three.js als Karten-Ebene (`src/map/scene.ts`).

## Kosten: 0 Euro

Privat für wenige Personen, keine Abos, keine Bezahlfunktionen. Supabase bleibt im Free-Tarif:
Datenbank und Speicher sind begrenzt (Tracks komprimieren), und das Projekt pausiert bei längerer Inaktivität.

## Welche Daten wo liegen

| Daten | Ort | Warum |
| --- | --- | --- |
| Pisten, Lifte, Skigebiete | in der App (`data/`) | rund 8 MB, offline durchsuchbar, spart Datenbank |
| Laufende Aufzeichnung | AsyncStorage, alle 20 Punkte | ohne Netz, übersteht Abstürze |
| Fertiger Track (GPS-Punkte) | Postgres `tracks`, 1 komprimierte Zeile pro Tag, nur für den Besitzer | Millionen Zeilen vermeiden, dieselben Zugriffsregeln |
| Tagesstatistik, Abfahrten | Postgres | Abfragen, Vergleiche |
| Live-Standort | Postgres, nur letzter Punkt, mit Ablaufzeit | keine Bewegungshistorie |
| Favoriten, Startgebiet, ausgeblendete Bezirke | Gerät, mit Konto auch Postgres `prefs`, der neuere Stand gewinnt | Safari und Home-Bildschirm-App haben getrennte Speicher |
| Schnee, Wetter, Lawinen | Postgres-Cache, geplanter Job | Quelle nicht pro Nutzer abfragen |

## Tabellen

profiles, friend_codes, friendships, days, tracks, kudos, live, prefs (siehe `supabase/migrations/`)

## Zugriff

- Row Level Security auf jeder Tabelle.
- Skitage: Zahlen für bestätigte Freunde (abschaltbar), der Weg nur für den Besitzer.
- Favoriten, Startgebiet und Bezirke: nur die Person selbst, auch Freunde nicht.
- Eine Testfahrt verlässt das Gerät nie.
- Freundschaften entstehen nur über Code und Bestätigung. Codes raten wird gebremst.
- Live-Standort: nur ausgewählte Freunde und nur bis `expires_at`; danach löschen.
- Der service_role-Key kommt nie in die App.

## Externe Quellen

| Daten | Quelle | Lizenz | Status |
| --- | --- | --- | --- |
| Gebiete, Pisten, Lifte | openskidata.org | ODbL, kommerziell erlaubt, Nennung + Share-alike | geklärt |
| Schneehöhe AT, 1 km, täglich | GeoSphere Austria SNOWGRID-CL | CC BY 4.0, Nennung | geklärt |
| Wettervorhersage | GeoSphere Austria | je Datensatz | prüfen |
| Lawinenbericht | amtliche Warndienste | | prüfen |
| Höhenmodell | Tilezen Joerd (AWS) | Nennung | in Nutzung |
| Hintergrundkarte | OpenFreeMap | Nennung | in Nutzung |
| Bezirksgrenzen | OpenStreetMap über OpenFreeMap | ODbL, Nennung | in Nutzung |
| Offene Lifte/Pisten | Betreiber oder Datenanbieter, Vertrag | | OFFEN |

SNOWGRID ist ein Modell für Naturschnee, keine Pistenschneehöhe.
Bergfex o. Ä. nicht auslesen, sondern nur mit Vereinbarung nutzen.

## Datenschutz (DSGVO)

Standort standardmäßig privat, Teilen nur aktiv und befristet, Konto samt Tracks löschbar,
Export möglich, Start und Ende eines Tracks beim Teilen verbergbar.

## Reihenfolge

1. Karte Österreich mit Suche (ohne Konto): fertig
2. Aufzeichnung, Lift-Erkennung, Tagesstatistik: gebaut, Test auf echtem Gerät offen
3. Konto, Sync, Freunde und Live-Standort: gebaut
4. Schnee, Wetter, Lawinen
