import type { Lieferung, Stadt } from "../modell.ts";
import type { Abfahrt, Haltestelle } from "../quellen/abfahrten.ts";
import { berlinDatum, datumText, tagePlus, uhrzeitText } from "../zeit.ts";
import { fehlt } from "./bausteine.ts";
import { html } from "./text.ts";

export interface Abfahrtstafel {
  halte: Lieferung<Haltestelle[]>;
  gewaehlt: string;
  abfahrten: Lieferung<Abfahrt[]>;
}

const HOECHSTENS_ZUEGE = 5;
const HOECHSTENS_ANDERE = 8;

const faehrtUm = (a: Abfahrt) => Date.parse(a.ist ?? a.soll);

function wann(zeitpunkt: Date, jetzt: Date): string {
  const heute = berlinDatum(jetzt);
  const tag = berlinDatum(zeitpunkt);
  const uhr = uhrzeitText(zeitpunkt);
  if (tag <= heute) return uhr;
  return `${tag === tagePlus(heute, 1) ? "morgen" : datumText(tag, { weekday: "short", day: "numeric", month: "numeric" })} ${uhr}`;
}

function zeile(a: Abfahrt, jetzt: Date): string {
  const minuten = a.ist ? Math.round((Date.parse(a.ist) - Date.parse(a.soll)) / 60000) : 0;
  const lage = a.ausfall ? "fällt aus" : a.bestellung ? "fährt nur, wenn du vorher bestellst" : minuten > 1 ? `${minuten} Minuten später` : a.ist ? "pünktlich" : "";
  const neben = [a.zug && a.gleis ? `Gleis ${a.gleis}` : "", lage].filter(Boolean).join(", ");
  return `<li${a.ausfall ? ` class="ausfall"` : ""}><span class="linie">${html(a.linie)}</span><span class="fahrtziel">${html(a.ziel)}</span><span class="abfahrt">${wann(new Date(a.soll), jetzt)}</span>${neben ? `<span class="neben">${html(neben)}</span>` : ""}</li>`;
}

export function kurzfassung(stadt: Stadt, halt: string, kommende: Abfahrt[], jetzt: Date): string[] {
  const sicher = kommende.filter((a) => !a.ausfall && !a.bestellung);
  const zug = sicher.find((a) => a.zug);
  const anderer = sicher.find((a) => !a.zug);
  const naechste = zug && anderer ? [zug, anderer].sort((a, b) => faehrtUm(a) - faehrtUm(b)) : sicher.slice(0, 2);
  const ort = halt.startsWith(`${stadt.name} `) ? halt.slice(stadt.name.length + 1) : halt;
  if (!naechste.length) return [`${ort}: Gerade ist keine feste Abfahrt eingetragen.`];
  return naechste.map((a, i) => `${i ? "" : `${ort}: `}${wann(new Date(faehrtUm(a)), jetzt)} ${/^\d+$/.test(a.linie) ? "Linie " : ""}${a.linie} nach ${a.ziel}`);
}

const kurz = (saetze: string[]) => `<div id="abfahrtkurz" hidden>${saetze.map((s) => `<span>${html(s)}</span>`).join("")}</div>`;

export function abfahrtsbereich(stadt: Stadt, tafel: Abfahrtstafel | null, jetzt = new Date()): string {
  const rahmen = (inhalt: string) => `<section id="abfahrten"><div class="inhalt"><h2>Bus und Bahn</h2>${inhalt}<p class="stand">Fahrpläne: <a href="https://transitous.org/sources/" rel="noopener">Transitous und die dort genannten Verkehrsbetriebe</a>, Haltestellen © OpenStreetMap-Mitwirkende. Ohne Gewähr.</p></div></section>`;
  if (!tafel) return rahmen(`<p class="laedt" role="status">Die Abfahrten werden geladen.</p>`);
  const { halte, gewaehlt, abfahrten } = tafel;
  const gestoert = kurz(["Abfahrten sind gerade nicht abrufbar."]);
  if (!halte.wert) return rahmen(fehlt("Die Haltestellen", halte) + gestoert);
  if (!halte.wert.length) return rahmen(`<p class="ruhig">In der Nähe von ${html(stadt.name)} ist keine Haltestelle eingetragen.</p>${kurz(["Keine Haltestelle eingetragen."])}`);
  const wahl = `<label class="halt">Haltestelle <select id="halt">${halte.wert.map((h) => `<option value="${html(h.id)}"${h.id === gewaehlt ? " selected" : ""}>${html(h.name)}</option>`).join("")}</select></label>`;
  if (!abfahrten.wert) return rahmen(wahl + fehlt("Die Abfahrten", abfahrten) + gestoert);
  const kommende = abfahrten.wert.filter((a) => faehrtUm(a) >= jetzt.getTime() - 60000);
  const zuege = kommende.filter((a) => a.zug).slice(0, HOECHSTENS_ZUEGE);
  const andere = kommende.filter((a) => !a.zug).slice(0, HOECHSTENS_ANDERE);
  const liste = (titel: string, fahrten: Abfahrt[]) => (fahrten.length ? `<div>${zuege.length && andere.length ? `<h3>${titel}</h3>` : ""}<ol class="fahrten">${fahrten.map((a) => zeile(a, jetzt)).join("")}</ol></div>` : "");
  const tafeln = kommende.length ? `<div class="tafeln">${liste("Züge", zuege)}${liste("Bus und mehr", andere)}</div>` : `<p class="ruhig">In den nächsten Stunden fährt hier nichts.</p>`;
  return rahmen(wahl + tafeln + kurz(kurzfassung(stadt, halte.wert.find((h) => h.id === gewaehlt)?.name ?? "", kommende, jetzt)));
}

export const abfahrtenPlatzhalter = (stadt: Stadt) =>
  `<section id="bus-spaeter"><div class="inhalt"><h2>Bus und Bahn</h2><p>Die nächsten Abfahrten in ${html(stadt.name)} kommen hier später dazu.</p></div></section>`;
