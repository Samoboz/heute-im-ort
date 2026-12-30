import assert from "node:assert/strict";
import { test } from "node:test";
import { kalenderdateiLesen, tonnenart } from "../web/kalenderdatei.ts";
import { abendSatz, alleTermine, feiertagInWoche, gueltigeTonne, kalenderSchreiben, naechsteTage, termineVon, type Tonne } from "../web/tonnen.ts";

const HEUTE = "2026-12-24";
const DATEI = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "DTSTART;VALUE=DATE:20270104",
  "SUMMARY:Papiertonne\\, blauer ",
  " Deckel",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;VALUE=DATE:20261231",
  "SUMMARY:Restmüll",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART:20261230T230000Z",
  "SUMMARY:Gelbe Säcke",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");
const ereignis = (...zeilen: string[]) => ["BEGIN:VCALENDAR", "BEGIN:VEVENT", ...zeilen, "END:VEVENT", "END:VCALENDAR"].join("\n");
const tonne = (mehr: Partial<Tonne> = {}): Tonne => ({ id: "t1", titel: "Restmüll", start: "2026-12-11", wochen: 2, verschoben: {}, ...mehr });
const tage = (text: string) => kalenderdateiLesen(text, HEUTE).map((t) => t.datum);

test("Kalenderdatei: Termine, Zeilenumbruch, Weltzeit und Jahreswechsel", () => {
  assert.deepEqual(kalenderdateiLesen(DATEI, HEUTE), [
    { datum: "2026-12-31", titel: "Gelbe Säcke" },
    { datum: "2026-12-31", titel: "Restmüll" },
    { datum: "2027-01-04", titel: "Papiertonne, blauer Deckel" },
  ]);
});

test("Kalenderdatei: wöchentliche Serien mit Ende, Ausnahme und Ersatztermin", () => {
  assert.deepEqual(tage(ereignis("SUMMARY:Bio", "DTSTART;VALUE=DATE:20270104", "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3")), ["2027-01-04", "2027-01-18", "2027-02-01"]);
  assert.deepEqual(tage(ereignis("SUMMARY:Bio", "DTSTART;VALUE=DATE:20270104", "RRULE:FREQ=WEEKLY;UNTIL=20270118", "EXDATE;VALUE=DATE:20270111")), ["2027-01-04", "2027-01-18"]);
  assert.deepEqual(tage(ereignis("SUMMARY:Bio", "DTSTART;VALUE=DATE:20270104", "RRULE:FREQ=WEEKLY;BYDAY=MO,TH;COUNT=4")), ["2027-01-04", "2027-01-07", "2027-01-11", "2027-01-14"]);
  const ersatz = ereignis("UID:a", "SUMMARY:Bio", "DTSTART;VALUE=DATE:20270104", "RRULE:FREQ=WEEKLY;COUNT=2").replace("END:VCALENDAR", "BEGIN:VEVENT\nUID:a\nRECURRENCE-ID;VALUE=DATE:20270111\nDTSTART;VALUE=DATE:20270112\nSUMMARY:Bio\nEND:VEVENT\nEND:VCALENDAR");
  assert.deepEqual(tage(ersatz), ["2027-01-04", "2027-01-12"]);
});

test("Kalenderdatei: unklare Serien und falsche Dateien werden abgelehnt, Erinnerungen stören nicht", () => {
  assert.throws(() => tage(ereignis("SUMMARY:Bio", "DTSTART;VALUE=DATE:20270104", "RRULE:FREQ=MONTHLY;BYDAY=1MO")), /Serientermine/);
  assert.throws(() => tage("<html></html>"), /keine Kalenderdatei/);
  const mitAlarm = ereignis("SUMMARY:Bio", "DTSTART;VALUE=DATE:20270104", "BEGIN:VALARM", "SUMMARY:Alarm", "TRIGGER:-PT12H", "END:VALARM");
  assert.deepEqual(kalenderdateiLesen(mitAlarm, HEUTE), [{ datum: "2027-01-04", titel: "Bio" }]);
});

test("Tonnen werden am Namen erkannt", () => {
  assert.deepEqual(["Restabfall", "Biotonne", "Altpapier", "Gelber Sack", "Altglas", "Weihnachtsbäume"].map(tonnenart), ["rest", "bio", "papier", "gelb", "glas", "andere"]);
});

