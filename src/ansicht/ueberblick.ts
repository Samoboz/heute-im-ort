import type { Lage, Stadt, Veranstaltung, Warnung } from "../modell.ts";
import { STADTMUELL, STADTVERANSTALTUNGEN } from "../quellen/verzeichnis.ts";
import { berlinDatum, datumText, tagePlus, uhrzeitText } from "../zeit.ts";
import { abfuhrHinweis, feiertagSatz, gruppieren, laeuftBis, laeuftNoch, sperrSatz, wetterKurz } from "./heute.ts";
import { schliessenFrueher } from "../oeffnungszeiten.ts";
import { frueherSatz, geradeOffen, morgenFrueherSatz } from "./offen.ts";
import { aufzaehlen, gekuerzt, html } from "./text.ts";
import { istLeicht } from "./wetter.ts";

export interface Aussage {
  text: string;
  dringend?: boolean;
  aufruf?: boolean;
}

export interface Zeile {
  name: string;
  ziel: string;
  aussagen: Aussage[];
}

const LAEDT: Aussage = { text: "wird geladen" };

function buendeln(titel: string[]): string {
  const verschieden = [...new Set(titel)];
  return verschieden.length > 2 ? `${verschieden[0]} und ${verschieden.length - 1} weitere` : aufzaehlen(verschieden);
}

const mitPunkt = (satz: string) => satz.replace(/([^.!?…])$/, "$1.");

function notfall(lage: Lage): Zeile {
  const ernste = (lage.notfall.wert ?? []).filter((n) => n.ernst);
  return { name: "Achtung", ziel: "#wetter", aussagen: ernste.length ? [{ text: mitPunkt(`${ernste[0]!.absender}: ${buendeln(ernste.map((n) => n.titel))}`), dringend: true }] : [] };
}

function muell(stadt: Stadt, lage: Lage, heute: string): Zeile {
  const hatPlan = stadt.bereiche.muell.daten.some((d) => STADTMUELL[d]);
  const verschoben = abfuhrHinweis(lage.kalender.wert ?? [], heute) ? [{ text: "Wegen Feiertag evtl. verschoben" }] : [];
  const aufruf = hatPlan ? "Deinen Stadtteil wählen" : "Deine Tonnen eintragen";
  return { name: "Müll", ziel: hatPlan ? "#muell" : "#tonnen-eintragen", aussagen: [{ text: aufruf, aufruf: true }, ...verschoben] };
}

function wetter(lage: Lage, heute: string, jetzt: Date): Zeile {
  const { warnungen, wetter: vorhersage } = lage;
  const gueltig = (warnungen.wert ?? []).filter((w) => !w.ende || new Date(w.ende) > jetzt);
  const aussagen: Aussage[] = [];
  const ernste = gueltig.filter((w) => !istLeicht(w));
  const satz = (liste: Warnung[]) => `Warnung: ${buendeln(liste.map((w) => w.titel))}.`;
  if (gueltig.length) aussagen.push(ernste.length ? { text: satz([...ernste, ...gueltig.filter(istLeicht)]), dringend: true } : { text: satz(gueltig) });
  if (vorhersage.wert) aussagen.push({ text: wetterKurz(vorhersage.wert.stunden, heute) });
  else aussagen.push(vorhersage.stoerung ? { text: "Die Vorhersage ist gerade nicht erreichbar." } : LAEDT);
  if (!warnungen.wert && warnungen.stoerung) aussagen.push({ text: "Wetterwarnungen können wir gerade nicht abrufen." });
  return { name: "Wetter", ziel: "#wetter", aussagen };
}

function offen(stadt: Stadt, lage: Lage, heute: string, jetzt: Date): Zeile {
  const kalender = lage.kalender.wert ?? [];
  const feiertag = feiertagSatz(kalender, heute);
  const morgen = morgenFrueherSatz(kalender, heute);
  const frueher = schliessenFrueher(heute);
  const aussagen: Aussage[] = [];
  if (frueher) aussagen.push({ text: frueherSatz(jetzt) });
  if (feiertag) aussagen.push({ text: feiertag });
  if (!frueher) aussagen.push(geradeOffen(stadt, jetzt));
  if (morgen) aussagen.push({ text: morgen });
  return { name: "Offen", ziel: "#offen", aussagen };
}

