import { existsSync, readFileSync, statSync } from "node:fs";
import Zeitregel from "opening_hours";
import { abstandKm } from "./geo.ts";
import { LAENDER } from "./laender.ts";
import type { Ortsart, Stadt } from "./modell.ts";
import { berlinDatum } from "./zeit.ts";

export type Zeile = [art: Ortsart, name: string, lat: number, lon: number, zeiten: string, strasse: string, web: string, stadt: string];

export interface Oeffnung {
  name: string;
  strasse: string;
  web: string;
  km: number;
  stadt: string;
  offen: boolean;
  bis: Date | null;
  ab: Date | null;
  unklar: boolean;
}

const PFAD = new URL("../daten/oeffnungszeiten.json", import.meta.url);
const PRUEFEN_ALLE = 60000;
const FELDGROESSE = 0.1;
const HOECHSTENS_GEPRUEFT = 30;
const REGELN_GEMERKT = 20000;
const SCHLUSS_BINNEN = 36 * 3600000;
const OEFFNET_BINNEN = 15 * 86400000;

process.env.TZ = "Europe/Berlin";

let bestand: { stand: string; felder: Map<string, Zeile[]> } = { stand: "", felder: new Map() };
let geaendert = -1;
let geprueft = 0;

const feld = (lat: number, lon: number, hoch = 0, rechts = 0) => `${Math.floor(lat / FELDGROESSE) + hoch}|${Math.floor(lon / FELDGROESSE) + rechts}`;

function laden() {
  if (Date.now() - geprueft < PRUEFEN_ALLE) return bestand;
  geprueft = Date.now();
  if (!existsSync(PFAD)) return bestand;
  const stand = statSync(PFAD).mtimeMs;
  if (stand === geaendert) return bestand;
  geaendert = stand;
  const datei = JSON.parse(readFileSync(PFAD, "utf8")) as { stand: string; orte: Zeile[] };
  return bestandSetzen(datei.stand, datei.orte);
}

const sindMarktzeiten = ([art, , , , zeiten]: Zeile) => art !== "markt" || (/\d:\d{2}/.test(zeiten) && !/\b(00|24):00\b/.test(zeiten));

export function bestandSetzen(stand: string, orte: Zeile[]) {
  geprueft = Date.now();
  return (bestand = { stand, felder: Map.groupBy(orte.filter(sindMarktzeiten), ([art, , lat, lon]) => `${art}|${feld(lat, lon)}`) });
}

export const oeffnungszeitenStand = () => laden().stand;

const regeln = new Map<string, Zeitregel | null>();

function regel(zeiten: string, land: string): Zeitregel | null {
  const schluessel = `${land}|${zeiten}`;
  const bekannt = regeln.get(schluessel);
  if (bekannt !== undefined) return bekannt;
  if (regeln.size >= REGELN_GEMERKT) regeln.clear();
  let neu: Zeitregel | null = null;
  try {
    neu = new Zeitregel(zeiten, { lat: "51", lon: "10", address: { country_code: "de", state: LAENDER[land]! } });
  } catch {
    neu = null;
  }
  regeln.set(schluessel, neu);
  return neu;
}

export const istFeiertag = (wann: Date, land: string): boolean => regel("PH 00:00-24:00", land)!.getState(wann);

export const naechsterMorgen = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

type Stand = Pick<Oeffnung, "offen" | "bis" | "ab" | "unklar">;

export const schliessenFrueher = (tag: string) => /-12-(24|31)$/.test(tag);
const feiertagsZu = (zeiten: string) => /\bPH\b[^;]*\b(off|closed)\b/.test(zeiten);
const kenntFeiertag = (zeiten: string) => /\bPH\b|24\/7/.test(zeiten);
const nurPauschalSonntags = (zeiten: string) => !/\bPH\b|24\/7/.test(zeiten) && !/\bSu\b/.test(zeiten.replaceAll("Mo-Su", ""));

const nenntTag = (zeiten: string, tag: string) => new RegExp(`\\b${tag.slice(5, 7) === "01" ? "Jan" : "Dec"}\\b[^;]*\\b${tag.slice(8)}\\b`).test(zeiten);
const istFesttag = (tag: string) => /-(12-2[56]|01-01)$/.test(tag);

