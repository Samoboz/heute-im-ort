import { naechsterAbstandKm } from "./geo.ts";
import type { Baustelle, Baustellenlieferung, Lage, Lieferung, OrtBaustelle, Punkt, QuellenName, Stadt, Veranstaltung, Wetter } from "./modell.ts";
import { autobahnHolen } from "./quellen/autobahn.ts";
import { kalenderHolen } from "./quellen/kalender.ts";
import { notfallHolen } from "./quellen/notfall.ts";
import { STADTBAUSTELLEN, STADTVERANSTALTUNGEN } from "./quellen/verzeichnis.ts";
import { warnungenHolen, wetterAb, wetterHolen } from "./quellen/wetter.ts";
import type { Frist, Speicher } from "./speicher.ts";

const MINUTE = 60000;
const STUNDE = 60 * MINUTE;
const TAG = 24 * STUNDE;
export const FRISTEN = {
  wetter: { frisch: 15 * MINUTE, verfall: 24 * STUNDE },
  warnungen: { frisch: 5 * MINUTE, verfall: STUNDE },
  baustellen: { frisch: 30 * MINUTE, verfall: 2 * TAG },
  veranstaltungen: { frisch: 6 * STUNDE, verfall: 7 * TAG },
  kalender: { frisch: TAG, verfall: 21 * TAG },
} satisfies Record<string, Frist>;

type Feld = keyof Lage;
const ALLE: Feld[] = ["wetter", "warnungen", "notfall", "baustellen", "veranstaltungen", "kalender"];
const LEER = { wert: null, stand: null, stoerung: false };

export const umkreisKm = (stadt: Stadt) => (stadt.einwohner > 1_500_000 ? 25 : stadt.einwohner > 500_000 ? 20 : 15);

export async function lageHolen(stadt: Stadt, speicher: Speicher, geduld: number, felder: Feld[] = ALLE): Promise<Lage> {
  const falls = <T extends Lieferung<unknown>>(feld: Feld, holen: () => Promise<T>, sonst: T): Promise<T> => (felder.includes(feld) ? holen() : Promise.resolve(sonst));
  const [wetter, warnungen, notfall, kalender, veranstaltungen, baustellen] = await Promise.all([
    falls("wetter", () => speicher.liefern(`wetter:${stadt.id}`, FRISTEN.wetter, geduld, (jetzt) => wetterHolen(stadt, jetzt)).then(aktuell), LEER),
    falls("warnungen", () => speicher.liefern(`warnungen:${stadt.id}`, FRISTEN.warnungen, geduld, () => warnungenHolen(stadt)), LEER),
    falls("notfall", () => speicher.liefern(`notfall:${stadt.ags.slice(0, 5)}`, FRISTEN.warnungen, geduld, () => notfallHolen(stadt.ags)), LEER),
    falls("kalender", () => speicher.liefern(`kalender:${stadt.land}`, FRISTEN.kalender, geduld, (jetzt) => kalenderHolen(stadt.land, jetzt)), LEER),
    falls("veranstaltungen", () => veranstaltungenHolen(stadt, speicher, geduld), LEER),
    falls("baustellen", () => baustellenHolen(stadt, speicher, geduld), { ...LEER, fehlend: [] }),
  ]);
  return { wetter, warnungen, notfall, kalender, veranstaltungen, baustellen };
}

function aktuell(l: Lieferung<Wetter>): Lieferung<Wetter> {
  if (!l.wert || !l.stand) return l;
  const wert = wetterAb(l.wert, l.stand, new Date());
  return wert ? { ...l, wert } : { ...LEER, stoerung: l.stoerung };
}

async function veranstaltungenHolen(stadt: Stadt, speicher: Speicher, geduld: number): Promise<Lieferung<Veranstaltung[]>> {
  const name = stadt.bereiche.veranstaltungen.daten.find((d) => STADTVERANSTALTUNGEN[d]);
  if (!name) return LEER;
  const lieferung = await speicher.liefern(`veranstaltungen:${name}`, FRISTEN.veranstaltungen, geduld, STADTVERANSTALTUNGEN[name]!.holen);
  const jetzt = Date.now();
  const kommt = (v: Veranstaltung) => Date.parse(v.ende ?? v.beginn) + (v.ende ? 0 : (v.ganztaegig ? 24 : 3) * STUNDE) > jetzt;
  return { ...lieferung, wert: lieferung.wert?.filter((v) => (!v.gemeinde || v.gemeinde === stadt.ags) && kommt(v)) ?? null };
}

async function baustellenHolen(stadt: Stadt, speicher: Speicher, geduld: number): Promise<Baustellenlieferung> {
  const eigene = stadt.bereiche.baustellen.daten.filter((d): d is QuellenName => Boolean(STADTBAUSTELLEN[d]));
  const teile = await Promise.all([
    ...eigene.map(async (d) => ({ name: stadt.name, ...(await speicher.liefern(`baustellen:${d}`, FRISTEN.baustellen, geduld, STADTBAUSTELLEN[d]!.holen)) })),
    ...stadt.autobahnen.map(async (a) => ({ name: a, ...(await speicher.liefern(`autobahn:${a}`, FRISTEN.baustellen, geduld, (jetzt) => autobahnHolen(a, jetzt))) })),
  ]);
  return vereinen(stadt, teile);
}

export function vereinen(stadt: Stadt, teile: (Lieferung<Baustelle[]> & { name: string })[]): Baustellenlieferung {
  if (!teile.length) return { wert: [], stand: null, stoerung: false, fehlend: [] };
  const stoerung = teile.some((t) => t.stoerung);
  const da = teile.filter((t) => t.wert !== null);
  const fehlend = teile.filter((t) => t.wert === null);
  if (!da.length || fehlend.some((t) => !t.stoerung)) return { wert: null, stand: null, stoerung: stoerung && !da.length && fehlend.every((t) => t.stoerung), fehlend: [] };
  return { wert: fuerStadt(stadt, da.flatMap((t) => t.wert!), new Date()), stand: da.map((t) => t.stand!).sort()[0]!, stoerung, fehlend: fehlend.map((t) => t.name) };
}

export function fuerStadt(stadt: Stadt, alle: Baustelle[], jetzt: Date): OrtBaustelle[] {
  const mitte: Punkt = [stadt.lon, stadt.lat];
  const grenze = umkreisKm(stadt);
  const rang = (b: Baustelle) => (b.geplant ? 3 : b.sperrung === "voll" ? 0 : b.sperrung === "keine" ? 2 : 1);
  return alle
    .filter((b) => !b.ende || new Date(b.ende) > jetzt)
    .map((b) => {
      const km = naechsterAbstandKm(mitte, b.linien);
      return { ...b, geplant: new Date(b.beginn) > jetzt, nummer: 0, km, naechster: b.linien.flat().find((p) => naechsterAbstandKm(mitte, [[p]]) === km)! };
    })
    .filter((b) => b.km <= grenze)
    .sort((a, b) => rang(a) - rang(b) || a.km - b.km)
    .map((b, i) => ({ ...b, nummer: i + 1 }));
}
