import { readFileSync, writeFileSync } from "node:fs";
import { angabenErgaenzen, holen } from "./bildangaben.ts";

const BLOCK = 40;
const JE_STADT = 4;
const TYPEN = "Q16970 Q23413 Q16560 Q751876 Q25550691 Q12518 Q82117 Q2977 Q163687 Q44613 Q12280 Q57821 Q839954 Q1440300 Q35112127 Q3947 Q879050 Q57831 Q811979 Q4989906 Q39715 Q38720 Q185113 Q1088552 Q120560 Q56242215 Q317557 Q274153 Q55488 Q1329623 Q2319498 Q543654 Q41176 Q108325 Q17715832 Q9259 Q1763828 Q4287745";
const roh = (name: string) => new URL(`./roh/${name}`, import.meta.url);
const lesen = <T>(name: string): T => JSON.parse(readFileSync(roh(name), "utf8")) as T;

type Zeile = Record<"s" | "b" | "l" | "n", { value: string } | undefined>;
const stamm = lesen<{ id: string; name: string }[]>("stamm.json");
const kandidaten = lesen<Record<string, { bild: string; motiv: string; hand?: boolean }[]>>("kandidaten.json");
const bloecke = Array.from({ length: Math.ceil(stamm.length / BLOCK) }, (_, i) => stamm.slice(i * BLOCK, (i + 1) * BLOCK));
let gefunden = 0;

async function abfragen(): Promise<void> {
  for (let block = bloecke.shift(); block; block = bloecke.shift()) {
    const frage = `SELECT ?s ?b ?l ?n WHERE { VALUES ?s { ${block.map((s) => `wd:${s.id}`).join(" ")} } ?i wdt:P131 ?s ; wdt:P18 ?b ; wdt:P31 ?t ; wikibase:sitelinks ?l . VALUES ?t { ${TYPEN.split(" ").map((t) => `wd:${t}`).join(" ")} } ?i rdfs:label ?n . FILTER(LANG(?n) = "de") FILTER(?l > 0) }`;
    const antwort = (await holen("https://query.wikidata.org/sparql", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/sparql-results+json" },
      body: `query=${encodeURIComponent(frage)}`,
    })) as { results: { bindings: Zeile[] } } | null;
    if (!antwort) {
      console.log("ohne Antwort ab", block[0]!.name);
      continue;
    }
    const zeilen = antwort.results.bindings.sort((a, b) => Number(b.l!.value) - Number(a.l!.value));
    for (const z of zeilen) {
      const bild = decodeURIComponent(z.b!.value.split("FilePath/")[1]!);
      const liste = (kandidaten[z.s!.value.split("/").at(-1)!] ??= []);
      if (!/\.jpe?g$/i.test(bild) || liste.some((k) => k.bild === bild) || liste.filter((k) => !k.hand).length >= JE_STADT) continue;
      liste.push({ bild, motiv: z.n!.value.replace(/ \(.*\)$/, "") });
      gefunden++;
    }
  }
}

await Promise.all([abfragen(), abfragen(), abfragen()]);
writeFileSync(roh("kandidaten.json"), JSON.stringify(kandidaten));
console.log(gefunden, "Bauwerke, Städte mit Ersatz:", Object.keys(kandidaten).length);
const fehlend = await angabenErgaenzen(Object.values(kandidaten).flat().map((k) => k.bild));
console.log(fehlend.length, "Bilder ohne Angaben");
