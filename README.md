# Heute im Ort

Eine Seite je Ort, für alle 10.751 Städte und Gemeinden in Deutschland: Müllabfuhr mit eigenen Terminen, Wetter mit Warnungen, Öffnungszeiten, Bus und Bahn, Baustellen und Veranstaltungen. Oben steht bei 2.056 Städten das Wahrzeichen vor dem Himmel, wie er dort gerade ist. Orte ohne Foto zeigen nur den Himmel.

Der erste Bildschirm beantwortet alles Wichtige ohne Klick, immer in derselben Reihenfolge: Müll, Wetter, Offen, Abfahrt, Straßen, Los ist. Welcher Text dort steht, legt `src/ansicht/ueberblick.ts` fest. Jede Zeile führt zu den Einzelheiten darunter oder direkt auf die amtliche Seite.

Frei nutzbare Daten zeigt die Seite direkt. Alles andere verlinkt sie auf die amtliche Seite und sagt das auch. Welche Quelle unter welcher Lizenz steht, erklärt [QUELLEN.md](QUELLEN.md).

## Starten

Du brauchst Node.js ab Version 24.

```
npm install
npm start
```

Danach läuft die Seite unter http://localhost:4189, eine einzelne Stadt zum Beispiel unter http://localhost:4189/moers.

Mit Docker:

```
docker build -t heute-im-ort .
docker run -p 4189:4189 -v heute-im-ort:/speicher heute-im-ort
```

Einstellbar über Umgebungsvariablen: `PORT` (4189), `ADRESSE` (127.0.0.1), `ABLAGE` (Ordner für die zwischengespeicherten Antworten und Kartenkacheln) und `KONTAKT`.

`KONTAKT` ist eine E-Mail-Adresse oder Webadresse, die bei jeder Anfrage an den Fahrplandienst Transitous mitgeschickt wird. `npm start` liest sie aus der Datei `.env` (`KONTAKT=...`), die nicht mit veröffentlicht wird. Nur wenn sie gesetzt ist, zeigt „Bus und Bahn“ Abfahrten. Sonst steht dort ein Platzhalter. Lies vorher die Bedingungen in [QUELLEN.md](QUELLEN.md).

## Was nicht in diesem Repo liegt

Die Fotos der Städte (`bilder/`, rund 930 MB) und die Rohdaten (`werkzeuge/roh/`, rund 2,2 GB) sind zu groß. Ohne Fotos zeigt die Seite nur den Himmel, wo sonst das Wahrzeichen steht, und das Docker-Abbild braucht den Ordner `bilder`. Beides lässt sich mit den Programmen in `werkzeuge/` neu erzeugen.

## Prüfen

