import { readFileSync, writeFileSync } from "node:fs";
import { abrufen } from "../src/abruf.ts";
import { abstandKm } from "../src/geo.ts";
import type { Punkt } from "../src/modell.ts";
import type { Stamm } from "./stamm.ts";

const BASIS = "https://verkehr.autobahn.de/o/autobahn";
const DIENSTE = ["parking_lorry", "electric_charging_station", "roadworks", "closure"];
const NAHE_KM = 22;
const lesen = (name: string) => JSON.parse(readFileSync(new URL(`./roh/${name}`, import.meta.url), "utf8")) as Stamm[];
const stamm = [...lesen("stamm.json"), ...lesen("gemeinden.json")];
const strassen = (JSON.parse(await abrufen(`${BASIS}/`)) as { roads: string[] }).roads.map((s) => s.trim());
const punkte = new Map<string, Punkt[]>(strassen.map((s) => [s, []]));
const auftraege = strassen.flatMap((s) => DIENSTE.map((d) => [s, d] as const));

async function arbeiten(): Promise<void> {
  for (let a = auftraege.shift(); a; a = auftraege.shift()) {
    const [strasse, dienst] = a;
    try {
      const antwort = JSON.parse(await abrufen(`${BASIS}/${strasse}/services/${dienst}`)) as Record<string, { coordinate?: { lat: string; long: string }; geometry?: { type: string; coordinates: Punkt[] } }[]>;
      for (const e of Object.values(antwort).flat()) {
        if (e.coordinate) punkte.get(strasse)!.push([Number(e.coordinate.long), Number(e.coordinate.lat)]);
        if (e.geometry?.type === "LineString") punkte.get(strasse)!.push(...e.geometry.coordinates.filter((_, i) => i % 25 === 0));
      }
    } catch (fehler) {
      console.log(strasse, dienst, String(fehler));
    }
  }
}

await Promise.all(Array.from({ length: 6 }, arbeiten));
const ergebnis: Record<string, string[]> = {};
for (const s of stamm) {
  const naehe = [...punkte].map(([strasse, p]) => [strasse, p.reduce((kleinster, q) => Math.min(kleinster, abstandKm([s.lon, s.lat], q)), Infinity)] as const);
  ergebnis[s.id] = naehe.filter(([, km]) => km <= NAHE_KM).sort((a, b) => a[1] - b[1]).map(([strasse]) => strasse);
}
writeFileSync(new URL("./roh/autobahnen.json", import.meta.url), JSON.stringify(ergebnis));
console.log("ohne Punkte:", [...punkte].filter(([, p]) => !p.length).map(([s]) => s).join(" "));
for (const name of ["Moers", "Wesel", "Frankfurt am Main", "Kleve", "Rheinberg", "Berlin", "Alpen", "Garmisch-Partenkirchen", "Flensburg"]) {
  const s = stamm.find((x) => x.name === name);
  if (s) console.log(name, ergebnis[s.id]!.join(" "));
}
const mengen = Object.values(ergebnis).map((l) => l.length);
console.log("ohne Autobahn", mengen.filter((n) => !n).length, "höchstens", Math.max(...mengen));
