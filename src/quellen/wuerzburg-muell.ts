import { abrufen, nurText } from "../abruf.ts";
import type { Abholung } from "../modell.ts";
import { berlinDatum } from "../zeit.ts";

export type Abfuhrplan = Record<string, Abholung[]>;

export const wuerzburgMuellHolen = async (jetzt: Date) =>
  wuerzburgMuellLesen(await abrufen("https://wuerzburg.opendatasoft.com/api/v2/catalog/datasets/abfallkalender-wuerzburg/exports/json"), jetzt);

export function wuerzburgMuellLesen(text: string, jetzt: Date): Abfuhrplan {
  const heute = berlinDatum(jetzt);
  const liste = JSON.parse(text) as { titel: string; start: string; stadtteil_name: string }[];
  if (!Array.isArray(liste) || !liste[0]?.stadtteil_name) throw new Error("Unbekannter Aufbau des Würzburger Abfallkalenders");
  const plan: Abfuhrplan = {};
  for (const e of [...liste].sort((a, b) => a.start.localeCompare(b.start) || a.stadtteil_name.localeCompare(b.stadtteil_name, "de"))) {
    const gebiet = nurText(e.stadtteil_name).replace("aussen", "außen");
    const termin = { datum: e.start.slice(0, 10), titel: nurText(e.titel) };
    if (!gebiet || termin.datum < heute || !/^\d{4}-\d{2}-\d{2}$/.test(termin.datum)) continue;
    const bisher = (plan[gebiet] ??= []);
    if (!bisher.some((t) => t.datum === termin.datum && t.titel === termin.titel)) bisher.push(termin);
  }
  return plan;
}
