import assert from "node:assert/strict";
import { test } from "node:test";
import { autobahnLesen } from "../src/quellen/autobahn.ts";
import { kalenderLesen } from "../src/quellen/kalender.ts";
import { moersVeranstaltungenLesen, ohneDoppelte } from "../src/quellen/moers-veranstaltungen.ts";
import { weselBaustellenLesen } from "../src/quellen/wesel-baustellen.ts";
import { ausgeschrieben, verstaendlich } from "../src/quellen/klartext.ts";
import { notfallLesen } from "../src/quellen/notfall.ts";
import { abfahrtenLesen, ausschnitt, haltestellenLesen } from "../src/quellen/abfahrten.ts";
import { berlinBaustellenLesen, dortmundBaustellenLesen, muenchenBaustellenLesen, rostockBaustellenLesen } from "../src/quellen/stadtbaustellen.ts";
import { ingolstadtVeranstaltungenLesen, koelnVeranstaltungenLesen, neussVeranstaltungenLesen, rlpVeranstaltungenLesen } from "../src/quellen/stadtveranstaltungen.ts";
import { warnungenLesen, wetterAb, wetterLesen } from "../src/quellen/wetter.ts";
import { wuerzburgMuellLesen } from "../src/quellen/wuerzburg-muell.ts";
import type { Baustelle, Veranstaltung } from "../src/modell.ts";
import { berlinDatum } from "../src/zeit.ts";
import { antwort, JETZT } from "./hilfe.ts";

test("Wetter: Vorrat an Stunden ab jetzt und sieben Tage ab heute", () => {
  const w = wetterLesen(antwort("wetter-jetzt.json"), antwort("wetter-vorhersage.json"), JETZT);
  assert.equal(w.stunden.length, 40);
  assert.equal(w.tage.length, 7);
  assert.equal(w.tage[0]!.datum, berlinDatum(JETZT));
  assert.ok(new Date(w.stunden[0]!.zeit).getTime() > JETZT.getTime() - 3600000);
  for (const t of w.tage) assert.ok(t.tiefst <= t.hoechst && t.regen >= 0);
  assert.ok(Number.isFinite(w.jetzt.temperatur));
});

test("Wetter: Stunden später zeigt die Ablage nur noch, was kommt", () => {
  const w = wetterLesen(antwort("wetter-jetzt.json"), antwort("wetter-vorhersage.json"), JETZT);
  const spaeter = new Date(JETZT.getTime() + 4 * 3600000);
  const gekuerzt = wetterAb(w, JETZT.toISOString(), spaeter)!;
  assert.equal(gekuerzt.stunden.length, 25);
  assert.ok(gekuerzt.stunden.every((s) => new Date(s.zeit).getTime() > spaeter.getTime() - 3600000));
  assert.equal(gekuerzt.jetzt.temperatur, gekuerzt.stunden[0]!.temperatur);
  const rest = gekuerzt.stunden.filter((s) => s.zeit.startsWith(berlinDatum(spaeter))).reduce((s, x) => s + x.regen, 0);
  assert.ok(Math.abs(gekuerzt.tage[0]!.regen - rest) < 0.11);
  assert.equal(wetterAb(w, JETZT.toISOString(), new Date(JETZT.getTime() + 35 * 3600000)), null);
});

test("Wetter: unvollständige Vorhersage wird abgelehnt", () => {
  assert.throws(() => wetterLesen(antwort("wetter-jetzt.json"), JSON.stringify({ weather: [] }), JETZT), /unvollständig/);
});

test("Warnungen: lesbarer Titel ohne Großbuchstabenwörter", () => {
  const alle = warnungenLesen(antwort("warnungen-alle.json"));
  assert.ok(alle.length > 0);
  for (const w of alle) {
    assert.match(w.titel, /^\p{Lu}.{3,}/u);
    assert.doesNotMatch(w.titel, /[A-ZÄÖÜ]{6,}/);
    assert.ok(!Number.isNaN(Date.parse(w.beginn)));
  }
});

