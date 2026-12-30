import { readFileSync, writeFileSync } from "node:fs";
import type { Stamm } from "./stamm.ts";

const LAND: Record<string, string> = { "01": "SH", "02": "HH", "03": "NI", "04": "HB", "05": "NW", "06": "HE", "07": "RP", "08": "BW", "09": "BY", "10": "SL", "11": "BE", "12": "BB", "13": "MV", "14": "SN", "15": "ST", "16": "TH" };
const roh = (name: string) => new URL(`./roh/${name}`, import.meta.url);

type Zeile = Record<string, { value: string } | undefined>;

async function fragen(abfrage: string): Promise<Zeile[]> {
  for (let versuch = 0; versuch < 5; versuch++) {
    const antwort = await fetch("https://query.wikidata.org/sparql", {
      method: "POST",
      headers: { "user-agent": "city-overview/1.0", accept: "application/sparql-results+json", "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ query: abfrage }),
      signal: AbortSignal.timeout(60000),
    }).catch(() => null);
    if (antwort?.ok) return ((await antwort.json()) as { results: { bindings: Zeile[] } }).results.bindings;
    await new Promise((fertig) => setTimeout(fertig, 3000 * (versuch + 1)));
  }
  throw new Error("Wikidata antwortet nicht");
}

const amtlich = new Map<string, { name: string; lat: number; lon: number; einwohner: number }>();
for (const zeile of readFileSync(roh("geonames/orte.txt"), "utf8").split("\n")) {
  const f = zeile.split("\t");
  if (f[7] === "ADM4" && /^\d{8}$/.test(f[13] ?? "")) amtlich.set(f[13]!, { name: f[1]!, lat: Number(f[4]), lon: Number(f[5]), einwohner: Number(f[14]) });
}

const auftraege = Object.keys(LAND).flatMap((l) => (["07", "01", "09", "08", "03"].includes(l) ? ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((z) => l + z) : [l]));
const zeilen: Zeile[] = [];
async function arbeiten(): Promise<void> {
  for (let vorsilbe = auftraege.shift(); vorsilbe; vorsilbe = auftraege.shift())
    zeilen.push(
      ...(await fragen(`SELECT ?s ?ags ?sLabel ?coord ?einw ?web ?kreisLabel ?kreisWeb WHERE {
 ?s wdt:P439 ?ags . FILTER(STRSTARTS(?ags, "${vorsilbe}")) FILTER NOT EXISTS { ?s wdt:P576 ?ende }
 OPTIONAL { ?s wdt:P625 ?coord } OPTIONAL { ?s wdt:P1082 ?einw } OPTIONAL { ?s wdt:P856 ?web }
 OPTIONAL { ?s wdt:P131 ?kreis . ?kreis wdt:P440 ?ks . FILTER NOT EXISTS { ?kreis wdt:P576 ?e } OPTIONAL { ?kreis wdt:P856 ?kreisWeb } }
 SERVICE wikibase:label { bd:serviceParam wikibase:language "de,mul,en". } }`)),
    );
}
await Promise.all([arbeiten(), arbeiten(), arbeiten()]);

const staedte = new Set((JSON.parse(readFileSync(roh("stamm.json"), "utf8")) as Stamm[]).map((s) => s.ags));
const gefunden = new Map<string, Stamm>();
for (const z of zeilen) {
  const ags = z.ags!.value;
  const amt = amtlich.get(ags);
  if (!amt || staedte.has(ags)) continue;
  const vorhanden = gefunden.get(ags);
  if (vorhanden) {
    vorhanden.kreis ??= z.kreisLabel?.value ?? null;
    vorhanden.kreisWeb ??= z.kreisWeb?.value ?? null;
    vorhanden.web ??= z.web?.value ?? null;
    continue;
  }
  const [lon, lat] = z.coord?.value.match(/[-\d.]+/g)?.map(Number) ?? [amt.lon, amt.lat];
  const label = z.sLabel?.value ?? amt.name;
  gefunden.set(ags, {
    id: z.s!.value.split("/").pop()!,
    name: /^Q\d+$/.test(label) ? amt.name : label,
    land: LAND[ags.slice(0, 2)]!,
    ags,
    lat: lat!,
    lon: lon!,
    einwohner: Number(z.einw?.value ?? amt.einwohner),
    web: z.web?.value ?? null,
    kreis: z.kreisLabel?.value ?? null,
    kreisWeb: z.kreisWeb?.value ?? null,
  });
}
const namen = new Set((JSON.parse(readFileSync(roh("stamm.json"), "utf8")) as Stamm[]).map((s) => `${s.land}${s.name}`));
const fehlend = [...amtlich].filter(([ags, a]) => !gefunden.has(ags) && !staedte.has(ags) && !namen.has(`${LAND[ags.slice(0, 2)]}${a.name}`));
for (const [ags, a] of fehlend) gefunden.set(ags, { id: `ags${ags}`, name: a.name.replace(/, Flecken$/, ""), land: LAND[ags.slice(0, 2)]!, ags, lat: a.lat, lon: a.lon, einwohner: a.einwohner, web: null, kreis: null, kreisWeb: null });
const gemeinden = [...gefunden.values()].sort((a, b) => a.ags.localeCompare(b.ags));
writeFileSync(roh("gemeinden.json"), JSON.stringify(gemeinden));
console.log(`${gemeinden.length} Gemeinden, ohne Webseite ${gemeinden.filter((g) => !g.web).length}, ohne Kreis ${gemeinden.filter((g) => !g.kreis).length}, ohne Einwohner ${gemeinden.filter((g) => !g.einwohner).length}`);
console.log(`Nur im Ortsverzeichnis, von dort übernommen: ${fehlend.length}`, fehlend.slice(0, 25).map(([ags, a]) => `${a.name} ${ags}`).join(", "));
console.log(`Städte ohne amtlichen Eintrag: ${[...staedte].filter((ags) => !amtlich.has(ags)).length}`);
