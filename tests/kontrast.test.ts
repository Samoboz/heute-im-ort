import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Farbe, himmelsbild } from "../src/himmelsfarben.ts";

const leuchtdichte = (f: Farbe) => {
  const [r, g, b] = f.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Farbe;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const kontrast = (a: Farbe, b: Farbe) => {
  const [hell, dunkel] = [leuchtdichte(a), leuchtdichte(b)].sort((x, y) => y - x) as [number, number];
  return (hell + 0.05) / (dunkel + 0.05);
};
const farbe = (hex: string): Farbe => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Farbe;
const stil = readFileSync(new URL("../web/seite.css", import.meta.url), "utf8");
const paar = (name: string) => {
  const t = new RegExp(`--${name}:light-dark\\((#[0-9a-f]{6}),(#[0-9a-f]{6})\\)`).exec(stil)!;
  return [farbe(t[1]!), farbe(t[2]!)] as const;
};

test("Schrift im Himmel bleibt zu jeder Tageszeit und Bewölkung lesbar", () => {
  for (let hoehe = -25; hoehe <= 65; hoehe += 0.5)
    for (let wolken = 0; wolken <= 100; wolken += 10) {
      const h = himmelsbild(hoehe, wolken);
      const schrift = h.schrift === "hell" ? farbe("#ffffff") : farbe("#0d1b26");
      for (const grund of [h.oben, h.mitte, h.wolkeHell, h.wolkeDunkel]) {
        const k = kontrast(schrift, grund);
        assert.ok(k >= 4.5, `Sonnenhöhe ${hoehe}, Wolken ${wolken}: ${k.toFixed(2)}`);
      }
    }
});

test("Schriftfarben erreichen auf hellen und dunklen Flächen 4,5 zu 1", () => {
  for (const grund of ["flaeche", "papier"])
    for (const schrift of ["schrift", "leise", "blau", "rot"])
      for (const i of [0, 1]) {
        const k = kontrast(paar(schrift)[i], paar(grund)[i]);
        assert.ok(k >= 4.5, `${schrift} auf ${grund}, ${i ? "dunkel" : "hell"}: ${k.toFixed(2)}`);
      }
});