| Befehl | Was er macht |
|---|---|
| `npm test` | Prüft jede Quelle mit gespeicherten echten Antworten, dazu Zeitumstellung, Jahreswechsel, Doppelte und den Ausfall jeder einzelnen Quelle |
| `npm run typen` | Prüft die Typen |
| `npm run links` | Ruft alle amtlichen Links auf und merkt sich tote Adressen |
| `npm run oeffnungszeiten` | Frischt alle Öffnungszeiten auf. Vorher [germany-latest.osm.pbf](https://download.geofabrik.de/europe/germany.html) (4,9 GB) im Browser in den Ordner Downloads laden, automatisches Laden erlaubt Geofabrik nicht. Danach kann die Datei weg. Beim ersten Mal einmalig `python -m venv werkzeuge/.venv` und `werkzeuge\.venv\Scripts\python -m pip install osmium` ausführen |
| `npm run antworten` | Holt die echten Antworten für die Tests neu |

Mit `?himmel=2026-07-01T18:45:00Z` hinter der Adresse siehst du den Himmel zu einer anderen Zeit. Die Daten bleiben dabei die von jetzt.

## Einen Ort ändern

Die Orte stehen in `daten/staedte.json`. Diese Datei wird gebaut, ändere sie deshalb nicht von Hand. Stattdessen:

1. Trage Links für einen Ort in `werkzeuge/roh/kuratiert.json` ein (`m` Müllabfuhr, `b` Baustellen, `v` Veranstaltungen, jeweils mit `anbieter` und `url`), eine andere Startseite in `werkzeuge/roh/webseiten.json`. Handarbeit gewinnt immer gegen automatisch gefundene Links.
2. Führe `npm run staedte` aus. Der laufende Server übernimmt die Änderung nach spätestens 20 Sekunden.

Die Liste der Gemeinden erneuert `node werkzeuge/gemeinden-holen.ts`, fehlende Links sucht `node werkzeuge/links-suchen.ts`.

## Eine neue Datenquelle anschließen

Jede Quelle ist eine Datei in `src/quellen/` mit zwei Funktionen: eine holt die Antwort, eine liest sie. Die Lesefunktion bekommt einen Test mit einer gespeicherten echten Antwort. Baustellen, Veranstaltungen und Abfuhrtermine einer Stadt trägst du danach in `src/quellen/verzeichnis.ts` ein und ordnest sie in `werkzeuge/staedte-bauen.ts` unter `FREIE_DATEN` dem Ort zu.

Fällt eine Quelle aus, zeigt die Seite die letzten guten Daten mit Zeitangabe, die anderen Bereiche laufen weiter. Wie lange alte Daten gelten, steht in `src/lage.ts` unter `FRISTEN`. Warnungen verfallen nach einer Stunde, Wetter nach einem Tag. Danach sagt die Seite, dass sie nichts weiß, statt Entwarnung zu geben.

## Fotos der Städte

Die Fotos kommen von Wikimedia Commons. Der Himmel wird auf dem Prozessor entfernt, eine Grafikkarte ist nicht nötig. Diese drei Programme laufen gleichzeitig, jedes in einem eigenen Fenster:

1. `node werkzeuge/bilder-laden.ts` lädt fehlende Fotos, eines je Sekunde, die größten Städte zuerst.
2. `python werkzeuge/freistellen.py <Modell> werkzeuge/roh bilder 0` entfernt den Himmel. Das Modell ist SAM 2.1 small. Mehrere Arbeiter laufen mit verschiedenen Nummern am Ende gleichzeitig.
3. `node werkzeuge/bilder-uebernehmen.ts` bringt fertige Fotos alle vier Minuten auf die Webseite. Einmalig geht das auch mit `npm run staedte`.

Du kannst alles jederzeit abbrechen und später neu starten, Fertiges bleibt erhalten.

Jede Stadt hat bis zu fünf Motive. Genommen wird das erste, bei dem sich der Himmel sauber entfernen lässt und das nicht bei Nacht aufgenommen wurde. Gefällt dir ein Motiv nicht, schreibe seinen Bildnamen in `werkzeuge/roh/gesperrt.json`. In `werkzeuge/roh/erlaubt.json` stehen Bilder, die trotz strenger Prüfung bleiben sollen. Bilder in `werkzeuge/roh/ganz.json` behalten ihren eigenen Himmel.

Ein eigenes Motiv für eine Stadt trägst du in `werkzeuge/roh/handbilder.json` ein: Name der Stadt, Name des Bauwerks und die Bildnamen von Wikimedia Commons. Danach `node werkzeuge/handbilder.ts` starten und die drei Programme von oben noch einmal laufen lassen.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/` | Server, Zwischenspeicher, Quellen und Seiten |
| `web/` | Himmel, Karte, Suche und Gestaltung für den Browser |
| `daten/`, `bilder/` | Fertige Ortsliste, Suchverzeichnis, Öffnungszeiten und Fotos |
| `werkzeuge/` | Programme, die Städteliste, Links und Fotos erzeugen |
| `tests/` | Tests und gespeicherte echte Antworten |
| `config/` | Von Hand geprüfte Links vom Niederrhein |

## Datenschutz

Der gewählte Ort, die eingetragenen Tonnen, eine eingelesene Kalenderdatei, der Stadtteil in Würzburg und der Standort bleiben im Browser. Beim Suchen geht das getippte Wort an den eigenen Server. Er protokolliert keine Aufrufe. Schriften, Karte und Bilder kommen vom eigenen Server, der Browser fragt keine fremden Dienste.

## Vor einer Veröffentlichung

Hole dir von Moers und Wesel eine kurze Bestätigung der Lizenz. Dazu brauchst du ein Impressum und eine Datenschutzerklärung.

Die Teile unter ODbL (Öffnungszeiten, Feiertage) dürfen weitergegeben werden, müssen aber unter derselben Lizenz bleiben.

## Lizenz

Der Programmcode steht unter der [GNU AGPL 3.0](LICENSE). Wer eine veränderte Fassung online anbietet, muss auch deren Quellcode offenlegen.

Die Daten in `daten/`, die gespeicherten Antworten in `tests/antworten/` und die Bilder in `web/bilder/` gehören nicht dazu. Für sie gelten die Lizenzen der jeweiligen Quelle, siehe [QUELLEN.md](QUELLEN.md). Die Öffnungszeiten stammen von © OpenStreetMap-Mitwirkenden und stehen unter der ODbL.