test("Eigene Tonne: Rhythmus, Jahreswechsel, Verschieben und Ausfall", () => {
  const termine = (t: Tonne) => termineVon(t, HEUTE, "2027-02-10").map((x) => x.datum);
  assert.deepEqual(termine(tonne()), ["2026-12-25", "2027-01-08", "2027-01-22", "2027-02-05"]);
  assert.deepEqual(termine(tonne({ verschoben: { "2026-12-25": "2026-12-24", "2027-01-08": "" } })), ["2026-12-24", "2027-01-22", "2027-02-05"]);
  assert.deepEqual(termine(tonne({ start: "2027-01-05", wochen: 4 })), ["2027-01-05", "2027-02-02"]);
  assert.deepEqual(termineVon(tonne({ start: "2020-01-03", wochen: 1 }), HEUTE, "2027-01-02").map((x) => x.datum), ["2026-12-25", "2027-01-01"]);
});

test("Eigene Tonnen und Datei zusammen: gleiche Termine nur einmal, nach Tagen gruppiert", () => {
  const alle = alleTermine([tonne(), tonne({ id: "t2", titel: "Biotonne", start: "2026-12-25", wochen: 1 })], [{ datum: "2026-12-25", titel: "Restmüll" }, { datum: "2026-12-01", titel: "Alt" }], HEUTE);
  const [erster, zweiter] = naechsteTage(alle);
  assert.deepEqual([erster!.datum, erster!.termine.map((t) => t.titel)], ["2026-12-25", ["Biotonne", "Restmüll"]]);
  assert.equal(zweiter!.datum, "2027-01-01");
});

test("Feiertagswoche reicht von Montag bis Samstag", () => {
  assert.ok(feiertagInWoche("2026-12-21", ["2026-12-25"]));
  assert.ok(!feiertagInWoche("2026-12-28", ["2026-12-25"]));
  assert.ok(!feiertagInWoche("2027-03-22", ["2027-03-28"]));
});

test("Beschädigte gespeicherte Tonnen werden übersprungen", () => {
  for (const t of [null, {}, { ...tonne(), wochen: 0 }, { ...tonne(), start: "bald" }, { ...tonne(), verschoben: null as unknown as Record<string, string> }]) assert.ok(!gueltigeTonne(t));
  assert.ok(gueltigeTonne(tonne()));
});

test("Kalender-Export: Vorabend 18 Uhr, Rhythmus, Ausnahmen und lange Zeilen", () => {
  const text = kalenderSchreiben([tonne({ verschoben: { "2027-01-08": "2027-01-09" } })], [{ datum: "2027-01-04", titel: "Papier, Pappe; und eine ziemlich lange Beschreibung für die Zeilenlänge ääää" }], HEUTE, new Date("2026-12-24T12:00:00Z"));
  const zeilen = text.split("\r\n");
  assert.ok(zeilen.includes("DTSTART;TZID=Europe/Berlin:20261224T180000"));
  assert.ok(zeilen.includes("RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20271224T220000Z"));
  assert.ok(zeilen.includes("EXDATE;TZID=Europe/Berlin:20270107T180000"));
  assert.ok(zeilen.includes("DTSTART;TZID=Europe/Berlin:20270108T180000"));
  assert.ok(zeilen.every((z) => Buffer.byteLength(z) <= 75));
  assert.equal(zeilen.filter((z) => z === "BEGIN:VEVENT").length, 3);
  assert.equal(zeilen.filter((z) => z === "TRIGGER:PT0M").length, 3);
  assert.match(text.replaceAll("\r\n ", ""), /SUMMARY:Papier\\, Pappe\\; und .*ääää rausstellen/);
});

test("Satz für heute Abend: am Feiertag wird nichts behauptet, bis der Termin geprüft ist", () => {
  const satz = (t: Tonne, feiertage: string[]) => {
    const [naechster] = naechsteTage(alleTermine([t], [], HEUTE));
    return abendSatz(naechster!.datum, naechster!.termine, feiertage, HEUTE);
  };
  assert.equal(satz(tonne(), []), "Heute Abend rausstellen: Restmüll.");
  assert.match(satz(tonne(), ["2026-12-25"]), /^Eigentlich morgen Abfuhr: Restmüll\. Da ist aber Feiertag/);
  assert.match(satz(tonne(), ["2026-12-26"]), /^Heute Abend rausstellen: Restmüll\. Wegen des Feiertags/);
  assert.equal(satz(tonne({ verschoben: { "2026-12-25": "2026-12-25" } }), ["2026-12-25"]), "Heute Abend rausstellen: Restmüll.");
  assert.equal(satz(tonne({ verschoben: { "2026-12-25": "2026-12-24" } }), ["2026-12-25"]), "Heute wird abgeholt: Restmüll.");
});
