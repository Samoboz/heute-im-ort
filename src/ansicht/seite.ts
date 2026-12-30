import type { Lage, Stadt } from "../modell.ts";
import { STADTMUELL, STADTVERANSTALTUNGEN } from "../quellen/verzeichnis.ts";
import { berlinDatum } from "../zeit.ts";
import { abfahrtenPlatzhalter, abfahrtsbereich } from "./abfahrten.ts";
import { baustellenbereich } from "./baustellen.ts";
import { BILDGROESSEN, held } from "./held.ts";
import { muellbereich } from "./muell.ts";
import { offenbereich } from "./offen.ts";
import { html } from "./text.ts";
import { ueberblick } from "./ueberblick.ts";
import { veranstaltungsbereich } from "./veranstaltungen.ts";
import { wetterbereich } from "./wetter.ts";

export interface Rahmen {
  fassung: string;
  mitAbfahrten: boolean;
}

const BAUPLAN = {
  heute: { felder: ["wetter", "warnungen", "notfall", "baustellen", "veranstaltungen", "kalender"] },
  muell: { felder: ["kalender"] },
  wetter: { felder: ["wetter", "warnungen", "notfall"] },
  offen: { felder: ["kalender"] },
  abfahrten: { felder: [] },
  baustellen: { felder: ["baustellen"] },
  veranstaltungen: { felder: ["veranstaltungen"] },
} satisfies Record<string, { felder: (keyof Lage)[] }>;

export type Teilname = keyof typeof BAUPLAN;
export const istTeil = (name: string): name is Teilname => name in BAUPLAN;
export const felderVon = (name: Teilname): (keyof Lage)[] => BAUPLAN[name].felder;
const teilnamen = (r: Rahmen) => (Object.keys(BAUPLAN) as Teilname[]).filter((name) => name !== "abfahrten" || r.mitAbfahrten);

const stadtsuche = `<dialog id="stadtsuche" aria-labelledby="suchtitel"><form method="dialog"><h2 id="suchtitel">Welcher Ort?</h2><button class="zu" aria-label="Schließen"></button></form>
<input id="suchfeld" type="search" placeholder="Name oder Postleitzahl" autocomplete="off" autocapitalize="words" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="treffer" aria-label="Ort, Ortsteil oder Postleitzahl"><button type="button" id="naehe">Orte in meiner Nähe finden</button><p id="suchmeldung" role="status"></p><ul id="treffer" role="listbox" aria-label="Orte"></ul><p class="klein">Dein Standort bleibt in diesem Browser. <a href="/staedte">Alle Orte als Liste</a></p></dialog>`;

export function rahmen(titel: string, beschreibung: string, inhalt: string, { fassung }: Rahmen, extra = ""): string {
  const web = `/web/${fassung}/`;
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${html(titel)}</title><meta name="description" content="${html(beschreibung)}"><meta property="og:title" content="${html(titel)}"><meta property="og:description" content="${html(beschreibung)}"><meta property="og:type" content="website"><meta property="og:locale" content="de_DE"><meta name="color-scheme" content="light dark"><meta name="theme-color" content="#f8b80c"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="${web}zeichen.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="${web}zeichen-192.png">
<link rel="preload" href="${web}sofia.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="${web}schmal.woff2" as="font" type="font/woff2" crossorigin>${extra}<link rel="stylesheet" href="${web}seite.css"><script type="module" src="${web}app.js"></script></head><body>${inhalt}${stadtsuche}</body></html>`;
}

export function teil(name: Teilname, stadt: Stadt, lage: Lage, r: Rahmen, jetzt: Date, himmelszeit = jetzt): string {
  const heute = berlinDatum(jetzt);
  switch (name) {
    case "heute":
      return held(stadt, lage, ueberblick(stadt, lage, heute, jetzt, r.mitAbfahrten), heute, himmelszeit);
    case "muell":
      return muellbereich(stadt, lage, heute, `/web/${r.fassung}/`);
    case "wetter":
      return wetterbereich(stadt, lage, heute);
    case "offen":
      return offenbereich(stadt, lage, heute, jetzt);
    case "abfahrten":
      return abfahrtsbereich(stadt, null);
    case "baustellen":
      return baustellenbereich(stadt, lage, heute);
    case "veranstaltungen":
      return veranstaltungsbereich(stadt, lage, heute, jetzt);
  }
}

function offeneTeile(stadt: Stadt, lage: Lage, r: Rahmen): Teilname[] {
  const hatTermine = stadt.bereiche.veranstaltungen.daten.some((d) => STADTVERANSTALTUNGEN[d]);
  const wartet = (feld: keyof Lage) => !lage[feld].wert && !lage[feld].stoerung && (feld !== "veranstaltungen" || hatTermine);
  return teilnamen(r).filter((name) => name === "abfahrten" || felderVon(name).some(wartet));
}

export function stadtseite(stadt: Stadt, lage: Lage, r: Rahmen, jetzt: Date, himmelszeit = jetzt): string {
  const klein = stadt.bild?.datei.replace(".avif", "-klein.avif");
  const vorab = stadt.bild
    ? `<link rel="preload" as="image" type="image/avif" href="/bilder/${klein}" imagesrcset="/bilder/${klein} 960w, /bilder/${stadt.bild.datei} ${stadt.bild.breite}w" imagesizes="${BILDGROESSEN}" fetchpriority="high">`
    : "";
  const bereiche = teilnamen(r).flatMap((name) => [teil(name, stadt, lage, r, jetzt, himmelszeit), ...(name === "offen" && !r.mitAbfahrten ? [abfahrtenPlatzhalter(stadt)] : [])]);
  const plan = stadt.bereiche.muell.daten.some((d) => STADTMUELL[d]) ? " data-abfuhrplan" : "";
  const inhalt = `<a class="sprung" href="#muell">Zum Inhalt springen</a><main data-stadt="${stadt.id}" data-offen="${offeneTeile(stadt, lage, r).join(" ")}"${plan}>${bereiche.join("\n")}</main>
<footer><div class="inhalt"><p>Dein Ort und deine Tonnen bleiben in diesem Browser gespeichert. Keine Werbung, keine Auswertung.</p><p class="wege"><a href="/staedte">Alle Orte</a><a href="/quellen">Quellen und Bilder</a><a href="https://github.com/Samoboz/heute-im-ort" rel="noopener">Quellcode</a><a href="/quellen#nur-verlinkt">Warum manches nur verlinkt ist</a></p></div></footer>`;
  return rahmen(`${stadt.name} heute`, `Müllabfuhr, Wetter, Öffnungszeiten, Baustellen und Veranstaltungen in ${stadt.name}, auf einen Blick.`, inhalt, r, vorab);
}
