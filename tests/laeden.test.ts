import assert from "node:assert/strict";
import { test } from "node:test";
import { geradeOffen, oeffnungText, offenbereich } from "../src/ansicht/offen.ts";
import type { Lage } from "../src/modell.ts";
import { type Zeile, bestandSetzen, oeffnung } from "../src/oeffnungszeiten.ts";
import { staedteLesen } from "../src/staedte.ts";
import { berlinDatum } from "../src/zeit.ts";

const moers = staedteLesen().nachId.get("moers")!;
const um = (zeit: string) => new Date(`${zeit}:00+01:00`);
const ort = (art: Zeile[0], name: string, zeiten: string, strasse = "", weiter = 0, stadt = "moers"): Zeile => [art, name, moers.lat + weiter, moers.lon, zeiten, strasse, "", stadt];
const WERKTAGS = "Mo-Sa 07:00-20:00; Su,PH off";
bestandSetzen("2026-12-24T12:00:00Z", [
  ort("supermarkt", "Frühzu", WERKTAGS, "Kurze Straße 1"),
  ort("supermarkt", "Spätauf Müller und Söhne oHG", "Mo-Sa 07:00-22:00; Su,PH off", "Lange Straße 12 a", 0.01),
  ort("supermarkt", "Nachbarmarkt", "Mo-Sa 07:00-24:00; Su,PH off", "", 0.05, "neukirchen-vluyn"),
  ort("supermarkt", "Kette", "Mo-Sa 07:00-23:00; PH,Su off"),
  ort("supermarkt", "Kette", "Mo-Sa 07:00-20:00; PH,Su off", "Kettenweg 1"),
  ort("supermarkt", "Pauschal", "Mo-Su 07:00-21:30", "Pauschalweg 2"),
  ort("markt", "Parkplatz am Markt", "Mo-Tu 00:00-24:00, We 00:00-06:00, We 15:00-24:00"),
  ort("markt", "Markt ohne Uhrzeit", "Mo-Su"),
  ort("baeckerei", "Werktagsbäcker", WERKTAGS),
  ort("baeckerei", "Sonntagsbäcker", "Mo-Sa 06:00-18:00; Su 08:00-11:00", "Backweg 3", 0.01),
  ort("baeckerei", "Festbäcker", "Mo-Sa 06:00-18:00; Su,PH 08:00-12:00", "Festweg 4", 0.02),
  ort("apotheke", "Stadtapotheke", "Mo-Fr 08:00-18:30; Sa 09:00-13:00"),
]);
const lage = { kalender: { wert: [], stoerung: false } } as unknown as Lage;
const bereich = (zeit: string) => offenbereich(moers, lage, berlinDatum(um(zeit)), um(zeit)).replace(/\u00a0/g, " ");
const kurz = (zeit: string) => geradeOffen(moers, um(zeit)).text.replace(/\u00a0/g, " ");

test("Werktags nennt die Übersicht den Supermarkt, der im Ort am längsten offen hat", () => {
  assert.equal(kurz("2027-01-12T17:00"), "Spätauf Müller und Söhne (Lange Straße) bis 22 Uhr, Stadtapotheke bis 18:30 Uhr.");
  assert.equal(kurz("2027-01-12T21:00"), "Spätauf Müller und Söhne (Lange Straße) bis 22 Uhr.");
  assert.match(kurz("2027-01-12T23:00"), /^Nachbarmarkt in Neukirchen-Vluyn bis Mitternacht/);
});

test("Sonntags nennt sie zuerst einen offenen Bäcker", () => {
  assert.match(kurz("2027-01-10T09:00"), /^Sonntagsbäcker \(Backweg\) bis 11 Uhr/);
  assert.match(kurz("2027-01-10T11:30"), /^Festbäcker \(Festweg\) bis 12 Uhr/);
  assert.equal(kurz("2027-01-10T15:00"), "Keine Apotheke regulär offen, zum Notdienst");
});

test("Feiertags verspricht sie nur, was für Feiertage eingetragen ist", () => {
  assert.match(kurz("2026-12-25T09:00"), /^Festbäcker/);
  const seite = bereich("2026-12-25T09:00");
  assert.match(seite, /Sonntagsbäcker<\/strong><span class="bis">heute unklar/);
  assert.match(seite, /<li class="auf"><strong>Festbäcker/);
});

