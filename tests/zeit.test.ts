import assert from "node:assert/strict";
import { test } from "node:test";
import { abfuhrHinweis, feiertagSatz, gruppieren, regenSatz, sperrSatz, wetterKurz } from "../src/ansicht/heute.ts";
import { wannText, zeitraumText } from "../src/ansicht/text.ts";
import { ueberblick, type Zeile } from "../src/ansicht/ueberblick.ts";
import type { Baustelle, Lage, OrtBaustelle, Veranstaltung, Wetterstunde } from "../src/modell.ts";
import { sonnenstand } from "../src/sonne.ts";
import { staedteLesen } from "../src/staedte.ts";
import { ausBerlin, berlinDatum, berlinStunde, tagePlus } from "../src/zeit.ts";

const termin = (titel: string, beginn: string, mehr: Partial<Veranstaltung> = {}): Veranstaltung => ({
  id: titel, bereich: "veranstaltungen", ort: null, titel, beginn, ende: null, ganztaegig: false, koordinaten: null, quelle: "test", originallink: "https://example.org/", abgerufenAm: beginn, art: null, dauerhaft: false, ...mehr,
});
const baustelle = (beginn: string, ende: string | null, geplant: boolean) => ({ beginn, ende, geplant }) as Baustelle;

test("Zeitumstellung: Mitternacht bleibt Mitternacht", () => {
  assert.equal(ausBerlin(2026, 10, 25).toISOString(), "2026-10-24T22:00:00.000Z");
  assert.equal(ausBerlin(2026, 10, 26).toISOString(), "2026-10-25T23:00:00.000Z");
  assert.equal(ausBerlin(2027, 3, 28).toISOString(), "2027-03-27T23:00:00.000Z");
  assert.equal(ausBerlin(2027, 3, 29).toISOString(), "2027-03-28T22:00:00.000Z");
  assert.equal(berlinStunde(new Date("2027-03-28T01:00:00Z")), 3);
  assert.equal(berlinDatum(new Date("2026-10-24T22:30:00Z")), "2026-10-25");
});

test("Tage zählen über Zeitumstellung, Schaltjahr und Jahreswechsel", () => {
  assert.equal(tagePlus("2026-10-24", 2), "2026-10-26");
  assert.equal(tagePlus("2027-03-27", 1), "2027-03-28");
  assert.equal(tagePlus("2028-02-28", 1), "2028-02-29");
  assert.equal(tagePlus("2026-12-31", 1), "2027-01-01");
});

test("Ganztägiger Termin verrutscht an der Zeitumstellung nicht", () => {
  const v = termin("Kirmes", ausBerlin(2026, 10, 25).toISOString(), { ganztaegig: true });
  assert.equal(wannText(v, "2026-10-25"), "Heute");
  assert.match(wannText(v, "2026-10-20"), /So\., 25\.\u00a0Okt\.$/);
});

test("Jahreswechsel: fremdes Jahr wird genannt, eigenes nicht", () => {
  const lang = baustelle("2026-05-01T00:00:00Z", ausBerlin(2027, 3, 1, 12).toISOString(), false);
  assert.match(zeitraumText(lang, "2026-12-31"), /^bis 1\.\u00a0März 2027$/);
  assert.match(zeitraumText(lang, "2027-01-01"), /^bis 1\.\u00a0März$/);
  assert.equal(zeitraumText(baustelle("2026-05-01T00:00:00Z", null, false), "2026-12-31"), "Ende offen");
});

test("Wochenende über den Jahreswechsel und Dauerausstellungen getrennt", () => {
  const alle = [
    termin("Donnerstag", ausBerlin(2026, 12, 31, 20).toISOString()),
    termin("Samstag", ausBerlin(2027, 1, 2, 15).toISOString()),
    termin("Montag", ausBerlin(2027, 1, 4, 15).toISOString()),
    termin("Museum", ausBerlin(2026, 1, 1).toISOString(), { dauerhaft: true }),
  ];
  const namen = gruppieren(alle, "2026-12-31").map((g) => g.eintraege.map((v) => v.titel));
  assert.deepEqual(namen, [["Donnerstag"], [], ["Samstag"], ["Montag"], ["Museum"]]);
});

