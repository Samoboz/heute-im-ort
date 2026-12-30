import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { LAENDER } from "../src/laender.ts";
import { staedteLesen } from "../src/staedte.ts";
import { suchen } from "../src/suche.ts";

const { staedte, nachId } = staedteLesen();

test("Alle Städte und Gemeinden sind da, mit eindeutigem Kurznamen in allen 16 Ländern", () => {
  assert.ok(staedte.filter((s) => s.stadtrecht).length >= 2057);
  assert.ok(staedte.length > 10700);
  assert.equal(nachId.size, staedte.length);
  assert.deepEqual([...new Set(staedte.map((s) => s.land))].sort(), Object.keys(LAENDER).sort());
  for (const s of staedte) {
    assert.match(s.id, /^[a-z0-9-]+$/);
    assert.ok(s.lon > 5.8 && s.lon < 15.1 && s.lat > 47.2 && s.lat < 55.06, s.name);
    assert.ok(!["web", "bilder", "karte", "api", "teil", "staedte", "quellen", "manifest.webmanifest"].includes(s.id), s.name);
  }
});

test("Jeder Link ist eine gültige Webadresse, fast jeder Ort hat mindestens einen Weg zur Quelle", () => {
  const ohne: string[] = [];
  for (const s of staedte) {
    const links = Object.values(s.bereiche).flatMap((b) => b.links);
    for (const l of links) assert.match(new URL(l.url).protocol, /^https?:$/);
    if (!links.length && !s.webseite && !s.kreisWebseite) ohne.push(s.name);
    assert.ok(!s.stadtrecht || !ohne.includes(s.name), `${s.name} ohne jeden Link`);
  }
  assert.ok(ohne.length < staedte.length / 100, `${ohne.length} Orte ohne jeden Link: ${ohne.slice(0, 9).join(", ")}`);
});

test("Jedes Foto liegt in zwei Größen vor und nennt Urheber und Lizenz", () => {
  for (const s of staedte) {
    if (!s.bild) continue;
    for (const name of [s.bild.datei, s.bild.datei.replace(".avif", "-klein.avif")]) assert.ok(existsSync(new URL(`../bilder/${name}`, import.meta.url)), `${s.name}: ${name}`);
    assert.ok(s.bild.autor && s.bild.lizenz && s.bild.seite.startsWith("https://commons.wikimedia.org/"), s.name);
  }
});

test("Suche: Umlaute, Umschreibung, Ortsteile, Gemeinden und Postleitzahlen", () => {
  const erster = (frage: string) => suchen(frage)[0]?.id;
  for (const frage of ["Köln", "koeln", "koln", "KÖLN "]) assert.equal(erster(frage), "koeln", frage);
  assert.equal(erster("frankfurt"), "frankfurt-am-main");
  assert.equal(erster("lintfort"), "kamp-lintfort");
  assert.equal(erster("alpen"), "alpen");
  assert.equal(erster("47495"), "rheinberg");
  assert.equal(erster("46519"), "alpen");
  assert.equal(erster("4749"), "rheinberg");
  assert.equal(erster("47495 Rheinberg"), "rheinberg");
  assert.equal(erster("Duisburg Homberg"), "duisburg");
  assert.ok(suchen("Meerbeck").some((t) => t.id === "moers" && t.zusatz.includes("Moers")));
  assert.equal(suchen("xyzxyz").length, 0);
  assert.equal(suchen("<script>").length, 0);
  assert.equal(suchen("").length, 8);
});