test("Heiligabend: kein Laden gilt als sicher offen", () => {
  const seite = bereich("2026-12-24T12:00");
  assert.doesNotMatch(seite, /class="auf"/);
  assert.match(seite, /<h3>Supermärkte<\/h3>/);
  assert.match(seite, /sonst bis 22 Uhr/);
});

test("Heiligabend nach Ladenschluss steht dort, wann die Läden wieder öffnen", () => {
  const seite = bereich("2026-12-24T18:00");
  assert.match(seite, /Frühzu<\/strong><span class="bis">zu bis Mo, 7 Uhr/);
  assert.match(seite, /Festbäcker<\/strong><span class="bis">zu bis morgen, 8 Uhr/);
  assert.doesNotMatch(seite, /Sonntagsbäcker|sonst bis (20|22)/);
});

test("Der Bereich sagt dazu, wenn er nach Schlusszeit sortiert", () => {
  assert.match(bereich("2027-01-12T17:00"), /Supermärkte, lange offen/);
  assert.match(bereich("2027-01-10T15:00"), /<h3>Supermärkte<\/h3>/);
});

test("Filialen ohne Straße erscheinen nicht, wenn man sie verwechseln kann", () => {
  assert.doesNotMatch(bereich("2027-01-12T22:30"), /Kette<\/strong><span class="bis">offen/);
});

test("Pauschal „täglich“ eingetragene Supermärkte gelten sonntags nicht als offen", () => {
  assert.doesNotMatch(bereich("2027-01-10T15:00"), /Pauschal/);
  assert.equal(oeffnungText(oeffnung("Mo-Su 07:00-21:30", "NW", um("2027-01-09T22:00"), true)!, um("2027-01-09T22:00")), "zu bis Mo, 7\u00a0Uhr");
  assert.equal(oeffnung("Mo-Sa 07:00-22:00; Su 08:00-11:00", "NW", um("2027-01-10T09:00"), true)!.unklar, false);
  assert.equal(oeffnung("Mo-Su,PH 09:00-21:00", "NW", um("2027-01-10T10:00"), true)!.unklar, false);
});

test("Zeiten rund um die Uhr sind keine Marktzeiten", () => {
  assert.doesNotMatch(bereich("2027-01-12T17:00"), /Parkplatz am Markt/);
});

test("„Feiertags zu“ gilt auch in ungewöhnlicher Schreibweise", () => {
  for (const zeiten of ["Su, PH off; Mo-Sa 08:00-21:00", "Mo-Sa 07:00-22:00; PH Su off", "PH off; Mo-Su 07:00-22:00"]) assert.equal(oeffnung(zeiten, "NW", um("2026-12-25T10:00"), true)!.offen, false, zeiten);
  assert.equal(oeffnung("Mo-Sa 06:00-22:00; Su,PH 09:00-20:00", "NW", um("2026-12-25T10:00"), true)!.offen, true);
});

test("Weihnachten und Neujahr: Supermärkte brauchen eine Angabe genau für diesen Tag", () => {
  const allgemein = "Mo-Sa 07:00-22:00; Su,PH 08:00-12:00";
  assert.equal(oeffnung(allgemein, "NW", um("2026-12-25T09:00"), true)!.unklar, true);
  assert.equal(oeffnungText(oeffnung("Mo-Sa 07:00-22:00; PH 08:00-12:00", "NW", um("2026-12-23T23:00"), true)!, um("2026-12-23T23:00")), "zu bis morgen, 7\u00a0Uhr");
  assert.equal(oeffnung(allgemein, "NW", um("2026-12-24T23:00"), true)!.ab!.getDate(), 27);
  assert.equal(oeffnung(`${allgemein}; Dec 25-26 09:00-20:00`, "NW", um("2026-12-25T10:00"), true)!.unklar, false);
  assert.equal(oeffnung(allgemein, "NW", um("2026-12-25T09:00"))!.unklar, false);
  assert.equal(oeffnung("Mo-Sa 07:00-22:00", "NW", um("2026-12-25T09:00"), true)!.unklar, false);
});

test("Ein Markt ohne eingetragene Uhrzeit gilt nicht als den ganzen Tag offen", () => {
  assert.doesNotMatch(bereich("2027-01-12T10:00"), /Markt ohne Uhrzeit/);
});