test("Feiertag: oben die Geschäfte, auf dem Schild die Abfuhr der ganzen Woche", () => {
  const kalender = [
    { name: "1. Weihnachtstag", beginn: "2026-12-25", ende: "2026-12-25", art: "feiertag" as const },
    { name: "2. Weihnachtstag", beginn: "2026-12-26", ende: "2026-12-26", art: "feiertag" as const },
    { name: "Neujahr", beginn: "2027-01-01", ende: "2027-01-01", art: "feiertag" as const },
    { name: "Ostersonntag", beginn: "2027-03-28", ende: "2027-03-28", art: "feiertag" as const },
  ];
  assert.match(feiertagSatz(kalender, "2026-12-24")!, /^Morgen ist Feiertag: 1\.\u00a0Weihnachtstag\.$/);
  assert.match(feiertagSatz(kalender, "2027-01-01")!, /^Heute ist Feiertag, die meisten Geschäfte sind zu\.$/);
  assert.equal(feiertagSatz(kalender, "2027-03-27"), null);
  assert.match(abfuhrHinweis(kalender, "2026-12-21")!, /^Diese Woche: 1\.\u00a0Weihnachtstag \(Freitag\) und 2\.\u00a0Weihnachtstag \(Samstag\)\./);
  assert.match(abfuhrHinweis(kalender, "2026-12-27")!, /^Nächste Woche: Neujahr \(Freitag\)\./);
  assert.match(abfuhrHinweis(kalender, "2027-01-01")!, /^Diese Woche: Neujahr/);
  assert.equal(abfuhrHinweis(kalender, "2027-01-04"), null);
});

test("Veranstaltungsreihe steht einmal da und nennt die weiteren Termine", () => {
  const alle = [4, 11, 18].map((t) => termin("Yoga", ausBerlin(2027, 1, t, 18).toISOString(), { id: `y${t}`, ort: "Halle" }));
  const spaeter = gruppieren(alle, "2026-12-31")[3]!.eintraege;
  assert.equal(spaeter.length, 1);
  assert.equal(spaeter[0]!.weitere, 2);
});

test("Regensatz: trocken, Schauer und negative Grade", () => {
  const stunden = (regen: number[], temperatur: number): Wetterstunde[] =>
    regen.map((r, i) => ({ zeit: `2026-12-24T${String(i + 6).padStart(2, "0")}:00:00+01:00`, temperatur, regen: r, regenrisiko: null, bewoelkung: 50, wind: 5, zustand: "cloudy" }));
  assert.equal(regenSatz(stunden([0, 0, 0, 0, 0, 0, 0], -3), "2026-12-24"), "Heute bleibt es trocken, −3 Grad.");
  assert.match(regenSatz(stunden([0, 0, 0, 0, 0, 0, 0, 0, 2, 0], 5), "2026-12-24"), /Regen, vor allem am Nachmittag\. 5 Grad\.$/);
  assert.equal(wetterKurz(stunden([0, 0, 0, 0, 0, 0, 0], -3), "2026-12-24"), "−3 Grad, trocken");
  assert.equal(wetterKurz(stunden([0, 0, 0, 0, 0, 0, 0, 0, 2, 0], 5), "2026-12-24"), "5 Grad, Regen am Nachmittag");
  assert.equal(wetterKurz(stunden([1, 1, 1, 1, 1, 1, 1], 5), "2026-12-24"), "5 Grad, immer wieder Regen");
});

test("Sonnenstand: Mittag im Süden, Nacht unter dem Horizont", () => {
  const mittag = sonnenstand(new Date("2026-06-21T11:32:00Z"), 51.45, 6.63);
  assert.ok(Math.abs(mittag.hoehe - 62) < 0.5 && Math.abs(mittag.azimut - 180) < 4);
  assert.ok(sonnenstand(new Date("2026-12-24T00:00:00Z"), 51.45, 6.63).hoehe < -50);
});

const da = <T>(wert: T) => ({ wert, stand: "2026-12-24T08:00:00Z", stoerung: false });
const leer = { wetter: da(null), warnungen: da([]), notfall: da([]), baustellen: { ...da([]), fehlend: [] }, veranstaltungen: da([]), kalender: da([]) };
const ort = (id: string) => staedteLesen().nachId.get(id)!;
const zeilen = (id: string, lage: object, zeit: string) =>
  Object.fromEntries(ueberblick(ort(id), { ...leer, ...lage } as unknown as Lage, zeit.slice(0, 10), new Date(zeit)).map((z) => [z.name, z]));
