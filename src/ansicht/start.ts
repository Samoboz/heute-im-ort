import { alsCss } from "../himmelsfarben.ts";
import { LAENDER } from "../laender.ts";
import type { Stadt } from "../modell.ts";
import { bildnachweis, himmelFlaeche, himmelslage, himmelStil, tageslicht } from "./held.ts";
import { STADTBAUSTELLEN, STADTMUELL, STADTVERANSTALTUNGEN } from "../quellen/verzeichnis.ts";
import { rahmen, type Rahmen } from "./seite.ts";
import { html } from "./text.ts";

const MITTE = { lat: 51.16, lon: 10.45 };

const ANGEBOT = "Müllabfuhr, Wetter, Öffnungszeiten, Baustellen und Veranstaltungen für jede Stadt und jede Gemeinde in Deutschland.";
const ORTSWAHL = `<button type="button" class="ortstafel" id="ortstafel" aria-haspopup="dialog"><span class="ortsname">Dein Ort</span><span class="ortszusatz">Name oder Postleitzahl</span></button>`;

export function startseite(auswahl: Stadt[], r: Rahmen, jetzt: Date): string {
  const himmel = himmelslage(MITTE, null, jetzt);
  const reihe = auswahl.map((s) => `<a class="silhouette" href="/${s.id}"><img src="/bilder/${s.bild!.datei.replace(".avif", "-klein.avif")}" width="${s.bild!.breite}" height="${s.bild!.hoehe}" alt=""><span>${html(s.name)}</span></a>`).join("");
  return rahmen(
    "Heute im Ort",
    ANGEBOT,
    `<main class="start"><section id="heute" class="held schrift-${himmel.bild.schrift}" style="${himmelStil(himmel)};background:${alsCss(himmel.bild.mitte)}">${himmelFlaeche(himmel)}<div class="ansage"><h1>Heute im Ort</h1><p>${ANGEBOT}</p><div class="ortswahl">${ORTSWAHL}<button type="button" class="standort">Meinen Standort nehmen</button></div></div>${tageslicht(himmel)}<nav class="silhouetten" aria-label="Beispiele">${reihe}</nav><canvas id="niederschlag" aria-hidden="true"></canvas></section></main><footer><div class="inhalt"><p class="wege"><a href="/staedte">Alle Orte</a><a href="/quellen">Quellen und Bilder</a><a href="https://github.com/Samoboz/heute-im-ort" rel="noopener">Quellcode</a></p></div></footer>`,
    r,
  );
}

const liste = (staedte: Stadt[]) => `<ul class="staedte">${[...staedte].sort((a, b) => a.name.localeCompare(b.name, "de")).map((s) => `<li><a href="/${s.id}">${html(s.name)}</a></li>`).join("")}</ul>`;

export function staedteliste(staedte: Stadt[], r: Rahmen): string {
  const bloecke = Object.entries(LAENDER).map(([kurz, name]) => {
    const orte = staedte.filter((s) => s.land === kurz);
    const gemeinden = orte.filter((s) => !s.stadtrecht).length;
    return `<section><h2>${name}</h2>${liste(orte.filter((s) => s.stadtrecht))}${gemeinden ? `<p><a href="/staedte/${kurz.toLowerCase()}">Auch die ${gemeinden.toLocaleString("de-DE")} Gemeinden in ${name} zeigen</a></p>` : ""}</section>`;
  });
  return rahmen("Alle Orte", "Alle Städte und Gemeinden in Deutschland", `<main class="schlicht"><div class="inhalt"><h1>Alle Orte</h1>${bloecke.join("")}</div></main>`, r);
}

export function landesliste(staedte: Stadt[], land: string, r: Rahmen): string {
  const kreise = Map.groupBy(staedte.filter((s) => s.land === land), (s) => s.kreis ?? "Kreisfreie Städte");
  const bloecke = [...kreise].sort(([a], [b]) => a.localeCompare(b, "de")).map(([kreis, orte]) => `<section><h2>${html(kreis)}</h2>${liste(orte)}</section>`);
  return rahmen(`Alle Orte in ${LAENDER[land]}`, `Alle Städte und Gemeinden in ${LAENDER[land]}`, `<main class="schlicht"><div class="inhalt"><h1>${LAENDER[land]}</h1><p><a href="/staedte">Alle Bundesländer</a></p>${bloecke.join("")}</div></main>`, r);
}

