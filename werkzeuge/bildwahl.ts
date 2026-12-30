import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { Stadtbild } from "../src/modell.ts";

const roh = (name: string) => new URL(`./roh/${name}`, import.meta.url);
const lesen = <T>(name: string): T => JSON.parse(readFileSync(roh(name), "utf8")) as T;

export interface Bildinfo {
  w: number;
  h: number;
  mime: string;
  url: string;
  seite: string;
  meta: Record<string, string>;
}

export interface Ergebnis {
  datei?: string;
  breite: number;
  hoehe: number;
  freigestellt: boolean;
  mitte: number;
  nacht: boolean;
  grau: boolean;
  rest?: number;
  himmel?: number;
  vorn?: number;
  fehler?: string;
}

interface Kandidat {
  bild: string;
  motiv: string;
  hand?: boolean;
}

const NEBENSACHE = /bahnhof|\bhbf\b|\bbf\b|\bbhf\b|haltepunkt|haltestelle|sbahn|train ?station|s-bahn|u-bahn|autobahn|kraftwerk|klinik|krankenhaus|stadion|arena|gymnasium|gesamtschule|justizvollzug|deponie/i;
const LUFTBILD = /luftbild|luftaufnahme|aus der luft|ausderluft|aerial|\bdji\b|drohne/i;
const HOECHSTENS = 5;
const HOECHSTENS_REST = 0.1;
const kandidaten = lesen<Record<string, Kandidat[]>>("kandidaten.json");
const stamm = lesen<{ id: string; name: string; einwohner: number; bild: string | null }[]>("stamm.json");
export const infos = lesen<Record<string, Bildinfo>>("bildinfo.json");
const gesperrt = existsSync(roh("gesperrt.json")) ? new Set(lesen<string[]>("gesperrt.json")) : new Set<string>();

export const kurzname = (bild: string) => createHash("sha1").update(bild).digest("hex").slice(0, 12);
export const fotopfad = (bild: string) => roh(`fotos/${kurzname(bild)}.jpg`);
export const ladebreite = (i: Bildinfo) => [1920, 1280, 960].find((b) => i.w > b) ?? 0;

const brauchbar = (bild: string) => !gesperrt.has(bild) && infos[bild]?.mime === "image/jpeg" && ladebreite(infos[bild]) > 0;

export const wahl = [...stamm]
  .sort((a, b) => b.einwohner - a.einwohner)
  .map((s) => {
    const eigene = kandidaten[s.id] ?? [];
    const weitere = eigene.filter((k) => !k.hand);
    const ansicht = s.bild ? [{ bild: s.bild, motiv: `Ansicht von ${s.name}` }] : [];
    const luft = LUFTBILD.test(s.bild ?? "");
    const alle: Kandidat[] = [...eigene.filter((k) => k.hand), ...(luft ? [] : ansicht), ...weitere, ...(luft ? ansicht : [])];
    const einmalig = alle.filter((k, i) => brauchbar(k.bild) && alle.findIndex((x) => x.bild === k.bild) === i);
    const haupt = einmalig.filter((k) => k.hand || !NEBENSACHE.test(`${k.motiv} ${k.bild}`));
    return { id: s.id, name: s.name, kandidaten: (haupt.length ? haupt : einmalig).slice(0, HOECHSTENS) };
  });

export function ergebnisseLesen(): Record<string, Ergebnis> {
  const namen = readdirSync(roh(".")).filter((n) => /^ergebnis-\w+\.json$/.test(n));
  return Object.assign({}, ...namen.map((n) => lesen(n)));
}

const erlaubt = existsSync(roh("erlaubt.json")) ? new Set(lesen<string[]>("erlaubt.json")) : new Set<string>();
const beiNacht = (e: Ergebnis) => e.nacht || ((e.himmel ?? 1) < 0.46 && (e.vorn ?? 1) < 0.3);
const gut = (bild: string, e: Ergebnis | undefined) => Boolean(e?.datei && (erlaubt.has(bild) || (e.freigestellt && !e.grau && !beiNacht(e) && (e.rest ?? 0) <= HOECHSTENS_REST)));

export function naechsteBilder(ergebnisse: Record<string, Ergebnis>, uebersprungen: Set<string>): string[] {
  return wahl.flatMap(({ kandidaten: liste }) => {
    const erstesGutes = liste.findIndex((k) => gut(k.bild, ergebnisse[k.bild]));
    const davor = erstesGutes < 0 ? liste : liste.slice(0, erstesGutes);
    const offen = davor.find((k) => !ergebnisse[k.bild] && !uebersprungen.has(k.bild));
    return offen ? [offen.bild] : [];
  });
}

const text = (h: string | undefined) =>
  (h ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function stadtbild(liste: Kandidat[], ergebnisse: Record<string, Ergebnis>): Stadtbild | null {
  const da = liste.filter((k) => ergebnisse[k.bild]?.datei && !ergebnisse[k.bild]!.grau);
  const amTag = da.filter((k) => !beiNacht(ergebnisse[k.bild]!));
  const nachRest = amTag.filter((k) => ergebnisse[k.bild]!.freigestellt).sort((a, b) => (ergebnisse[a.bild]!.rest ?? 0) - (ergebnisse[b.bild]!.rest ?? 0));
  const treffer = da.find((k) => gut(k.bild, ergebnisse[k.bild])) ?? nachRest.find((k) => (ergebnisse[k.bild]!.rest ?? 0) < 0.2) ?? amTag.find((k) => !ergebnisse[k.bild]!.freigestellt) ?? nachRest[0] ?? da[0];
  if (!treffer) return null;
  const e = ergebnisse[treffer.bild]!;
  const { meta, seite } = infos[treffer.bild]!;
  const autor = text(meta.Artist).replace(/^User:/, "").replace(/ ?\(mehr Fotos\)/, "").slice(0, 90);
  return {
    datei: e.datei!,
    breite: e.breite,
    hoehe: e.hoehe,
    freigestellt: e.freigestellt,
    mitte: e.freigestellt ? e.mitte : 0.5,
    motiv: treffer.motiv,
    autor: autor || text(meta.Credit).slice(0, 90) || "unbekannt",
    lizenz: text(meta.LicenseShortName) || "Public domain",
    lizenzUrl: meta.LicenseUrl?.replace(/^http:/, "https:") ?? null,
    seite,
  };
}
