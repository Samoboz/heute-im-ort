import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Stadt } from "../src/modell.ts";

const GLEICHZEITIG = 60;
const ZEITLIMIT = 12000;
const KOPF = { "user-agent": "city-overview/1.0", accept: "text/html,*/*;q=0.8", "accept-language": "de" };
const ziel = new URL("./roh/tote-links.json", import.meta.url);
const staedte = JSON.parse(readFileSync(new URL("../daten/staedte.json", import.meta.url), "utf8")) as Stadt[];
const adressen = [...new Set(staedte.flatMap((s) => [...Object.values(s.bereiche).flatMap((b) => b.links.map((l) => l.url)), ...(s.webseite ? [s.webseite] : [])]))];
const ergebnis = new Map<string, "gut" | "tot" | "unklar">();

async function pruefen(url: string): Promise<"gut" | "tot" | "unklar"> {
  for (let versuch = 0; versuch < 2; versuch++) {
    try {
      const antwort = await fetch(url, { headers: KOPF, signal: AbortSignal.timeout(ZEITLIMIT) });
      if (antwort.status === 404 || antwort.status === 410) return "tot";
      if (!antwort.ok) return "unklar";
      const titel = /<title[^>]*>([^<]*)/i.exec((await antwort.text()).slice(0, 60000))?.[1] ?? "";
      return /\b404\b|nicht gefunden|not found/i.test(titel) ? "tot" : "gut";
    } catch (fehler) {
      const grund = String((fehler as { cause?: { code?: string } }).cause?.code ?? (fehler as Error).name);
      if (/ENOTFOUND|CERT|ERR_TLS|ECONNREFUSED/.test(grund) && versuch) return "tot";
      if (/Timeout/i.test(grund)) return "unklar";
    }
  }
  return "unklar";
}

const jeRechner = Map.groupBy(adressen, (u) => new URL(u).host);
const warteschlange = [...jeRechner.values()];
await Promise.all(
  Array.from({ length: GLEICHZEITIG }, async () => {
    for (let gruppe = warteschlange.pop(); gruppe; gruppe = warteschlange.pop()) for (const url of gruppe) ergebnis.set(url, await pruefen(url));
  }),
);
const mit = (art: string) => [...ergebnis].filter(([, e]) => e === art).map(([u]) => u);
const bisher = existsSync(ziel) ? (JSON.parse(readFileSync(ziel, "utf8")) as string[]) : [];
writeFileSync(ziel, JSON.stringify([...new Set([...bisher.filter((u) => ergebnis.get(u) !== "gut"), ...mit("tot")])], null, 1));
console.log(`${adressen.length} Adressen: ${mit("gut").length} gut, ${mit("tot").length} tot, ${mit("unklar").length} ohne klare Antwort`);
console.log("tot:", mit("tot").slice(0, 40).join("\n"));
