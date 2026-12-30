import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { after, before, beforeEach, mock, test } from "node:test";
import { wiederholung } from "../src/abruf.ts";
import { kurzfassung } from "../src/ansicht/abfahrten.ts";
import { serverBauen } from "../src/server.ts";
import { Speicher } from "../src/speicher.ts";
import { antwort, JETZT } from "./hilfe.ts";

mock.timers.enable({ apis: ["Date"], now: JETZT });

const QUELLEN: Record<string, [RegExp, string]> = {
  wetter: [/brightsky\.dev\/(current_)?weather/, ""],
  warnungen: [/brightsky\.dev\/alerts/, "warnungen-alle.json"],
  autobahn: [/verkehr\.autobahn\.de/, ""],
  wesel: [/geoportal\.wesel\.de/, "wesel-baustellen.csv"],
  moers: [/moers\.de\/jsonapi/, "moers-veranstaltungen.json"],
  kalender: [/openholidaysapi\.org/, ""],
  notfall: [/warnung\.bund\.de/, "notfall.json"],
  wuerzburg: [/wuerzburg\.opendatasoft\.com/, "wuerzburg-muell.json"],
  transitous: [/api\.transitous\.org/, ""],
};
const HALTE = [
  { stopId: "de:1", name: "Moers Bahnhof", importance: 0.002, lat: 51.4495, lon: 6.6437 },
  { stopId: "de:2", name: "Königlicher Hof", importance: 0.0004, lat: 51.4513, lon: 6.6362 },
];
const in10Minuten = new Date(Date.now() + 600000).toISOString();
const FAHRTEN = { stopTimes: [{ routeShortName: "SB30", headsign: "Duisburg & Hbf", realTime: true, place: { scheduledDeparture: in10Minuten, departure: new Date(Date.now() + 900000).toISOString() } }] };
const echt = globalThis.fetch;
let kaputt = new Set<string>();
let autobahnKaputt = "";
let speicher: Speicher;
let server: ReturnType<typeof serverBauen>;
let adresse = "";
const abrufe: string[] = [];

function datei(url: string, name: string): string {
  if (name === "wetter") return url.includes("current") ? "wetter-jetzt.json" : "wetter-vorhersage.json";
  if (name === "autobahn") return url.endsWith("roadworks") ? "autobahn-arbeiten.json" : "autobahn-sperrungen.json";
  if (name === "kalender") return url.includes("School") ? "ferien-nw.json" : "feiertage-nw.json";
  return QUELLEN[name]![1];
}

const nachgestellt = async (ziel: string | URL | Request, optionen?: RequestInit): Promise<Response> => {
  const url = String(ziel);
  if (url.startsWith("http://127.0.0.1")) return echt(ziel, optionen);
  const name = Object.keys(QUELLEN).find((n) => QUELLEN[n]![0].test(url));
  assert.ok(name, `Unbekannte Quelle ${url}`);
  abrufe.push(name);
  if (kaputt.has(name) || (autobahnKaputt && url.includes(`/${autobahnKaputt}/`))) return new Response("kaputt", { status: 500 });
  if (name === "transitous") return Response.json(url.includes("map/stops") ? HALTE : FAHRTEN);
  const text = antwort(datei(url, name));
  return new Response(name === "moers" ? JSON.stringify({ ...JSON.parse(text), links: {} }) : text);
};