const texte = (z: Zeile | undefined) => z?.aussagen.map((a) => a.text);

test("Überblick: feste Reihenfolge, jede Zeile hat eine Antwort", () => {
  const liste = ueberblick(ort("moers"), leer as unknown as Lage, "2026-12-22", new Date("2026-12-22T10:00:00Z"));
  assert.deepEqual(liste.map((z) => z.name), ["Müll", "Wetter", "Offen", "Straßen", "Los ist"]);
  assert.ok(liste.every((z) => z.ziel && z.aussagen.length && z.aussagen.every((a) => a.text)));
});

test("Überblick: viele Warnungen stehen in einem Satz, fehlende Autobahn wird genannt", () => {
  const warnung = (titel: string) => ({ titel, text: "", beginn: "2026-12-24T08:00:00Z", ende: null });
  const z = zeilen("moers", { warnungen: da(["Sturm", "Dauerregen", "Dauerregen", "Frost"].map(warnung)), baustellen: { ...da([]), fehlend: ["A42"] } }, "2026-12-24T10:00:00Z");
  assert.deepEqual(z.Wetter!.aussagen[0], { text: "Warnung: Sturm und 2 weitere.", dringend: true });
  assert.deepEqual(texte(z.Straßen), ["Für A42 fehlen gerade die Daten."]);
});

test("Überblick: Termine heute und am Wochenende, sonst der Kalender der Stadt", () => {
  const z = zeilen("moers", { veranstaltungen: da([termin("Konzert", "2026-12-24T21:00:00Z"), termin("Lesung", "2026-12-24T22:00:00Z"), termin("Trödelmarkt", "2026-12-27T10:00:00Z")]) }, "2026-12-24T10:00:00Z");
  assert.deepEqual(texte(z["Los ist"]), ["Heute 22\u00a0Uhr: Konzert, dazu 1 weitere.", "Sonntag 11\u00a0Uhr: Trödelmarkt."]);
  const krefeld = zeilen("krefeld", {}, "2026-12-24T10:00:00Z")["Los ist"]!;
  assert.equal(krefeld.ziel, "https://www.krefeld.de/events");
  assert.equal(krefeld.aussagen[0]!.aufruf, true);
});

test("Überblick: Heiligabend nennt keine festen Schlusszeiten, Störung keine Entwarnung", () => {
  const feiertag = { name: "1. Weihnachtsfeiertag", beginn: "2026-12-25", ende: "2026-12-25", art: "feiertag" };
  const weg = { wert: null, stand: null, stoerung: true };
  const z = zeilen("moers", { kalender: da([feiertag]), wetter: weg, warnungen: weg, baustellen: { ...weg, fehlend: [] }, veranstaltungen: weg }, "2026-12-24T10:00:00Z");
  assert.deepEqual(texte(z.Offen), ["Geschäfte heute meist nur bis 14\u00a0Uhr.", "Morgen ist Feiertag: 1.\u00a0Weihnachtsfeiertag."]);
  assert.deepEqual(texte(z.Wetter), ["Die Vorhersage ist gerade nicht erreichbar.", "Wetterwarnungen können wir gerade nicht abrufen."]);
  assert.deepEqual(texte(z.Straßen), ["Baustellen sind gerade nicht abrufbar."]);
  assert.match(texte(z.Müll)![1]!, /Feiertag/);
});

test("Sperrungen: einzelne neue sind dringend, viele in der Großstadt nicht", () => {
  const sperre = (strasse: string, beginn: string) => ({ strasse, beginn, ende: null, geplant: false, sperrung: "voll" }) as unknown as OrtBaustelle;
  const satz = (liste: OrtBaustelle[]) => sperrSatz(liste, [], true, "2026-12-24");
  assert.deepEqual(satz([sperre("A42", "2026-12-20T00:00:00Z")]), { text: "Voll gesperrt: A42.", dringend: true });
  assert.equal(satz([sperre("A42", "2026-06-20T00:00:00Z")]).dringend, false);
  assert.deepEqual(satz(["a", "b", "c"].map((s, i) => sperre(s, `2026-12-2${i}T00:00:00Z`))), { text: "3 Vollsperrungen, zuletzt dazugekommen: c.", dringend: false });
});

