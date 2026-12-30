import { readFileSync, statSync } from "node:fs";
import type { Stadt } from "./modell.ts";

const PFAD = new URL("../daten/staedte.json", import.meta.url);
const PRUEFEN_ALLE = 20000;

export interface Bestand {
  staedte: Stadt[];
  nachId: Map<string, Stadt>;
  suchliste: string;
}

let bestand: Bestand | null = null;
let geaendert = 0;
let geprueft = 0;

function laden(): Bestand {
  const staedte = JSON.parse(readFileSync(PFAD, "utf8")) as Stadt[];
  const zeilen = [...staedte]
    .sort((a, b) => b.einwohner - a.einwohner)
    .map((s) => [s.id, s.name, Number(s.lat.toFixed(3)), Number(s.lon.toFixed(3))]);
  return { staedte, nachId: new Map(staedte.map((s) => [s.id, s])), suchliste: JSON.stringify(zeilen) };
}

export function staedteLesen(): Bestand {
  if (bestand && Date.now() - geprueft < PRUEFEN_ALLE) return bestand;
  geprueft = Date.now();
  const stand = statSync(PFAD).mtimeMs;
  if (!bestand || stand !== geaendert) {
    bestand = laden();
    geaendert = stand;
  }
  return bestand;
}
