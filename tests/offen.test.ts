import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import { badHatSaison, ferienSatz, frueherSatz, oeffnungText } from "../src/ansicht/offen.ts";
import { Kartenlager } from "../src/kacheln.ts";
import { istFeiertag, oeffnung, orteBei } from "../src/oeffnungszeiten.ts";
import { staedteLesen } from "../src/staedte.ts";

const um = (zeit: string) => new Date(`${zeit}:00+01:00`);
const text = (zeiten: string, zeit: string, land = "NW") => {
  const o = oeffnung(zeiten, land, um(zeit));
  return o && oeffnungText(o, um(zeit));
};
const LADEN = "Mo-Fr 08:00-18:30; Sa 09:00-13:00";

test("Öffnungszeiten: offen, bald zu, Mittagspause, Wochenende", () => {
  assert.equal(text(LADEN, "2026-12-22T10:00"), "offen bis 18:30\u00a0Uhr");
  assert.equal(text(LADEN, "2026-12-22T18:00"), "schließt um 18:30\u00a0Uhr");
  assert.equal(text(LADEN, "2026-12-22T19:00"), "zu bis morgen, 8\u00a0Uhr");
  assert.equal(text(LADEN, "2027-01-09T14:00"), "zu bis Mo, 8\u00a0Uhr");
  assert.equal(text("Mo-Fr 08:00-13:00,15:00-18:00", "2026-12-22T14:00"), "zu bis 15\u00a0Uhr");
  assert.equal(text("24/7", "2026-12-22T14:00"), "durchgehend offen");
});

test("Feiertage gelten je Bundesland, auch wenn der Eintrag sie nicht erwähnt", () => {
  assert.equal(text(LADEN, "2026-12-25T10:00"), "zu bis Mo, 8\u00a0Uhr");
  assert.ok(istFeiertag(um("2027-01-06T10:00"), "BY"));
  assert.ok(!istFeiertag(um("2027-01-06T10:00"), "NW"));
  assert.equal(text(LADEN, "2027-01-06T10:00", "NW"), "offen bis 18:30\u00a0Uhr");
  assert.equal(text(LADEN, "2027-01-06T10:00", "BY"), "zu bis morgen, 8\u00a0Uhr");
  assert.equal(text("Mo-Fr 08:00-18:00; PH 10:00-12:00", "2026-12-25T10:30"), "offen bis 12\u00a0Uhr");
});

test("Unlesbare Zeiten erscheinen nicht", () => {
  assert.doesNotThrow(() => text("easter -2 days-easter +1 day off; Mo-Fr 08:00-12:00; Jan 01-easter -2 days: Sa 10:00-12:00", "2027-01-12T21:00"));
  assert.equal(text("nach Vereinbarung irgendwann", "2026-12-22T10:00"), null);
  assert.equal(text("off", "2026-12-22T10:00"), null);
});

test("Zeiten ohne jeden Wechsel blockieren den Server nicht", () => {
  const start = performance.now();
  for (const zeiten of ["Mo-Su,PH off", "Mo-Su,PH 00:00-24:00", "PH off", "Tu 17:00-18:00; Mo-We,Fr-Su,PH off"]) text(zeiten, "2026-12-22T10:00");
  assert.ok(performance.now() - start < 1500);
  assert.equal(text("Mo-Su,PH 00:00-24:00", "2026-12-22T10:00"), "durchgehend offen");
  assert.equal(text("Mo-Su,PH off", "2026-12-22T10:00"), null);
});

test("Heiligabend und Silvester: gewöhnliche Zeiten gelten nur, wenn sie dafür eingetragen sind", () => {
  assert.equal(text(LADEN, "2026-12-24T10:00"), "sonst bis 18:30\u00a0Uhr");
  assert.equal(text(LADEN, "2026-12-31T10:00"), "sonst bis 18:30\u00a0Uhr");
  assert.equal(text(`${LADEN}; Dec 24,31 08:00-14:00`, "2026-12-24T10:00"), "offen bis 14\u00a0Uhr");
  assert.equal(text("24/7", "2026-12-24T10:00"), "durchgehend offen");
  assert.equal(text(LADEN, "2026-12-24T07:00"), "zu bis 8\u00a0Uhr");
  assert.equal(text("Mo-Fr 08:00-13:00,15:00-18:00", "2026-12-24T14:00"), "heute unklar");
});

