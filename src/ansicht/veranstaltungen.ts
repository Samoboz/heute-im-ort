import type { Lage, Stadt, Veranstaltung } from "../modell.ts";
import { STADTVERANSTALTUNGEN } from "../quellen/verzeichnis.ts";
import { berlinDatum, datumText, uhrzeitText } from "../zeit.ts";
import { fehlt, quellenzeile, verweise } from "./bausteine.ts";
import { gruppieren, laeuftBis, laeuftNoch } from "./heute.ts";
import { gekuerzt, html, wannText } from "./text.ts";

const KURZ = 3;
const MIT_FILTER_AB = 8;
const FILTER_LAENGE = 36;
const OHNE_ORT = /^(siehe |verschiedene)/i;
const wo = (v: Veranstaltung) => (OHNE_ORT.test(v.ort ?? "") ? "" : (v.ort ?? "").replace(/,? ?\d{5} [\p{L}-]+$/u, ""));

const plakat = (inhalt: string) => `<section id="veranstaltungen"><div class="inhalt"><div class="plakat plakat-gross"><h2>Veranstaltungen</h2>${inhalt}</div></div></section>`;

export function veranstaltungsbereich(stadt: Stadt, lage: Lage, heute: string, jetzt = new Date()): string {
  const quelle = stadt.bereiche.veranstaltungen.daten.flatMap((d) => STADTVERANSTALTUNGEN[d] ?? [])[0];
  const alle = lage.veranstaltungen.wert?.filter((v) => laeuftNoch(v, jetzt));
  if (!quelle || alle?.length === 0) return plakat(verweise(stadt, "veranstaltungen"));
  if (!alle) return plakat(`${fehlt("Die Veranstaltungen", lage.veranstaltungen)}${verweise(stadt, "veranstaltungen", [], true)}`);
  const arten = [...new Set(alle.map((v) => v.art).filter((a): a is string => a !== null))].sort((a, b) => a.localeCompare(b, "de"));
  const orte = [...new Set(alle.map(wo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));
  const wahl = (id: string, name: string, werte: string[]) => `<label${werte.length < 2 ? " hidden" : ""}>${name} <select id="${id}"><option value="">alle</option>${werte.map((w) => `<option value="${html(w)}">${html(gekuerzt(w, FILTER_LAENGE))}</option>`).join("")}</select></label>`;
  const gruppen = gruppieren(alle, heute)
    .filter((g) => g.eintraege.length)
    .map((g) => {
      const viele = g.eintraege.length > KURZ + 2;
      const zeilen = g.eintraege.map((v) => {
        const bis = laeuftBis(v, jetzt);
        const laufend = bis && berlinDatum(bis) === heute ? `Heute, bis ${uhrzeitText(bis)}` : null;
        const zeit = v.dauerhaft ? (v.ende ? `bis ${datumText(v.ende.slice(0, 10), { day: "numeric", month: "long", year: "numeric" })}` : "dauerhaft") : (laufend ?? wannText(v, heute));
        const titel = v.originallink ? `<a href="${html(v.originallink)}" rel="noopener">${html(v.titel)}</a>` : `<strong>${html(v.titel)}</strong>`;
        const mehr = v.weitere ? `, noch ${v.weitere === 1 ? "ein Termin" : `${v.weitere} Termine`}` : "";
        return `<li data-art="${html(v.art ?? "")}" data-wo="${html(wo(v))}"><span class="wann">${zeit}${mehr}</span>${titel}<span class="wo">${html(wo(v))}</span></li>`;
      });
      return `<section class="plakat gruppe${g.titel === "Später" ? " spaeter" : ""}"><h3>${g.titel}</h3><ul class="termine${viele ? " gekuerzt" : ""}">${zeilen.join("")}</ul>${viele ? `<button type="button" class="mehr">Alle ${zeilen.length} Termine zeigen</button>` : ""}</section>`;
    });
  const herkunft = `Quelle: ${html(quelle.anbieter)}, <a href="${quelle.lizenzUrl}" rel="license noopener">${quelle.lizenz}</a>.`;
  return `<section id="veranstaltungen"><div class="inhalt"><h2>Veranstaltungen</h2>${alle.length > MIT_FILTER_AB ? `<div class="filter">${wahl("f-art", "Art", arten)}${wahl("f-wo", "Ort", orte)}</div>` : ""}<div class="plakatwand">${gruppen.join("")}</div>${verweise(stadt, "veranstaltungen", [], true)}${quellenzeile(herkunft, lage.veranstaltungen)}</div></section>`;
}