test("Überblick: Termine unter der Woche kommen vor dem Wochenende", () => {
  const liste = [termin("Theater", "2026-12-31T16:00:00Z"), termin("Neujahrskonzert", "2027-01-01T17:00:00Z"), termin("Empfang", "2027-01-02T09:00:00Z"), termin("Lesung", "2027-01-08T18:00:00Z")];
  assert.deepEqual(gruppieren(liste, "2026-12-30").map((g) => g.eintraege.map((v) => v.titel)), [[], ["Theater", "Neujahrskonzert"], ["Empfang"], ["Lesung"], []]);
  assert.deepEqual(texte(zeilen("moers", { veranstaltungen: da(liste) }, "2026-12-30T10:00:00Z")["Los ist"]), ["Morgen 17\u00a0Uhr: Theater.", "Samstag 10\u00a0Uhr: Empfang."]);
  assert.deepEqual(gruppieren(liste, "2026-12-27").map((g) => g.eintraege.length), [0, 0, 0, 4, 0]);
});

test("Überblick: am Tag vorher steht, dass Geschäfte früher schließen", () => {
  const feiertag = (beginn: string) => ({ name: "Feiertag", beginn, ende: beginn, art: "feiertag" });
  const kalender = da([feiertag("2026-12-25"), feiertag("2027-01-01")]);
  const letzte = (tag: string) => texte(zeilen("moers", { kalender }, `${tag}T10:00:00Z`).Offen)!.at(-1);
  assert.equal(letzte("2026-12-30"), "Morgen schließen viele früher, Freitag ist Feiertag.");
  assert.equal(letzte("2026-12-23"), "Morgen haben Geschäfte meist nur bis 14\u00a0Uhr offen, Freitag ist Feiertag.");
  assert.doesNotMatch(letzte("2026-12-29")!, /Morgen/);
});

test("Überblick: leichte Wetterwarnung bleibt ruhig, eine ernste steht vorn", () => {
  const warnung = (titel: string, stufe: string) => ({ titel, stufe, text: "", beginn: "2026-12-30T08:00:00Z", ende: null });
  const erste = (...liste: object[]) => zeilen("moers", { warnungen: da(liste) }, "2026-12-30T10:00:00Z").Wetter!.aussagen[0];
  assert.deepEqual(erste(warnung("Windböen", "minor")), { text: "Warnung: Windböen." });
  assert.deepEqual(erste(warnung("Windböen", "minor"), warnung("Orkanböen", "severe")), { text: "Warnung: Orkanböen und Windböen.", dringend: true });
});

test("Vorbei ist vorbei: beendete Termine fallen weg, laufende nennen ihr Ende", () => {
  const ausstellung = termin("Ausstellung", "2026-12-30T09:00:00Z", { ende: "2026-12-30T16:00:00Z" });
  const ohneEnde = termin("Vortrag", "2026-12-30T09:00:00Z", { ende: "2026-12-30T09:00:00Z" });
  const los = (zeit: string, ...liste: Veranstaltung[]) => texte(zeilen("moers", { veranstaltungen: da(liste) }, zeit)["Los ist"])![0];
  assert.equal(los("2026-12-30T08:00:00Z", ausstellung), "Heute 10\u00a0Uhr: Ausstellung.");
  assert.equal(los("2026-12-30T13:00:00Z", ausstellung, ohneEnde), "Heute bis 17\u00a0Uhr: Ausstellung.");
  assert.match(los("2026-12-30T17:00:00Z", ausstellung, ohneEnde)!, /öffnen$/);
});

test("Das Jahr steht bei Terminen nur dabei, wenn es sonst unklar wäre", () => {
  assert.match(wannText(termin("Bald", "2027-01-08T18:00:00Z"), "2026-12-30"), /8\.\u00a0Jan\., 19\u00a0Uhr$/);
  assert.match(wannText(termin("Fern", "2027-11-08T18:00:00Z"), "2026-12-30"), /2027/);
});

test("Ausstellung an beiden Wochenendtagen steht nur einmal da", () => {
  const liste = [termin("Schau", "2027-01-02T10:00:00Z", { ort: "Haus" }), termin("Schau", "2027-01-03T10:00:00Z", { ort: "Haus" })];
  const wochenende = gruppieren(liste, "2026-12-30")[2]!.eintraege;
  assert.deepEqual(wochenende.map((v) => v.weitere), [1]);
});