export function quellenseite(staedte: Stadt[], r: Rahmen): string {
  const lizenz = (q: { lizenz: string; lizenzUrl: string }) => `<a href="${q.lizenzUrl}" rel="license noopener">${q.lizenz}</a>`;
  const gruppe = (was: string, quellen: { anbieter: string; lizenz: string; lizenzUrl: string }[]): [string, string][] => quellen.map((q) => [`${was}: ${q.anbieter}`, lizenz(q)]);
  const quellen: [string, string][] = [
    ["Wetter und Wetterwarnungen", "Deutscher Wetterdienst, über Bright Sky aufbereitet, CC BY 4.0"],
    ["Meldungen vom Bevölkerungsschutz", "Bundesamt für Bevölkerungsschutz und Katastrophenhilfe, warnung.bund.de"],
    ["Baustellen auf Autobahnen", "Die Autobahn GmbH des Bundes, Geodatennutzungsverordnung"],
    ...gruppe("Baustellen", Object.values(STADTBAUSTELLEN)),
    ...gruppe("Veranstaltungen", Object.values(STADTVERANSTALTUNGEN)),
    ...gruppe("Abfuhrtermine", Object.values(STADTMUELL)),
    ["Öffnungszeiten", `© <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap-Mitwirkende</a>, ODbL`],
    ...(r.mitAbfahrten ? [["Bus und Bahn", `<a href="https://transitous.org/sources/" rel="noopener">Transitous und die dort genannten Verkehrsbetriebe</a>`] as [string, string]] : []),
    ["Feiertage und Schulferien", "OpenHolidays API, ODbL"],
    ["Karte", "basemap.de / Bundesamt für Kartographie und Geodäsie, CC BY 4.0"],
    ["Orte, Einwohner und Webseiten", "Wikidata, CC0"],
    ["Ortsteile und Postleitzahlen", `<a href="https://www.geonames.org/" rel="noopener">GeoNames</a>, CC BY 4.0`],
    ["Mauer, Asphalt und Putz", "Poly Haven, CC0"],
    ["Müllwagen", "Foto von AWM, gemeinfrei, Beschriftung entfernt"],
  ];
  const mit = staedte.filter((s) => s.bild).sort((a, b) => a.name.localeCompare(b.name, "de"));
  return rahmen(
    "Quellen und Bilder",
    "Woher die Daten und Bilder kommen",
    `<main class="schlicht"><div class="inhalt"><h1>Quellen und Bilder</h1><dl class="quellen">${quellen.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl><h2 id="nur-verlinkt">Warum manches nur verlinkt ist</h2><p>Abfuhrtermine, Straßenbaustellen und Veranstaltungen gehören der Stadt oder dem Entsorger. Zeigen dürfen wir sie nur, wenn sie zur Weiterverwendung freigegeben sind. Das haben bisher wenige getan. Überall sonst führt dich ein Link direkt auf die richtige Seite.</p><p>Arbeitest du bei einer Stadt und möchtest Daten freigeben? Am einfachsten geht das über <a href="https://www.govdata.de/" rel="noopener">GovData</a>, das Datenportal für Deutschland.</p><h2>Fotos der Städte</h2><p>Bei den meisten Fotos ist der Himmel entfernt und durch das aktuelle Wetter ersetzt. Bearbeitete Fotos stehen unter derselben Lizenz wie das Original.</p><ul class="bildliste">${mit.map((s) => `<li><strong>${html(s.name)}:</strong> ${bildnachweis(s.bild!)}</li>`).join("")}</ul></div></main>`,
    r,
  );
}

export function fehlerseite(r: Rahmen): string {
  return rahmen("Seite nicht gefunden", "Diese Seite gibt es nicht", `<main class="schlicht"><div class="inhalt"><h1>Diese Seite gibt es nicht</h1><p>Suche deinen Ort nach Name oder Postleitzahl.</p>${ORTSWAHL}<p><a href="/staedte">Alle Orte als Liste</a></p></div></main>`, r);
}