function strassen(stadt: Stadt, lage: Lage, heute: string): Zeile {
  const { wert, fehlend, stoerung } = lage.baustellen;
  const nurAutobahn = stadt.bereiche.baustellen.daten.every((d) => d === "autobahn");
  const satz = wert && (stadt.autobahnen.length || wert.length || fehlend.length) ? sperrSatz(wert, fehlend, nurAutobahn, heute) : null;
  if (satz) return { name: "Straßen", ziel: "#baustellen", aussagen: [satz] };
  if (!wert && (stadt.autobahnen.length || !nurAutobahn)) return { name: "Straßen", ziel: "#baustellen", aussagen: [stoerung ? { text: "Baustellen sind gerade nicht abrufbar." } : LAEDT] };
  const seite = stadt.bereiche.baustellen.links[0];
  return { name: "Straßen", ziel: seite?.url ?? "", aussagen: seite ? [{ text: `Baustellenseite für ${stadt.name} öffnen`, aufruf: true }] : [] };
}

function termin(eintraege: Veranstaltung[], heute: string, jetzt: Date): Aussage[] {
  const [erste] = eintraege;
  if (!erste) return [];
  const beginn = new Date(erste.beginn);
  const tag = berlinDatum(beginn);
  const wann = tag === heute ? "Heute" : tag === tagePlus(heute, 1) ? "Morgen" : datumText(tag, { weekday: "long" });
  const mehr = eintraege.length > 1 ? `, dazu ${eintraege.length - 1} weitere` : "";
  const bis = laeuftBis(erste, jetzt);
  const uhr = erste.ganztaegig ? "" : bis && berlinDatum(bis) === heute ? ` bis ${uhrzeitText(bis)}` : ` ${uhrzeitText(beginn)}`;
  return [{ text: mitPunkt(`${wann}${uhr}: ${gekuerzt(erste.titel)}${mehr}`) }];
}

function losIst(stadt: Stadt, lage: Lage, heute: string, jetzt: Date): Zeile {
  const { stoerung } = lage.veranstaltungen;
  const wert = lage.veranstaltungen.wert?.filter((v) => laeuftNoch(v, jetzt));
  const hatTermine = stadt.bereiche.veranstaltungen.daten.some((d) => STADTVERANSTALTUNGEN[d]);
  if (hatTermine && !wert) return { name: "Los ist", ziel: "#veranstaltungen", aussagen: [stoerung ? { text: "Veranstaltungen sind gerade nicht abrufbar." } : LAEDT] };
  if (hatTermine && wert?.length) {
    const [heutige, woche, wochenende, spaeter] = gruppieren(wert, heute).map((g) => g.eintraege) as [Veranstaltung[], Veranstaltung[], Veranstaltung[], Veranstaltung[]];
    const am = (v: Veranstaltung) => berlinDatum(new Date(v.beginn));
    const naechsterTag = woche.map(am).sort()[0];
    const aussagen = [heutige.filter((v) => am(v) === heute), woche.filter((v) => am(v) === naechsterTag), wochenende].flatMap((l) => termin(l, heute, jetzt)).slice(0, 2);
    if (aussagen.length) return { name: "Los ist", ziel: "#veranstaltungen", aussagen };
    const [naechste] = spaeter;
    if (naechste) return { name: "Los ist", ziel: "#veranstaltungen", aussagen: [{ text: mitPunkt(`Am ${datumText(berlinDatum(new Date(naechste.beginn)), { day: "numeric", month: "long" })}: ${gekuerzt(naechste.titel)}`) }] };
  }
  const seite = stadt.bereiche.veranstaltungen.links[0];
  return { name: "Los ist", ziel: seite?.url ?? "", aussagen: seite ? [{ text: `Veranstaltungskalender für ${stadt.name} öffnen`, aufruf: true }] : [] };
}

export function ueberblick(stadt: Stadt, lage: Lage, heute: string, jetzt = new Date(), mitAbfahrten = false): Zeile[] {
  return [notfall(lage), muell(stadt, lage, heute), wetter(lage, heute, jetzt), offen(stadt, lage, heute, jetzt), { name: "Abfahrt", ziel: "#abfahrten", aussagen: mitAbfahrten ? [LAEDT] : [] }, strassen(stadt, lage, heute), losIst(stadt, lage, heute, jetzt)].filter((z) => z.aussagen.length > 0);
}

const aussage = ({ text, dringend, aufruf }: Aussage) => `<span>${dringend ? `<mark>${html(text)}</mark>` : aufruf ? `<u>${html(text)}</u>` : html(text)}</span>`;

export function ueberblickListe(zeilen: Zeile[]): string {
  const zeile = (z: Zeile) => `<li><a href="${html(z.ziel)}"${z.ziel.startsWith("#") ? "" : ` rel="noopener"`}${z.name === "Müll" ? ` id="muellzeile"` : z.name === "Abfahrt" ? ` id="abfahrtzeile"` : ""}><span class="name">${z.name}</span><span class="antwort">${z.aussagen.map(aussage).join("")}</span></a></li>`;
  return `<ul class="blick" aria-label="Heute auf einen Blick">${zeilen.map(zeile).join("")}</ul>`;
}
