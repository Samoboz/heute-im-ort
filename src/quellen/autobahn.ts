import { abrufen, nurText } from "../abruf.ts";
import type { Baustelle, Punkt } from "../modell.ts";
import { ausBerlin } from "../zeit.ts";
import { ausgeschrieben, verstaendlich } from "./klartext.ts";

interface Rohbaustelle {
  identifier: string;
  isBlocked: string;
  future: boolean;
  display_type: string;
  title: string;
  subtitle: string;
  startTimestamp?: string;
  coordinate: { lat: number; long: number };
  description: string[];
  geometry?: { type: string; coordinates: unknown };
}

const DATUM = /(\d{2})\.(\d{2})\.(\d{2})/;

export async function autobahnHolen(strasse: string, jetzt: Date): Promise<Baustelle[]> {
  const basis = `https://verkehr.autobahn.de/o/autobahn/${strasse}/services`;
  const [arbeiten, sperrungen] = await Promise.all([abrufen(`${basis}/roadworks`), abrufen(`${basis}/closure`)]);
  return autobahnLesen(arbeiten, sperrungen, strasse, jetzt);
}

export function autobahnLesen(arbeiten: string, sperrungen: string, strasse: string, jetzt: Date): Baustelle[] {
  const roh = [
    ...(JSON.parse(arbeiten) as { roadworks: Rohbaustelle[] }).roadworks,
    ...(JSON.parse(sperrungen) as { closure: Rohbaustelle[] }).closure,
  ];
  return zusammenfassen(roh.map((r) => alsBaustelle(r, strasse, jetzt)).filter((b) => !b.ende || new Date(b.ende) > jetzt));
}

function alsBaustelle(r: Rohbaustelle, strasse: string, jetzt: Date): Baustelle {
  const zeilen = r.description.map(nurText).filter(Boolean);
  const { beginn, ende } = zeitraum(zeilen, r.startTimestamp, jetzt);
  const linien = linienLesen(r);
  return {
    id: `autobahn-${r.identifier}`,
    bereich: "baustellen",
    ort: null,
    titel: projektname(zeilen.at(-1) ?? r.title, r.title),
    beginn,
    ende,
    ganztaegig: false,
    koordinaten: linien[0]![0]!,
    quelle: "autobahn",
    originallink: `https://verkehr.autobahn.de/o/autobahn/${strasse}/services/roadworks`,
    abgerufenAm: jetzt.toISOString(),
    strasse,
    abschnitt: abschnitt(r, zeilen),
    richtungen: r.subtitle.includes("->") ? [nurText(r.subtitle.split("->").at(-1))] : [],
    sperrung: sperrart(r),
    geplant: r.future || new Date(beginn) > jetzt,
    kurz: r.display_type === "SHORT_TERM_ROADWORKS",
    linien,
  };
}

function sperrart(r: Rohbaustelle): Baustelle["sperrung"] {
  if (r.display_type === "CLOSURE_ENTRY_EXIT") return "anschluss";
  return r.display_type === "CLOSURE" || r.isBlocked === "true" ? "voll" : "keine";
}

function abschnitt(r: Rohbaustelle, zeilen: string[]): string {
  if (r.title.includes(" | ")) return nurText(r.title.split(" | ").at(-1)).replace(" - ", " bis ");
  if (!r.subtitle.includes("->")) return ausgeschrieben(nurText(r.subtitle).replace(/\s*\(aus Richtung.*\)/, "").replace(/^(AS|AK|AD) /, "Anschluss "));
  const lage = zeilen.join(" ").match(/zwischen [\d.,]+ km (?:hinter|vor) (.+?) und [\d.,]+ km (?:hinter|vor) (.+?)(?= Länge|$)/);
  return lage ? ausgeschrieben(`${lage[1]} bis ${lage[2]}`) : "";
}

function projektname(zeile: string, titel: string): string {
  const name = verstaendlich(zeile);
  const [von, nach] = nurText(titel.split(" | ").at(-1)).split(" - ");
  const kurz = von && nach ? name.replace(new RegExp(`von ${[von, nach].map((o) => o.replace(/[^\\p{L}\\d ]/gu, ".")).join(" (nach|bis) ")}`, "iu"), "").trim() : name;
  return kurz || "Bauarbeiten";
}

function zeitraum(zeilen: string[], start: string | undefined, jetzt: Date): { beginn: string; ende: string | null } {
  const lies = (vorsilbe: string) => {
    const zeile = zeilen.find((z) => z.startsWith(vorsilbe));
    const t = zeile?.match(/(\d{2})\.(\d{2})\.(\d{2}) um (\d{2}):(\d{2})/);
    return t ? ausBerlin(2000 + +t[3]!, +t[2]!, +t[1]!, +t[4]!, +t[5]!).toISOString() : null;
  };
  const einsaetze = zeilen
    .filter((z) => /^\d{2}\.|zwischen dem|^Jeden/.test(z))
    .flatMap((z) => {
      const [von, bis] = [...z.matchAll(/(\d{2}):(\d{2})/g)];
      return [...z.matchAll(new RegExp(DATUM, "g"))].map((t) => ({
        von: ausBerlin(2000 + +t[3]!, +t[2]!, +t[1]!, +(von?.[1] ?? 0), +(von?.[2] ?? 0)).getTime(),
        bis: ausBerlin(2000 + +t[3]!, +t[2]!, +t[1]!, +(bis?.[1] ?? 23), +(bis?.[2] ?? 59)).getTime(),
      }));
    });
  const ersterEinsatz = einsaetze.length ? new Date(Math.min(...einsaetze.map((e) => e.von))).toISOString() : null;
  const letzterEinsatz = einsaetze.length ? new Date(Math.max(...einsaetze.map((e) => e.bis))).toISOString() : null;
  const beginn = lies("Beginn:") ?? ersterEinsatz ?? (start ? new Date(start).toISOString() : jetzt.toISOString());
  const ende = lies("Ende:") ?? letzterEinsatz;
  return { beginn, ende };
}

function linienLesen(r: Rohbaustelle): Punkt[][] {
  const g = r.geometry;
  if (g?.type === "LineString") return [g.coordinates as Punkt[]];
  if (g?.type === "MultiLineString") return g.coordinates as Punkt[][];
  return [[[Number(r.coordinate.long), Number(r.coordinate.lat)]]];
}

export function zusammenfassen(liste: Baustelle[]): Baustelle[] {
  const gruppen = new Map<string, Baustelle[]>();
  for (const b of liste) {
    const strecke = b.kurz ? b.abschnitt.split(" bis ").sort().join() : "";
    const schluessel = [b.strasse, b.titel.toLowerCase(), b.sperrung, b.geplant, strecke].join("|");
    gruppen.set(schluessel, [...(gruppen.get(schluessel) ?? []), b]);
  }
  return [...gruppen.values()].map((gruppe) => {
    const strecke = gruppe.find((b) => b.abschnitt.includes(" bis ")) ?? gruppe[0]!;
    const enden = gruppe.map((b) => b.ende);
    return {
      ...strecke,
      beginn: gruppe.map((b) => b.beginn).sort()[0]!,
      ende: enden.includes(null) ? null : (enden as string[]).sort().at(-1)!,
      richtungen: [...new Set(gruppe.flatMap((b) => b.richtungen))],
      linien: gruppe.flatMap((b) => b.linien),
    };
  });
}
