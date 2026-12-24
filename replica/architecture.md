# Architektur und Daten (Entwurf)

## Stack (Vorschlag)

- App: Expo (React Native) + TypeScript für iOS und Android, Web aus derselben Codebasis.
- Aufzeichnung nur in den nativen Apps: Browser liefern bei gesperrtem Handy kein GPS.
- Karte: MapLibre. 3D-Gelände auf iOS/Android früh als Prototyp prüfen.
- Backend: eigenes Supabase-Projekt, getrennt von Gyvora, Region eu-central-1.

## Welche Daten wo liegen

| Daten | Ort | Warum |
| --- | --- | --- |
| Pisten, Lifte (Geometrie) | Kartenkacheln als statische Dateien | groß, für alle gleich |
| Skigebiete, Pisten-/Liftnamen | Postgres + PostGIS | Suche, Zuordnung |
| Laufende Aufzeichnung | SQLite auf dem Handy | funktioniert ohne Netz |
| Fertiger Track (GPS-Punkte) | Supabase Storage, 1 komprimierte Datei pro Tag | Millionen Zeilen vermeiden |
| Tagesstatistik, Abfahrten | Postgres | Abfragen, Vergleiche |
| Live-Standort | Postgres, nur letzter Punkt, mit Ablaufzeit | keine Bewegungshistorie |
| Schnee, Wetter, Lawinen | Postgres-Cache, geplanter Job | Quelle nicht pro Nutzer abfragen |

## Tabellen

profiles, resorts, runs, lifts, ski_days, day_segments, friendships,
location_shares, live_locations, resort_conditions, favorites

## Zugriff

- Row Level Security auf jeder Tabelle.
- Skigebiete und Bedingungen: öffentlich lesbar, nur der Server schreibt.
- Skitage: nur Besitzer, außer ausdrücklich mit Freunden geteilt.
- Live-Standort: nur ausgewählte Freunde und nur bis `expires_at`; danach löschen.
- Der service_role-Key kommt nie in die App.

## Externe Quellen

| Daten | Quelle | Lizenz | Status |
| --- | --- | --- | --- |
| Gebiete, Pisten, Lifte | openskidata.org | ODbL, kommerziell erlaubt, Nennung + Share-alike | geklärt |
| Schneehöhe AT, 1 km, täglich | GeoSphere Austria SNOWGRID-CL | CC BY 4.0, Nennung | geklärt |
| Wettervorhersage | GeoSphere Austria | je Datensatz | prüfen |
| Lawinenbericht | amtliche Warndienste | | prüfen |
| Höhenmodell | | | prüfen |
| Offene Lifte/Pisten | Betreiber oder Datenanbieter, Vertrag | | OFFEN |

SNOWGRID ist ein Modell für Naturschnee, keine Pistenschneehöhe.
Bergfex o. Ä. nicht auslesen, sondern nur mit Vereinbarung nutzen.

## Datenschutz (DSGVO)

Standort standardmäßig privat, Teilen nur aktiv und befristet, Konto samt Tracks löschbar,
Export möglich, Start und Ende eines Tracks beim Teilen verbergbar.

## Reihenfolge

1. Karte Österreich mit Suche (ohne Konto)
2. Aufzeichnung auf echtem Gerät, Lift-Erkennung, Tagesstatistik
3. Konto und Sync
4. Schnee, Wetter, Lawinen
5. Freunde und Live-Standort