test("Heiligabend an einem Werktag nennt den Ladenschluss um 14 Uhr", () => {
  assert.equal(frueherSatz(um("2026-12-24T10:00")), "Geschäfte heute meist nur bis 14\u00a0Uhr.");
  assert.equal(frueherSatz(um("2026-12-24T16:00")), "Geschäfte haben meist seit 14\u00a0Uhr zu.");
  assert.equal(frueherSatz(um("2028-12-24T10:00")), "Viele schließen heute früher.");
  assert.equal(frueherSatz(um("2026-12-31T10:00")), "Viele schließen heute früher.");
});

test("Feiertag: Sonntagsbäcker ohne Feiertagsangabe sind unklar, nicht offen und nicht zu", () => {
  assert.equal(text("Mo-Sa 06:00-18:00; Su 08:00-11:00", "2026-12-25T09:00"), "heute unklar");
  assert.equal(text("Mo-Sa 06:00-18:00; Su off", "2026-12-25T09:00"), "zu bis Mo, 6\u00a0Uhr");
  assert.equal(text("Mo-Sa 06:00-18:00; Su,PH 08:00-11:00", "2026-12-25T09:00"), "offen bis 11\u00a0Uhr");
  assert.equal(text("24/7", "2026-12-25T09:00"), "durchgehend offen");
  assert.equal(text("06:00-18:00", "2026-12-25T09:00"), "heute unklar");
  assert.equal(text("Fr-Mo 08:00-17:00", "2026-12-25T09:00"), "heute unklar");
  assert.equal(text("Mo-Sa 06:00-18:00; Su 08:00-11:00", "2027-01-10T09:00"), "offen bis 11\u00a0Uhr");
});

test("Schulferien: laufend, letzter Tag und nächste", () => {
  const kalender = [
    { name: "Weihnachtsferien", beginn: "2026-12-23", ende: "2027-01-06", art: "ferien" as const },
    { name: "Osterferien", beginn: "2027-03-22", ende: "2027-04-03", art: "ferien" as const },
  ];
  assert.equal(ferienSatz(kalender, "2026-12-24", "NW"), "Schulferien in Nordrhein-Westfalen: Weihnachtsferien bis 6.\u00a0Januar.");
  assert.match(ferienSatz(kalender, "2027-01-06", "SL")!, /im Saarland: Weihnachtsferien, heute ist der letzte Tag/);
  assert.equal(ferienSatz(kalender, "2027-01-07", "NW"), "Nächste Schulferien in Nordrhein-Westfalen: Osterferien ab 22.\u00a0März.");
  assert.equal(ferienSatz([], "2027-01-07", "NW"), null);
});

test("Kartenspeicher bleibt unter seiner Grenze und fragt Bekanntes nicht neu an", async () => {
  const ordner = mkdtempSync(join(tmpdir(), "kacheln-"));
  const lager = new Kartenlager(ordner, 10);
  const abruf = mock.method(globalThis, "fetch", async () => new Response(new Uint8Array([1]), { headers: { "content-type": "image/png" } }));
  for (let x = 0; x < 25; x++) await lager.holen(12, x, 1);
  assert.ok(readdirSync(join(ordner, "12")).length <= 10);
  const vorher = abruf.mock.callCount();
  await lager.holen(12, 24, 1);
  assert.equal(abruf.mock.callCount(), vorher);
  assert.ok(existsSync(join(ordner, "12", "24-1.png")));
  abruf.mock.restore();
});

test("Freibäder erscheinen nur in der Badesaison", () => {
  assert.ok(!badHatSaison("enni.solimare Freibad", um("2026-12-24T12:00")));
  assert.ok(badHatSaison("enni.solimare Freibad", um("2027-07-01T12:00")));
  assert.ok(badHatSaison("Hallenbad Neudorf", um("2026-12-24T12:00")));
  assert.ok(badHatSaison("Hallen- und Freibad", um("2026-12-24T12:00")));
});

test("Umkreissuche überspringt kein Feld, auch nicht auf der Feldgrenze", () => {
  const garmisch = staedteLesen().nachId.get("garmisch-partenkirchen")!;
  assert.equal(orteBei(garmisch, "apotheke", 9)[0]!.zeile[7], "garmisch-partenkirchen");
});
