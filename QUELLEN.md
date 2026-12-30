# Quellen und Lizenzen

Geprüft am 24.12.2026. Jede Quelle wurde wirklich abgerufen.

**Regel:** Was frei lizenziert ist, zeigen wir direkt. Alles andere wird nur verlinkt, mit einem Satz, warum. Die Links stehen in [daten/staedte.json](daten/staedte.json), `npm run links` prüft sie alle.

## Überblick

| Bereich | Was direkt angezeigt wird | Was nur verlinkt wird |
|---|---|---|
| Wetter und Wetterwarnungen | alle 10.751 Orte | |
| Meldungen vom Bevölkerungsschutz | alle Orte, je Landkreis | der volle Wortlaut |
| Feiertage und Schulferien | alle Orte, je Bundesland | |
| Öffnungszeiten | alle Orte, soweit Freiwillige sie bei OpenStreetMap eingetragen haben | Notdienst-Apotheken |
| Baustellen auf Autobahnen | alle Orte mit einer Autobahn im Umkreis (15, 20 oder 25 km, je nach Größe) | |
| Baustellen in der Stadt | Berlin, München, Dortmund, Rostock, Wesel | alle anderen Orte, für die es eine amtliche Seite gibt |
| Veranstaltungen | Moers, Köln, Neuss, Ingolstadt und Orte in Rheinland-Pfalz, die ihre Termine an rlpDirekt melden | alle anderen Orte, für die es einen amtlichen Kalender gibt |
| Müllabfuhr | Würzburg, dazu überall die selbst eingetragenen Tonnen | Entsorger, Landkreis oder Gemeinde |
| Bus und Bahn | nur, wenn beim Start eine Kontaktadresse hinterlegt ist, siehe unten | |

Gibt es für einen Bereich keine passende amtliche Seite, sagt die Seite das und verlinkt die Startseite der Stadt oder Gemeinde, sonst die des Landkreises.

## Frei: wird direkt angezeigt