const oeffnetAn = (r: Zeitregel, tagesbeginn: Date) => r.getState(tagesbeginn) || r.getNextChange(tagesbeginn, naechsterMorgen(tagesbeginn)) !== undefined;
const kommenderSonntag = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 - d.getDay());

function zeitenUnklar(r: Zeitregel, zeiten: string, land: string, jetzt: Date): boolean {
  const tag = berlinDatum(jetzt);
  if (schliessenFrueher(tag) && !/24\/7/.test(zeiten) && !nenntTag(zeiten, tag)) return true;
  return istFeiertag(jetzt, land) && !kenntFeiertag(zeiten) && oeffnetAn(r, kommenderSonntag(jetzt));
}

export function oeffnung(zeiten: string, land: string, jetzt: Date, sonntagsMeistZu = false): Stand | null {
  const r = regel(zeiten, land);
  if (!r) return null;
  try {
    return standBerechnen(r, zeiten, land, jetzt, sonntagsMeistZu);
  } catch {
    regeln.set(`${land}|${zeiten}`, null);
    return null;
  }
}

function standBerechnen(r: Zeitregel, zeiten: string, land: string, jetzt: Date, sonntagsMeistZu: boolean): Stand | null {
  const heute = berlinDatum(jetzt);
  const amFeiertagZu = (d: Date) => (!kenntFeiertag(zeiten) || feiertagsZu(zeiten)) && istFeiertag(d, land);
  const fraglich = (d: Date) => sonntagsMeistZu && ((d.getDay() === 0 && nurPauschalSonntags(zeiten)) || (istFesttag(berlinDatum(d)) && !/24\/7/.test(zeiten) && !nenntTag(zeiten, berlinDatum(d))));
  const ruht = (d: Date) => amFeiertagZu(d) || (fraglich(d) && berlinDatum(d) !== heute);
  const tagesbeginn = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
  const unklar = zeitenUnklar(r, zeiten, land, jetzt) || (!amFeiertagZu(jetzt) && fraglich(jetzt) && oeffnetAn(r, tagesbeginn));
  if (r.getState(jetzt) && !ruht(jetzt)) {
    return { offen: true, bis: r.getNextChange(jetzt, new Date(jetzt.getTime() + SCHLUSS_BINNEN)) ?? null, ab: null, unklar };
  }
  const grenze = new Date(jetzt.getTime() + OEFFNET_BINNEN);
  let t = jetzt;
  for (let schritt = 0; schritt < 40 && t < grenze; schritt++) {
    if (ruht(t)) t = naechsterMorgen(t);
    else if (r.getState(t)) return { offen: false, bis: null, ab: t, unklar };
    else {
      const wechsel = r.getNextChange(t, grenze);
      if (!wechsel) break;
      t = wechsel;
    }
  }
  return null;
}

export function orteBei(stadt: Stadt, art: Ortsart, umkreisKm: number): { zeile: Zeile; km: number }[] {
  const { felder } = laden();
  const weite = Math.ceil(umkreisKm / 7);
  const nah: { zeile: Zeile; km: number }[] = [];
  for (let y = -weite; y <= weite; y++)
    for (let x = -weite; x <= weite; x++)
      for (const zeile of felder.get(`${art}|${feld(stadt.lat, stadt.lon, y, x)}`) ?? []) {
        const km = abstandKm([stadt.lon, stadt.lat], [zeile[3], zeile[2]]);
        if (km <= umkreisKm) nah.push({ zeile, km });
      }
  return nah.sort((a, b) => Number(b.zeile[7] === stadt.id) - Number(a.zeile[7] === stadt.id) || a.km - b.km);
}

export function oeffnungenBei(stadt: Stadt, art: Ortsart, umkreisKm: number, jetzt: Date): Oeffnung[] {
  return orteBei(stadt, art, umkreisKm)
    .slice(0, HOECHSTENS_GEPRUEFT)
    .flatMap(({ zeile: [, name, , , zeiten, strasse, web, ort], km }) => {
      const stand = oeffnung(zeiten, stadt.land, jetzt, art === "supermarkt");
      return stand ? [{ name: name.split(";")[0]!.trim(), strasse, web, km, stadt: ort, ...stand }] : [];
    });
}
