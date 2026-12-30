import { readFileSync, writeFileSync } from "node:fs";
import { angabenErgaenzen } from "./bildangaben.ts";

interface Kandidat {
  bild: string;
  motiv: string;
  hand?: boolean;
}

const roh = (name: string) => new URL(`./roh/${name}`, import.meta.url);
const lesen = <T>(name: string): T => JSON.parse(readFileSync(roh(name), "utf8")) as T;
const stamm = lesen<{ id: string; name: string; einwohner: number }[]>("stamm.json").sort((a, b) => b.einwohner - a.einwohner);
const kandidaten = lesen<Record<string, Kandidat[]>>("kandidaten.json");
const auswahl = lesen<Record<string, { motiv: string; bilder: string[] }>>("handbilder.json");

for (const [name, { motiv, bilder }] of Object.entries(auswahl)) {
  const stadt = stamm.find((s) => s.name === name);
  if (!stadt) {
    console.log("Stadt nicht gefunden:", name);
    continue;
  }
  const uebrige = (kandidaten[stadt.id] ?? []).filter((k) => !k.hand && !bilder.includes(k.bild));
  kandidaten[stadt.id] = [...bilder.map((bild) => ({ bild, motiv, hand: true })), ...uebrige];
}
writeFileSync(roh("kandidaten.json"), JSON.stringify(kandidaten));
const fehlend = await angabenErgaenzen(Object.values(auswahl).flatMap((a) => a.bilder));
console.log(Object.keys(auswahl).length, "Städte mit Handauswahl", fehlend.length ? `, bei Commons nicht gefunden: ${fehlend.join(" ; ")}` : "");