before(() => {
  wiederholung.pauseMs = 5;
  mock.method(globalThis, "fetch", nachgestellt);
  mock.method(console, "error", () => {});
});
async function starten(kontakt = ""): Promise<void> {
  server?.close();
  speicher = new Speicher(":memory:");
  server = serverBauen(speicher, tmpdir(), kontakt);
  await new Promise<void>((bereit) => server.listen(0, "127.0.0.1", bereit));
  adresse = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
beforeEach(async () => {
  abrufe.length = 0;
  kaputt = new Set();
  autobahnKaputt = "";
  await starten();
});
after(() => {
  server.close();
  mock.restoreAll();
});

const holen = async (pfad: string) => {
  const a = await fetch(adresse + pfad);
  return { status: a.status, text: await a.text(), kopf: a.headers };
};
const TEILE = ["muell", "wetter", "offen", "baustellen", "veranstaltungen", "heute"];
async function alleTeile(stadt: string): Promise<Record<string, string>> {
  const teile: Record<string, string> = {};
  for (const name of TEILE) teile[name] = (await holen(`/teil/${stadt}/${name}`)).text;
  return teile;
}
const altern = (schluessel: string, ms: number) => {
  const alt = speicher.lesen(schluessel)!;
  speicher.schreiben(schluessel, alt.wert, new Date(Date.now() - ms));
};
const STUNDE = 3600000;
const MELDUNG: Record<string, string> = {
  wetter: "Die Wetterdaten sind gerade nicht erreichbar",
  warnungen: "Die Wetterwarnungen sind gerade nicht erreichbar",
  autobahn: "Die Baustellen sind gerade nicht erreichbar",
  moers: "Die Veranstaltungen sind gerade nicht erreichbar",
};

test("Alles erreichbar: alle Bereiche gefüllt, keine Störung", async () => {
  await alleTeile("moers");
  const { status, text } = await holen("/moers");
  assert.equal(status, 200);
  for (const id of TEILE) assert.match(text, new RegExp(`<section id="${id}"`));
  assert.match(text, /data-offen=""/);
  assert.doesNotMatch(text, /nicht erreichbar|werden geladen|undefined|NaN|\[object/);
});

for (const quelle of Object.keys(MELDUNG)) {
  test(`Ausfall ${quelle}: nur dieser Bereich meldet es, der Rest bleibt`, async () => {
    kaputt = new Set([quelle]);
    const teile = await alleTeile("moers");
    const alles = Object.values(teile).join("");
    assert.ok(alles.includes(MELDUNG[quelle]!), quelle);
    for (const [andere, meldung] of Object.entries(MELDUNG)) if (andere !== quelle) assert.ok(!alles.includes(meldung), andere);
    assert.match(teile.muell!, /ENNI/);
  });
}

test("Ausfall aller Quellen: Seite antwortet trotzdem mit Links", async () => {
  kaputt = new Set(Object.keys(QUELLEN));
  const teile = await alleTeile("wesel");
  assert.match(teile.baustellen!, /nicht erreichbar/);
  assert.match(teile.muell!, /class="amtlich"/);
  assert.doesNotMatch(teile.heute!, /Keine Vollsperrung|keine Vollsperrung/);
  assert.equal((await holen("/wesel")).status, 200);
});

test("Letzte gute Baustellen bleiben mit Zeitangabe stehen", async () => {
  await holen("/teil/moers/baustellen");
  for (const a of ["A57", "A40", "A42"]) if (speicher.lesen(`autobahn:${a}`)) altern(`autobahn:${a}`, 2 * STUNDE);
  kaputt = new Set(["autobahn"]);
  const { text } = await holen("/teil/moers/baustellen");
  assert.match(text, /class="baustelle /);
  assert.match(text, /Stand: .*letzten guten Daten/);
});

test("Alte Wetterwarnungen geben nie Entwarnung", async () => {
  await holen("/teil/moers/wetter");
  altern("warnungen:moers", 3 * STUNDE);
  kaputt = new Set(["warnungen"]);
  const wetter = (await holen("/teil/moers/wetter")).text;
  assert.doesNotMatch(wetter, /Keine amtliche Wetterwarnung/);
  assert.match(wetter, /Wetterwarnungen sind gerade nicht erreichbar/);
  assert.match((await holen("/teil/moers/heute")).text, /Wetterwarnungen können wir gerade nicht abrufen/);
});

test("Tagealtes Wetter wird nicht mehr als aktuelles gezeigt", async () => {
  await holen("/teil/moers/wetter");
  altern("wetter:moers", 26 * STUNDE);
  kaputt = new Set(["wetter"]);
  assert.match((await holen("/teil/moers/wetter")).text, /Wetterdaten sind gerade nicht erreichbar/);
});

test("Fehlt eine einzelne Autobahn, wird sie genannt", async () => {
  autobahnKaputt = "A42";
  const { baustellen, heute } = await alleTeile("moers");
  assert.match(baustellen!, /Für A42 bekommen wir gerade keine Daten/);
  assert.match(heute!, /Für A42 fehlen gerade die Daten/);
});

test("Bevölkerungswarnung und Regenangabe stimmen oben und unten überein", async () => {
  const { wetter, heute } = await alleTeile("moers");
  assert.match(wetter!, /Meldungen vom Bevölkerungsschutz/);
  assert.match(wetter!, /warnung\.bund\.de\/meldungen/);
  assert.match(heute!, /\d Grad, /);
});

test("Abfahrten gibt es nur mit hinterlegtem Kontakt, Haltestelle ist wählbar", async () => {
  assert.equal((await holen("/teil/moers/abfahrten")).status, 404);
  assert.doesNotMatch((await holen("/moers")).text, /id="abfahrten"/);
  assert.ok(!abrufe.includes("transitous"));
  await starten("test@example.org");
  const { text } = await holen("/teil/moers/abfahrten?halt=de%3A2");
  assert.match(text, /value="de:2" selected/);
  assert.match(text, /SB30.*Duisburg &amp; Hbf.*5 Minuten später/s);
  assert.match(text, /transitous\.org\/sources/);
  assert.match(text, /id="abfahrtkurz" hidden><span>Königlicher Hof: .* SB30 nach Duisburg &amp; Hbf/);
  assert.match((await holen("/teil/moers/abfahrten")).text, /value="de:1" selected/);
  assert.match((await holen("/moers")).text, /id="abfahrtzeile"/);
  kaputt = new Set(["transitous"]);
  await starten("test@example.org");
  assert.match((await holen("/teil/moers/abfahrten")).text, /Haltestellen sind gerade nicht erreichbar/);
});

test("Kurzfassung der Abfahrten: Tag steht dabei, Rufbus und Ausfall zählen nicht", () => {
  const fahrt = { linie: "4", ziel: "Markt", soll: "2026-12-25T08:45:00Z", ist: null, ausfall: false, zug: false, bestellung: false, gleis: "" };
  const moers = { name: "Moers" } as Parameters<typeof kurzfassung>[0];
  const jetzt = new Date("2026-12-24T18:00:00Z");
  const saetze = kurzfassung(moers, "Moers Bahnhof", [{ ...fahrt, linie: "1", bestellung: true }, { ...fahrt, linie: "2", ausfall: true }, fahrt, { ...fahrt, soll: "2026-12-27T09:00:00Z" }], jetzt);
  assert.match(saetze[0]!, /^Bahnhof: morgen 9:45\sUhr Linie 4 nach Markt$/);
  assert.match(saetze[1]!, /27\.12\. 10\sUhr Linie 4 nach Markt$/);
  assert.match(kurzfassung(moers, "Moers Bahnhof", [], jetzt)[0]!, /keine feste Abfahrt/);
});

test("Würzburg liefert alle Stadtteile, die Auswahl bleibt im Browser", async () => {
  const plan = JSON.parse((await holen("/api/muell/wuerzburg")).text) as { wert: Record<string, { datum: string; titel: string }[]> };
  assert.ok(Object.keys(plan.wert).length > 5);
  assert.match((await holen("/teil/wuerzburg/muell")).text, /id="gebiet"/);
  assert.equal((await holen("/api/muell/moers")).status, 404);
});

test("Gleichzeitige Anfragen lösen nur einen Abruf aus, danach reicht der Speicher", async () => {
  await Promise.all(Array.from({ length: 8 }, () => holen("/teil/moers/wetter")));
  assert.equal(abrufe.filter((n) => n === "warnungen").length, 1);
  await alleTeile("moers");
  const vorher = abrufe.length;
  await holen("/moers");
  assert.equal(abrufe.length, vorher);
});

test("Unbekannte Städte, fremde Pfade und Kacheln außerhalb Deutschlands gibt es nicht", async () => {
  for (const pfad of ["/atlantis", "/web/x/../../package.json", "/bilder/..%2f..%2fpackage.json", "/karte/12/1/1.png", "/karte/25/1/1.png", "/moers/mehr", "/%", "/%E0%A4%A", "/teil/moers/unsinn", "/teil/atlantis/wetter", "/staedte/xx"]) assert.equal((await holen(pfad)).status, 404, pfad);
  assert.equal((await fetch(`${adresse}/moers`, { method: "POST" })).status, 405);
});

test("Eingaben von außen landen nie als HTML auf der Seite", async () => {
  const { text } = await holen("/%3Cscript%3Ealert(1)%3C%2Fscript%3E");
  assert.doesNotMatch(text, /<script>alert/);
});

test("Schutzkopfzeilen sind gesetzt, Webdateien dürfen lange liegen", async () => {
  const { kopf, text } = await holen("/moers");
  assert.match(kopf.get("content-security-policy")!, /default-src 'self'/);
  const stil = /href="(\/web\/[^"]+\.css)"/.exec(text)![1]!;
  assert.match((await holen(stil)).kopf.get("cache-control")!, /immutable/);
  assert.doesNotMatch(text, /(src|href)="https?:[^"]+\.(js|css|woff2?)"/);
});

test("Kleine Gemeinden, Länderlisten, Quellen und Manifest antworten", async () => {
  assert.match((await holen("/alpen")).text, /<title>Alpen heute/);
  assert.match((await holen("/staedte/nw")).text, /href="\/alpen"/);
  assert.match((await holen("/quellen")).text, /OpenStreetMap-Mitwirkende.*GeoNames/s);
  const manifest = JSON.parse((await holen("/manifest.webmanifest")).text) as { icons: { src: string }[] };
  for (const { src } of manifest.icons) assert.equal((await holen(src)).status, 200);
});