| Quelle | Lizenz | Pflichtangabe | Bemerkung |
|---|---|---|---|
| Wetter und Warnungen, `api.brightsky.dev` | Daten des Deutschen Wetterdienstes, CC BY 4.0 ([DWD](https://www.dwd.de/DE/service/rechtliche_hinweise/rechtliche_hinweise_node.html)) | „Quelle: Deutscher Wetterdienst“ und Hinweis, dass die Daten aufbereitet sind | Freiwilliges Projekt ohne Garantie, deshalb der Ersatz darunter |
| Ersatz fürs Wetter, `api.open-meteo.com` | CC BY 4.0 ([Bedingungen](https://open-meteo.com/en/terms)) | „Weather data by Open-Meteo.com“ mit Link | Nur nicht kommerziell, keine Werbung, unter 10.000 Abrufe am Tag. Abgerufen, aber noch nicht eingebaut |
| Autobahn, `verkehr.autobahn.de` | GeoNutzV laut [GovData](https://www.govdata.de/), Eintrag „Die Autobahn App“ | „Quelle: Die Autobahn GmbH des Bundes“ | Der Eintrag beschreibt die App. Eine eigene Lizenzseite für die Schnittstelle habe ich nicht gefunden |
| Baustellen Wesel, `geoportal.wesel.de` | Datenlizenz Deutschland Zero 2.0 ([Eintrag der Stadt](https://opendata.ruhr/dataset/05170048_0071)) | keine, wir nennen die Stadt trotzdem | Siehe „Widerspruch bei der Lizenz“ |
| Veranstaltungen Moers, `moers.de/jsonapi` | Datenlizenz Deutschland Zero 2.0 ([Eintrag der Stadt](https://opendata.ruhr/dataset/veranstaltungen-in-moers)) | keine, wir nennen die Stadt trotzdem | Wir nehmen nur Titel, Datum, Art, Ort und Link. Bilder und Beschreibungen können von Veranstaltern stammen und bleiben draußen |
| Feiertage und Schulferien, `openholidaysapi.org` | ODbL ([Lizenz](https://github.com/openpotato/openholidaysapi.data)) | „OpenHolidays API, ODbL“ | Liefert beides, deshalb brauchen wir `date.nager.at` nicht (dort nur privat oder gemeinnützig erlaubt) |
| Bevölkerungsschutz, `warnung.bund.de/api31` | Keine ausdrückliche Lizenz gefunden, amtliche Warnungen des Bundes | „Bundesamt für Bevölkerungsschutz und Katastrophenhilfe“ | Wir zeigen nur Titel, Absender und Datum und verlinken den Wortlaut. Warnungen des Wetterdienstes lassen wir hier weg, weil sie schon oben stehen |
| Öffnungszeiten, OpenStreetMap über Geofabrik | ODbL ([Lizenz](https://www.openstreetmap.org/copyright)) | „© OpenStreetMap-Mitwirkende“ mit Link | Supermärkte, Bäcker, Apotheken, Märkte, Wertstoffhöfe, Rathäuser, Büchereien und Bäder. Liegt fertig in `daten/oeffnungszeiten.json`, der Server fragt nie live nach. Herausgefiltert wird alles aus der Deutschland-Datei von [Geofabrik](https://download.geofabrik.de/europe/germany.html). Deren robots.txt verbietet automatisches Laden, deshalb lädt ein Mensch sie im Browser herunter. Öffentliche Overpass-Server werden nicht mehr abgefragt. Fehlen Angaben für Feiertage, Heiligabend oder Silvester, sagt die Seite das, statt „offen“ zu behaupten. Ungenaue Einträge gelten nicht: Supermärkte mit pauschal „täglich“ zählen sonntags nicht als offen, an Weihnachten und Neujahr brauchen sie eine Angabe genau für den Tag, Marktplätze mit Zeiten rund um die Uhr fallen weg. Der Satz zum Ladenschluss um 14 Uhr an einem werktäglichen Heiligabend folgt den Ladenöffnungsgesetzen ([§ 3 LadSchlG](https://www.gesetze-im-internet.de/ladschlg/__3.html) und Landesgesetze), wegen Ausnahmen wie Bahnhöfen steht dort „meist“ |
| Ortsteile und Postleitzahlen, GeoNames | CC BY 4.0 ([Bedingungen](https://www.geonames.org/export/)) | „GeoNames“ mit Link | Nur für die Suche |
| Baustellen Berlin, `api.viz.berlin.de` | Datenlizenz Deutschland Namensnennung 2.0 | „Digitale Plattform Stadtverkehr Berlin“ | |
| Baustellen München, `geoportal.muenchen.de` | Datenlizenz Deutschland Namensnennung 2.0 | „Landeshauptstadt München“ | Von rund 720 Baumaßnahmen zeigen wir nur die, die den Verkehr wirklich einschränken |
| Baustellen Dortmund, `open-data.dortmund.de` | Datenlizenz Deutschland Zero 2.0 | keine, wir nennen die Stadt trotzdem | |
| Baustellen Rostock, `geo.sv.rostock.de` | CC0 | keine, wir nennen die Stadt trotzdem | |
| Veranstaltungen Köln, `stadt-koeln.de/externe-dienste/open-data` | Datenlizenz Deutschland Zero 2.0 | keine, wir nennen die Stadt trotzdem | |
| Veranstaltungen Neuss, `opendata.rhein-kreis-neuss.de` | CC BY 4.0 | „Stadt Neuss“ | |
| Veranstaltungen Ingolstadt, `ingolstadt.live` | CC BY 4.0 | „IFG Ingolstadt AöR“ | Die Quelle nennt keinen Veranstaltungsort, deshalb fehlt er |
| Veranstaltungen Rheinland-Pfalz, `open-rlp.egovernor.de` | Datenlizenz Deutschland Zero 2.0 | keine, wir nennen rlpDirekt trotzdem | Die Quelle enthält keine Links zu den Terminen |
| Müllabfuhr Würzburg, `wuerzburg.opendatasoft.com` | Datenlizenz Deutschland Namensnennung 2.0 | „Stadt Würzburg“ | Der Server liefert alle Stadtteile, die Auswahl bleibt im Browser |
| Rheinpegel, `pegelonline.wsv.de` | Datenlizenz Deutschland Zero 2.0 | keine | Kommt laut Auftrag erst ganz am Ende |
| Karte, `basemap.de` | CC BY 4.0, Bundesamt für Kartographie und Geodäsie ([Bedingungen](https://basemap.de/)) | „© basemap.de / BKG“ mit Monat und Jahr | Kacheln laufen über den eigenen Server und werden dort zwischengespeichert |
| Städte und Gemeinden, Einwohner, Kreise, Webseiten | Wikidata, CC0 | keine | Auch die Auswahl der Wahrzeichen kommt von dort |
| Fotos der Städte | Wikimedia Commons, je Bild verschieden (CC BY, CC BY-SA, gemeinfrei) | Urheber, Lizenz und Hinweis auf die Bearbeitung | Steht unter jedem Foto und gesammelt auf der Seite `/quellen` |
| Oberflächen: Mauer, Asphalt, Putz | Poly Haven, CC0 | keine | |
| Müllwagen | Foto von AWM auf Wikimedia Commons, gemeinfrei | keine | Beschriftung entfernt |
| Schriften Sofia Sans und Archivo | SIL Open Font License 1.1 | keine auf der Seite | Liegen auf dem eigenen Server |

### Widerspruch bei der Lizenz

Im Auftrag steht, die Datensätze von Moers und Wesel seien auf Open.NRW als „Andere geschlossene Lizenz“ eingetragen. Das stimmt, aber Open.NRW übernimmt diese Einträge nur von opendata.ruhr. Dort haben die Städte selbst **Datenlizenz Deutschland Zero 2.0** angegeben, also freie Nutzung ohne Bedingungen. Sehr wahrscheinlich geht die Angabe beim Übernehmen verloren.

Deshalb zeigen wir diese beiden Datensätze an. Vor einer Veröffentlichung sollte jede Stadt das kurz bestätigen.

## Bus und Bahn

Die Abfahrten kommen von [Transitous](https://transitous.org/). Das Projekt verlangt eine Kontaktadresse in jeder Anfrage, einen offenen Quellcode, keine kommerzielle Nutzung und einen Link auf seine [Quellenliste](https://transitous.org/sources/). Ohne die Umgebungsvariable `KONTAKT` fragt der Server dort nie an, und die Seite zeigt nur einen Platzhalter. Seit dem 30.12.2026 ist er mit echten Daten geprüft.

Vor dem Veröffentlichen muss der Quellcode unter einer offenen Lizenz öffentlich sein, vorher sind nur kleine Tests erlaubt. Wer mehr als etwa 720 Anfragen in 24 Stunden erwartet, soll sich vorher mit Transitous abstimmen. Der Server merkt sich Haltestellen 14 Tage und Abfahrten eine Minute, eine offene Seite fragt alle zwei Minuten nach.

Rufbusse sind als solche gekennzeichnet, weil sie ohne Bestellung nicht fahren.

## So sind die Links für alle Orte entstanden

Die Startseiten kommen aus Wikidata. Von dort aus hat ein Programm am 24.12.2026 nach den Seiten zu Müllabfuhr, Baustellen und Veranstaltungen gesucht. Es hat dabei nur Links gelesen, `robots.txt` beachtet und keine Inhalte übernommen. Für einige große Städte habe ich die Links von Hand gewählt. 19.850 Adressen wurden aufgerufen: 17.523 antworten, 305 sind tot und wurden entfernt, 2.022 gaben keine klare Antwort und bleiben stehen.

Ob jede gefundene Seite inhaltlich die beste ist, hat für die kleinen Orte niemand einzeln nachgesehen.

## Fachkürzel der Autobahn

Die Titel der Autobahn GmbH enthalten viele Kürzel. Wir schreiben sie aus (TB wird Talbrücke, FBE wird Fahrbahnerneuerung). Bleibt danach noch etwas Unverständliches stehen, nennen wir nur die Art der Arbeit, zum Beispiel „Fahrbahn wird erneuert“. Die Regeln stehen in `src/quellen/klartext.ts`.

## Nicht frei: wird nur verlinkt

Diese Bedingungen habe ich am Niederrhein einzeln gelesen. Für alle übrigen Orte gilt ohne Prüfung dasselbe: ohne klare Freigabe nur ein Link.

| Anbieter | Was | Was dort steht |
|---|---|---|
| ENNI (Moers) | Müll, Stadtbaustellen | Vervielfältigen von Informationen oder Daten nur mit vorheriger Zustimmung ([Impressum](https://www.enni.de/impressum)) |
| ASG Wesel | Müll | Keine Freigabe gefunden, also behandeln wir es als geschützt |
| WeselMarketing | Veranstaltungen | Texte und Bilder urheberrechtlich geschützt ([Impressum](https://www.wesel-tourismus.de/impressum)) |
| Stadt Kamp-Lintfort | Müll, Baustellen, Veranstaltungen | Nur mit vorheriger Zustimmung ([Impressum](https://www.kamp-lintfort.de/impressum)) |
| GSAK (Krefeld) | Müll | Nur mit schriftlicher Zustimmung ([Impressum](https://www.gsak.de/de/impressum)) |
| Stadt Krefeld, KBK | Baustellen | Stadtseite geschützt ([Impressum](https://www.krefeld.de/impressum)), beim KBK keine Freigabe gefunden |
| Stadt Kleve, USK | Müll, Baustellen, Veranstaltungen | Nur mit schriftlicher Zustimmung ([Impressum](https://www.kleve.de/impressum)) |
| Stadt Rheinberg | Müll, Veranstaltungen | Inhalte urheberrechtlich geschützt ([Impressum](https://www.rheinberg.de/impressum)). Müll nur als PDF |

Das Projekt `mampfes/hacs_waste_collection_schedule` beschreibt technische Zugänge zu ENNI, ASG Wesel, Kamp-Lintfort (MyMüll), GSAK und USK Kleve. Ein technischer Zugang ist aber keine Erlaubnis, deshalb nutzen wir ihn nicht.

## Geht zurzeit nicht

- **Abfallkalender Moers als offene Daten:** opendata.ruhr führt ihn als frei, mit Dateien für 2026. Das Ursprungsportal offenesdatenportal.de verweigert aber den Zugriff („keine Berechtigung“). Der Datensatz wurde offenbar auf nicht öffentlich gestellt. In der Mail an Moers fragen wir danach. Das wäre der sauberste Weg zu echten Müllterminen.
- **Veranstaltungen Krefeld:** als Datenlizenz Deutschland Zero freigegeben, die Adresse antwortet mit 404. Eine neue offizielle Adresse habe ich nicht gefunden.
- **Veranstaltungen Wesel:** die eingetragene Adresse stammt von der alten Tourismusseite (laut Auftrag 404). Verlinkt ist der neue Kalender.
- **Landes- und Bundesstraßen (Mobilithek):** frei (Datenlizenz Deutschland Zero 2.0), jede Minute neu, Format XML. Man braucht aber ein Konto, und Straßen.NRW muss den Zugang freischalten. Das Konto musst du selbst anlegen: [Angebot in der Mobilithek](https://mobilithek.info/offers/648508602333433856). Bis dahin verlinken wir [Verkehr.NRW](https://www.verkehr.nrw/).
- **Müllabfuhr Bonn:** frei (CC BY 4.0), aber 26 MB groß, nach einzelnen Adressen sortiert und nur bis Ende Dezember 2026 gefüllt. Sobald die Termine für 2027 da sind, lohnt sich der Anschluss.
- **Stadtbaustellen Rheinberg:** auf der Seite der Stadt keine Übersicht gefunden.

## Abweichungen vom Auftrag

- `field_evt_when` bei den Moerser Veranstaltungen enthält keine Uhrzeit, sondern technische Zeitstempel. Die richtige Uhrzeit steht in `field_evt_date`.
- Die Autobahn-Daten melden jede Baustelle je Fahrtrichtung und Auffahrt einzeln. Wir fassen sie über den Projektnamen zusammen.
- `robots.txt` der Stadtseiten sperrt nur Verwaltungs- und Suchseiten. Wir lesen ohnehin keine Webseiten aus.