test("Autobahn: Pflichtfelder, Koordinaten in Deutschland, nichts Abgelaufenes", () => {
  const alle = autobahnLesen(antwort("autobahn-arbeiten.json"), antwort("autobahn-sperrungen.json"), "A57", JETZT);
  assert.ok(alle.length > 0);
  for (const b of alle) {
    assert.equal(b.strasse, "A57");
    assert.ok(b.titel && b.id.startsWith("autobahn-"));
    assert.ok(!b.ende || new Date(b.ende) > JETZT);
    const [lon, lat] = b.koordinaten!;
    assert.ok(lon > 5 && lon < 16 && lat > 47 && lat < 56);
  }
  assert.equal(new Set(alle.map((b) => b.id)).size, alle.length);
});

test("Wesel: CSV wird gelesen und Koordinaten landen in Wesel", () => {
  const alle = weselBaustellenLesen(antwort("wesel-baustellen.csv"), JETZT);
  for (const b of alle) {
    assert.equal(b.ort, "wesel");
    const [lon, lat] = b.koordinaten!;
    assert.ok(lon > 6.4 && lon < 6.8 && lat > 51.55 && lat < 51.8);
    assert.match(b.originallink, /^https:\/\//);
  }
  assert.throws(() => weselBaustellenLesen("a;b\n1;2", JETZT), /Unbekannter Aufbau/);
});

test("Moers: nur Kommendes, ohne HTML und ohne Doppelte", () => {
  const roh = JSON.parse(antwort("moers-veranstaltungen.json"));
  const alle = moersVeranstaltungenLesen(roh, JETZT);
  assert.ok(alle.length > 0);
  for (const v of alle) {
    assert.doesNotMatch(v.titel, /<|&[a-z]+;/);
    assert.match(v.originallink, /^https:\/\/www\.moers\.de\//);
  }
  const verdoppelt = [...alle, ...alle.map((v) => ({ ...v, id: `${v.id}-kopie`, titel: `${v.titel.toUpperCase()} ` }))];
  assert.equal(ohneDoppelte(verdoppelt).length, ohneDoppelte(alle).length);
});

test("Feiertage: je Bundesland, örtliche Feiertage bleiben draußen", () => {
  const bayern = kalenderLesen(antwort("feiertage-by.json"), "[]").map((f) => f.name);
  const nrw = kalenderLesen(antwort("feiertage-nw.json"), antwort("ferien-nw.json"));
  assert.ok(bayern.includes("Heilige Drei Könige"));
  assert.ok(!bayern.includes("Friedensfest"));
  assert.ok(!nrw.some((f) => f.name === "Heilige Drei Könige"));
  assert.ok(nrw.some((f) => f.art === "ferien"));
});

const baustellenPruefen = (alle: Baustelle[], ort: string, [west, sued, ost, nord]: [number, number, number, number]) => {
  assert.ok(alle.length > 3, ort);
  for (const b of alle) {
    assert.equal(b.ort, ort);
    assert.ok(b.titel && b.strasse && !/<|undefined|null/.test(b.titel + b.strasse + b.abschnitt), JSON.stringify(b).slice(0, 200));
    assert.ok(!b.ende || new Date(b.ende) > JETZT);
    assert.match(b.originallink, /^https:\/\//);
    for (const [lon, lat] of b.linien.flat()) assert.ok(lon > west && lon < ost && lat > sued && lat < nord, `${ort} ${lon} ${lat}`);
  }
  assert.equal(new Set(alle.map((b) => b.id)).size, alle.length);
};

test("Baustellen in Berlin, München, Dortmund und Rostock: Pflichtfelder und richtige Lage", () => {
  baustellenPruefen(berlinBaustellenLesen(antwort("berlin-baustellen.json"), JETZT), "berlin", [13, 52.3, 13.8, 52.7]);
  baustellenPruefen(muenchenBaustellenLesen(antwort("muenchen-baustellen.json"), JETZT), "muenchen", [11.3, 48, 11.8, 48.3]);
  baustellenPruefen(dortmundBaustellenLesen(antwort("dortmund-baustellen.json"), JETZT), "dortmund", [7.2, 51.4, 7.7, 51.65]);
  baustellenPruefen(rostockBaustellenLesen(antwort("rostock-baustellen.json"), JETZT), "rostock", [11.9, 54, 12.4, 54.3]);
  for (const lesen of [berlinBaustellenLesen, muenchenBaustellenLesen, dortmundBaustellenLesen, rostockBaustellenLesen]) assert.throws(() => lesen('[{"a":1}]', JETZT), /Unbekannter Aufbau/);
});

test("Veranstaltungen aus Köln, Neuss, Ingolstadt und Rheinland-Pfalz: nur Kommendes, sauberer Text", () => {
  const pruefen = (alle: Veranstaltung[], name: string) => {
    assert.ok(alle.length > 3, name);
    for (const v of alle) {
      assert.ok(v.titel && !/<[a-z]|&[a-z]+;/i.test(v.titel), v.titel);
      assert.ok(new Date(v.ende ?? v.beginn).getTime() > JETZT.getTime() - 86400000, `${name}: ${v.titel}`);
      assert.match(v.originallink, /^(https?:\/\/.+)?$/);
    }
  };
  pruefen(koelnVeranstaltungenLesen(antwort("koeln-veranstaltungen.json"), JETZT), "Köln");
  pruefen(neussVeranstaltungenLesen(antwort("neuss-veranstaltungen.json"), JETZT), "Neuss");
  pruefen(ingolstadtVeranstaltungenLesen(antwort("ingolstadt-veranstaltungen.json"), JETZT), "Ingolstadt");
  const rlp = rlpVeranstaltungenLesen(antwort("rlp-veranstaltungen.json"), JETZT);
  pruefen(rlp, "Rheinland-Pfalz");
  for (const v of rlp) assert.match(v.gemeinde!, /^07\d{6}$/);
  assert.throws(() => koelnVeranstaltungenLesen('{"items":[{"a":1}]}', JETZT), /Unbekannter Aufbau/);
});

test("Würzburger Abfuhrplan: künftige Termine je Stadtteil in Reihenfolge", () => {
  const plan = wuerzburgMuellLesen(antwort("wuerzburg-muell.json"), JETZT);
  assert.ok(Object.keys(plan).length > 5);
  for (const termine of Object.values(plan)) {
    assert.ok(termine.every((t) => t.datum >= berlinDatum(JETZT) && t.titel));
    assert.deepEqual(termine.map((t) => t.datum), termine.map((t) => t.datum).sort());
  }
  assert.throws(() => wuerzburgMuellLesen("[]", JETZT), /Unbekannter Aufbau/);
});

test("Bevölkerungswarnungen: echte Meldung lesbar, Wetterdienst und Entwarnungen fehlen", () => {
  const echt = notfallLesen(antwort("notfall.json"));
  for (const n of echt) assert.ok(n.titel && n.absender && !Number.isNaN(Date.parse(n.seit)));
  const meldung = (id: string, data: object) => ({ id, sent: "2026-12-24T10:00:00+01:00", i18nTitle: { de: `Titel ${id}` }, payload: { data: { headline: "x", provider: "MOWAS", severity: "Minor", valid: true, ...data } } });
  const alle = notfallLesen(JSON.stringify([meldung("a", {}), meldung("b", { severity: "Extreme" }), meldung("c", { provider: "DWD" }), meldung("d", { msgType: "Cancel" }), meldung("e", { valid: false })]));
  assert.deepEqual(alle.map((n) => [n.id, n.ernst]), [["b", true], ["a", false]]);
  assert.throws(() => notfallLesen("{}"), /Unbekannter Aufbau/);
});

test("Abfahrten: Verspätung, Ausfall und fehlende Zeiten", () => {
  const zeit = "2026-12-24T15:00:00Z";
  const alle = abfahrtenLesen(JSON.stringify({ stopTimes: [{ routeShortName: "RE5", headsign: "Koblenz", realTime: true, place: { scheduledDeparture: zeit, departure: "2026-12-24T15:04:00Z" } }, { displayName: "1", headsign: "Markt", cancelled: true, place: { scheduledDeparture: zeit } }, { place: {} }] }));
  assert.deepEqual(alle.map((a) => [a.linie, a.ist, a.ausfall]), [["1", null, true], ["RE5", "2026-12-24T15:04:00Z", false]]);
  assert.throws(() => abfahrtenLesen("{}"), /Unbekannter Aufbau/);
  const mitte = { lat: 51.45, lon: 6.64 };
  const halte = haltestellenLesen(JSON.stringify([
    { stopId: "de-1:2", name: "Dorfplatz", lat: 51.45, lon: 6.64, importance: 0.0001, modes: ["BUS"] },
    { stopId: "de-9:22", name: "Bahnhof", lat: 51.46, lon: 6.65, importance: 0.002, modes: ["BUS"] },
    { stopId: "de-9:gleis", name: "Bahnhof", lat: 51.46, lon: 6.65, importance: 0.002, modes: ["REGIONAL_RAIL"] },
    { stopId: "fr-1", name: "Gare", lat: 51.46, lon: 6.65, importance: 0.9, modes: ["HIGHSPEED_RAIL"] },
  ]), mitte);
  assert.deepEqual(halte.map((h) => h.id), ["de-9:gleis", "de-1:2"]);
  assert.throws(() => haltestellenLesen("{}", mitte), /Unbekannter Aufbau/);
  assert.equal(ausschnitt({ lat: 60, lon: 10 }, 11.12), "min=59.9000,9.8000&max=60.1000,10.2000");
});

test("Abfahrten: Zugnummer weg, Rufbus erkannt, Doppelte und Teilausfall", () => {
  const um = (scheduledDeparture: string, mehr = {}) => ({ scheduledDeparture, ...mehr });
  const bus = { mode: "BUS", routeShortName: "4", headsign: "Markt", cancelled: false, tripCancelled: true, place: um("2026-12-24T15:05:00Z") };
  const alle = abfahrtenLesen(JSON.stringify({ stopTimes: [bus, bus, { mode: "ODM", routeShortName: "VB-12", headsign: "Dorf", place: um("2026-12-24T15:09:00Z") }, { mode: "REGIONAL_RAIL", routeShortName: "RB31 (26073)", headsign: "Duisburg Hbf", place: um("2026-12-24T15:01:00Z", { track: "2" }) }] }));
  assert.deepEqual(alle.map((a) => [a.linie, a.zug, a.bestellung, a.ausfall, a.gleis]), [["RB31", true, false, false, "2"], ["4", false, false, true, ""], ["VB-12", false, true, false, ""]]);
});

test("Klartext: Fachkürzel der Autobahn werden übersetzt oder verschwinden", () => {
  assert.equal(ausgeschrieben("A5 - FBE Hartheim"), "Fahrbahnerneuerung Hartheim");
  assert.equal(verstaendlich("A43 - Schutzwand für BW 4509572 - AlD 1188"), "Arbeiten an einer Brücke");
  assert.equal(verstaendlich("A3 Brückenneubau Bw 373c"), "Brückenneubau");
  assert.equal(verstaendlich("A1 von Quierschied (AS) nach Holz (AS) Grünpflege"), "Grünpflege");
  assert.equal(verstaendlich("A2, Fahrbahnerhaltung zw. AS Brandenburg und LG BB ST (km 18,390-44,200), beide FR"), "Fahrbahn wird erneuert");
  assert.match(ausgeschrieben("ENB TB Rinsdorf (DEGES)"), /^Ersatzneubau Talbrücke Rinsdorf$/);
  assert.equal(verstaendlich("SM_2026-00123_XYZ"), "Bauarbeiten");
  assert.equal(verstaendlich("Umbau AK Kaiserberg"), "Umbau Kreuz Kaiserberg");
  assert.equal(verstaendlich("Fahrbahnsanierung"), "Fahrbahnsanierung");
});
