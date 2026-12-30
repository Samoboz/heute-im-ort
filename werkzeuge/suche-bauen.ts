import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { abstandKm } from "../src/geo.ts";
import type { Stadt } from "../src/modell.ts";

const lesen = (pfad: string) => readFileSync(new URL(pfad, import.meta.url), "utf8");
const staedte = JSON.parse(lesen("../daten/staedte.json")) as Stadt[];
const nachAgs = new Map(staedte.map((s, i) => [s.ags, i]));
const klein = (name: string) => name.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();
const NEBENSACHE = /^(siedlung|haus|hof|gut|gewerbe|industrie|bahnhof|flugplatz|kaserne)\b|gewerbegebiet|industriegebiet/i;

interface Teil {
  name: string;
  stadt: number;
  einwohner: number;
  lat: number;
  lon: number;
}
const teile = new Map<string, Teil>();
for (const zeile of lesen("./roh/geonames/orte.txt").split("\n")) {
  const f = zeile.split("\t");
  const stadt = nachAgs.get(f[13] ?? "");
  if (f[6] !== "P" || f[7] === "PPLQ" || f[7] === "PPLH" || stadt === undefined || NEBENSACHE.test(f[1]!)) continue;
  const teil = { name: f[1]!, stadt, einwohner: Number(f[14]), lat: Number(f[4]), lon: Number(f[5]) };
  const schluessel = `${klein(teil.name)}|${stadt}`;
  if ((teile.get(schluessel)?.einwohner ?? -1) < teil.einwohner) teile.set(schluessel, teil);
}
const ortsteile = [...teile.values()].filter((t) => klein(t.name) !== klein(staedte[t.stadt]!.name)).sort((a, b) => b.einwohner - a.einwohner);

const nachName = new Map<string, number[]>();
const merken = (name: string, stadt: number) => nachName.set(klein(name), [...(nachName.get(klein(name)) ?? []), stadt]);
staedte.forEach((s, i) => merken(s.name, i));
for (const t of teile.values()) merken(t.name, t.stadt);
const imKreis = Map.groupBy(staedte.keys(), (i) => staedte[i]!.ags.slice(0, 5));

const plz = new Map<string, Set<number>>();
let geraten = 0;
for (const zeile of lesen("./roh/geonames/plz.txt").split("\n")) {
  const f = zeile.split("\t");
  const [nummer, ort, kreis] = [f[1], f[2], f[8]];
  if (!nummer || !ort || !/^\d{5}$/.test(nummer)) continue;
  const punkt: [number, number] = [Number(f[10]), Number(f[9])];
  const naechste = (liste: number[]) => liste.reduce((a, b) => (abstandKm(punkt, [staedte[a]!.lon, staedte[a]!.lat]) <= abstandKm(punkt, [staedte[b]!.lon, staedte[b]!.lat]) ? a : b));
  const gleich = (nachName.get(klein(ort)) ?? []).filter((i) => !kreis || staedte[i]!.ags.startsWith(kreis));
  const kandidaten = gleich.length ? gleich : (imKreis.get(kreis ?? "") ?? []);
  if (!gleich.length) geraten++;
  if (!kandidaten.length) continue;
  const stadt = naechste(kandidaten);
  if (!gleich.length && abstandKm(punkt, [staedte[stadt]!.lon, staedte[stadt]!.lat]) > 12) continue;
  plz.set(nummer, (plz.get(nummer) ?? new Set()).add(stadt));
}

const vorlaeufig = new URL("../daten/suche.json.neu", import.meta.url);
writeFileSync(
  vorlaeufig,
  JSON.stringify({
    ortsteile: ortsteile.map((t) => [t.name, staedte[t.stadt]!.id]),
    plz: [...plz].sort(([a], [b]) => a.localeCompare(b)).map(([nummer, orte]) => [nummer, ...[...orte].sort((a, b) => staedte[b]!.einwohner - staedte[a]!.einwohner).map((i) => staedte[i]!.id)]),
  }),
);
renameSync(vorlaeufig, new URL("../daten/suche.json", import.meta.url));
console.log(`${ortsteile.length} Ortsteile, ${plz.size} Postleitzahlen, ${geraten} Einträge nur über die Lage zugeordnet`);
for (const n of ["47495", "47228", "46519", "82467"]) console.log(n, [...(plz.get(n) ?? [])].map((i) => staedte[i]!.name).join(", "));
