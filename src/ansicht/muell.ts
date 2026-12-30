import { STADTMUELL } from "../quellen/verzeichnis.ts";
import type { Lage, Stadt } from "../modell.ts";
import { tagePlus } from "../zeit.ts";
import { verweisteile } from "./bausteine.ts";
import { abfuhrHinweis } from "./heute.ts";
import { html } from "./text.ts";

export const TONNE = `<svg class="tonne" viewBox="0 0 100 150" aria-hidden="true"><defs><linearGradient id="tonnenlicht" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".42"/><stop offset=".16" stop-color="#fff" stop-opacity=".16"/><stop offset=".42" stop-color="#fff" stop-opacity=".05"/><stop offset=".8" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient><linearGradient id="deckellicht" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs><ellipse cx="50" cy="146" rx="44" ry="4" fill="#000" opacity=".35"/><circle cx="23" cy="134" r="12" fill="#17191a"/><circle cx="23" cy="134" r="5" fill="#4a4e50"/><circle cx="77" cy="134" r="12" fill="#17191a"/><circle cx="77" cy="134" r="5" fill="#4a4e50"/><path class="farbe" d="M12 30h76l-8 106q-.4 5-5 5H25q-4.600 0-5-5z"/><path fill="url(#tonnenlicht)" d="M12 30h76l-8 106q-.4 5-5 5H25q-4.600 0-5-5z"/><path d="M30 46l3 82M50 46v82M70 46l-3 82" stroke="#000" stroke-opacity=".16" stroke-width="2.500" fill="none"/><path d="M31.500 46l3 82M51.500 46v82M71.500 46l-3 82" stroke="#fff" stroke-opacity=".1" stroke-width="1.200" fill="none"/><path class="farbe" d="M7 30q0-3 2-5L17 12q2-4 7-4h52q5 0 7 4l8 13q2 2 2 5v3q0 2-2 2H9q-2 0-2-2z"/><path fill="url(#deckellicht)" d="M7 30q0-3 2-5L17 12q2-4 7-4h52q5 0 7 4l8 13q2 2 2 5v3q0 2-2 2H9q-2 0-2-2z"/><path d="M36 27h28v5H36z" fill="#000" opacity=".28"/></svg>`;

const TONNEN = ["Restmüll", "Biotonne", "Papiertonne", "Gelbe Tonne", "Gelber Sack", "Altglas", "Grünschnitt"];
const RHYTHMEN: [wochen: number, text: string][] = [[1, "jede Woche"], [2, "alle 2 Wochen"], [3, "alle 3 Wochen"], [4, "alle 4 Wochen"], [8, "alle 8 Wochen"]];

const formular = `<form id="tonne-neu"><label>Tonne<select name="titel">${TONNEN.map((n) => `<option>${n}</option>`).join("")}</select></label><label>Nächste Abholung<input type="date" name="start" required></label><label>Rhythmus<select name="wochen">${RHYTHMEN.map(([w, text]) => `<option value="${w}"${w === 2 ? " selected" : ""}>${text}</option>`).join("")}</select></label><button type="submit">Eintragen</button></form>`;

function feiertage(lage: Lage, heute: string): string[] {
  return (lage.kalender.wert ?? [])
    .filter((k) => k.art === "feiertag" && k.ende >= tagePlus(heute, -7))
    .map((k) => k.beginn);
}

export function muellbereich(stadt: Stadt, lage: Lage, heute: string, ansicht: string): string {
  const hinweis = abfuhrHinweis(lage.kalender.wert ?? [], heute);
  const quelle = stadt.bereiche.muell.daten.flatMap((d) => STADTMUELL[d] ?? [])[0];
  const gebiet = quelle ? `<label class="gebiet">${quelle.frage}<select id="gebiet"><option value="">bitte auswählen</option></select></label><p class="lizenz">Quelle: ${html(quelle.anbieter)}, <a href="${quelle.lizenzUrl}" rel="license noopener">${quelle.lizenz}</a>.</p>` : "";
  const { links, hinweis: lizenz } = verweisteile(stadt, "muell", [], Boolean(quelle));
  return `<section id="muell" class="wand-${stadt.wand}" data-feiertage="${html(feiertage(lage, heute).join(" "))}"><div class="inhalt"><div class="emaille"><h2>Müllabfuhr</h2>${hinweis ? `<p class="feiertag">${html(hinweis)}</p>` : ""}
<div id="abholung" aria-live="polite" hidden></div>${gebiet}
<button type="button" id="kalender-export" hidden>In meinen Kalender, mit Erinnerung am Vorabend</button>${links}
<details class="eintragen" id="tonnen-eintragen"><summary>Meine Tonnen eintragen</summary><p>Einmal eintragen, dann steht ganz oben immer, welche Tonne als Nächstes raus muss.</p>${formular}<ul id="tonnenliste"></ul></details>
<details class="eintragen"><summary>Kalenderdatei vom Entsorger öffnen</summary><p>Viele Entsorger bieten deine Termine als Datei an, sie endet auf .ics.</p><label class="dateiknopf">Datei auswählen<input id="kalenderdatei" type="file" accept=".ics,text/calendar"></label><button type="button" id="kalender-weg" hidden>Termine aus der Datei entfernen</button></details>
<p class="klein" id="kalendermeldung" role="status">Deine Termine bleiben auf diesem Gerät.</p>${lizenz}</div></div>
<div class="gehweg" aria-hidden="true"><div id="tonnen"></div></div><div class="fahrbahn" aria-hidden="true"><div class="lkw"><img data-src="${ansicht}lkw.webp" width="1600" height="610" alt="" decoding="async"><i class="rad vorn"></i><i class="rad mitte"></i><i class="rad hinten"></i></div></div>
<template id="tonnenvorlage">${TONNE}</template></section>`;
}
