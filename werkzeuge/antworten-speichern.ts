import { mkdirSync, writeFileSync } from "node:fs";
import { abrufen } from "../src/abruf.ts";
import { berlinDatum, tagePlus } from "../src/zeit.ts";

const jetzt = new Date();
const heute = berlinDatum(jetzt);
const ort = "lat=51.4516&lon=6.6408&tz=Europe/Berlin";
const bahn = "https://verkehr.autobahn.de/o/autobahn/A57/services";
const auswahl = (land: string) => `countryIsoCode=DE&subdivisionCode=DE-${land}&languageIsoCode=DE&validFrom=2026-08-01&validTo=2027-07-31`;
const QUELLEN: Record<string, string> = {
  "wetter-jetzt.json": `https://api.brightsky.dev/current_weather?${ort}`,
  "wetter-vorhersage.json": `https://api.brightsky.dev/weather?${ort}&date=${heute}&last_date=${tagePlus(heute, 8)}`,
  "warnungen-alle.json": "https://api.brightsky.dev/alerts",
  "autobahn-arbeiten.json": `${bahn}/roadworks`,
  "autobahn-sperrungen.json": `${bahn}/closure`,
  "wesel-baustellen.csv": "https://geoportal.wesel.de/opendata/Baustellen/Baustellen.csv",
  "moers-veranstaltungen.json": "https://www.moers.de/jsonapi/node/event?filter%5Bstatus%5D%5Bvalue%5D=1&include=field_evt_type_ref,field_evt_media_venue_ref",
  "feiertage-nw.json": `https://openholidaysapi.org/PublicHolidays?${auswahl("NW")}`,
  "feiertage-by.json": `https://openholidaysapi.org/PublicHolidays?${auswahl("BY")}`,
  "notfall.json": "https://warnung.bund.de/api31/dashboard/100440000000.json",
  "berlin-baustellen.json": "https://api.viz.berlin.de/daten/baustellen_sperrungen_viz.json",
  "muenchen-baustellen.json":
    "https://geoportal.muenchen.de/geoserver/mor_wfs/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=mor_wfs:baustellen_opendata&outputFormat=application/json&srsName=EPSG:4326",
  "dortmund-baustellen.json": "https://open-data.dortmund.de/api/v2/catalog/datasets/fb66-baustellen-tagesaktuell/exports/json",
  "rostock-baustellen.json": "https://geo.sv.rostock.de/download/opendata/baustellen/baustellen.json",
  "koeln-veranstaltungen.json": "https://www.stadt-koeln.de/externe-dienste/open-data/events-od.php",
  "neuss-veranstaltungen.json": `https://opendata.rhein-kreis-neuss.de/api/v2/catalog/datasets/stadt-neuss-veranstaltungskalender/exports/json?where=${encodeURIComponent(`datetimeend>=date'${heute}'`)}&limit=400`,
  "ingolstadt-veranstaltungen.json": "https://ingolstadt.live/api/v1/getAllEvents/?type=json",
  "rlp-veranstaltungen.json": "https://open-rlp.egovernor.de/metaData/event/data",
  "wuerzburg-muell.json": "https://wuerzburg.opendatasoft.com/api/v2/catalog/datasets/abfallkalender-wuerzburg/exports/json",
  "ferien-nw.json": `https://openholidaysapi.org/SchoolHolidays?${auswahl("NW")}`,
};
const HOECHSTENS = 120;
const LISTENFELD = /^(alerts|features|items|data)$/;

function gekuerzt(text: string): string {
  const inhalt = JSON.parse(text) as unknown;
  const stichprobe = (liste: unknown[]) => (liste.length <= HOECHSTENS ? liste : Array.from({ length: HOECHSTENS }, (_, i) => liste[Math.floor((i * liste.length) / HOECHSTENS)]));
  if (Array.isArray(inhalt)) return JSON.stringify(stichprobe(inhalt));
  return JSON.stringify(Object.fromEntries(Object.entries(inhalt as object).map(([feld, wert]) => [feld, LISTENFELD.test(feld) && Array.isArray(wert) ? stichprobe(wert) : wert])));
}

const ordner = new URL("../tests/antworten/", import.meta.url);
mkdirSync(ordner, { recursive: true });
await Promise.all(
  Object.entries(QUELLEN).map(async ([name, adresse]) => {
    const text = await abrufen(adresse, 60000);
    writeFileSync(new URL(name, ordner), /^(warnungen|notfall|.*-(baustellen|veranstaltungen|muell))/.test(name) && name.endsWith(".json") && !name.startsWith("moers") ? gekuerzt(text) : text);
  }),
);
writeFileSync(new URL("zeitpunkt.json", ordner), JSON.stringify({ jetzt: jetzt.toISOString() }));
