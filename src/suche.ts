import { readFileSync } from "node:fs";
import { LAENDER } from "./laender.ts";
import type { Stadt } from "./modell.ts";
import { staedteLesen } from "./staedte.ts";

export interface Treffer {
  id: string;
  name: string;
  zusatz: string;
}

interface Eintrag {
  stadt: Stadt;
  name: string;
  ortsteil: boolean;
  lang: string;
  kurz: string;
}

interface Verzeichnis {
  staedte: Stadt[];
  eintraege: Eintrag[];
  plz: [nummer: string, orte: Stadt[]][];
}

const HOECHSTENS = 8;
const KEIN_TREFFER = 9;
const ORTSTEIL_NACHRANG = 3;
const zeichen = (t: string) => t.replace(/[^\p{L}\d]+/gu, " ").trim();
const lang = (t: string) => zeichen(t.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss"));
const kurz = (t: string) => zeichen(t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss"));

let verzeichnis: Verzeichnis | null = null;

function laden(): Verzeichnis {
  const { staedte, nachId } = staedteLesen();
  if (verzeichnis?.staedte === staedte) return verzeichnis;
  const { ortsteile, plz } = JSON.parse(readFileSync(new URL("../daten/suche.json", import.meta.url), "utf8")) as { ortsteile: [string, string][]; plz: string[][] };
  const eintrag = (stadt: Stadt, name: string, ortsteil: boolean): Eintrag => ({ stadt, name, ortsteil, lang: lang(name), kurz: kurz(name) });
  return (verzeichnis = {
    staedte,
    eintraege: [
      ...[...staedte].sort((a, b) => b.einwohner - a.einwohner).map((s) => eintrag(s, s.name, false)),
      ...ortsteile.flatMap(([name, id]) => (nachId.has(id) ? [eintrag(nachId.get(id)!, name, true)] : [])).sort((a, b) => b.stadt.einwohner - a.stadt.einwohner),
    ],
    plz: plz.map(([nummer, ...ids]) => [nummer!, ids.flatMap((id) => nachId.get(id) ?? [])]),
  });
}

const umgebung = (s: Stadt) => [s.kreis && !s.kreis.includes(s.name) ? s.kreis : "", LAENDER[s.land] === s.name ? "" : LAENDER[s.land]].filter(Boolean).join(", ");

function rang(name: string, frage: string): number {
  if (name === frage) return 0;
  if (name.startsWith(`${frage} `)) return 1;
  if (name.startsWith(frage)) return 2;
  if (` ${name}`.includes(` ${frage}`)) return 3;
  return frage.length > 3 && name.includes(frage) ? 6 : KEIN_TREFFER;
}

function mitZusatz(e: Eintrag, worte: string[]): number {
  if (worte.length < 2) return KEIN_TREFFER;
  const eigene = e.kurz.split(" ");
  if (!worte.some((w) => eigene.some((n) => n.startsWith(w)))) return KEIN_TREFFER;
  const alle = [...eigene, ...kurz(`${e.stadt.name} ${e.stadt.kreis ?? ""} ${LAENDER[e.stadt.land]}`).split(" ")];
  return worte.every((w) => alle.some((a) => a.startsWith(w))) ? 4 : KEIN_TREFFER;
}

export function suchen(eingabe: string): Treffer[] {
  const { eintraege, plz } = laden();
  const ziffern = eingabe.trim().match(/^\d{2,5}/)?.[0];
  if (ziffern) {
    const gefunden = new Map<string, Treffer>();
    for (const [nummer, orte] of plz) {
      if (!nummer.startsWith(ziffern)) continue;
      for (const s of orte) if (!gefunden.has(s.id)) gefunden.set(s.id, { id: s.id, name: s.name, zusatz: `${nummer}, ${umgebung(s)}` });
      if (gefunden.size >= HOECHSTENS) break;
    }
    return [...gefunden.values()].slice(0, HOECHSTENS);
  }
  const [l, k] = [lang(eingabe), kurz(eingabe)];
  if (!k) return eintraege.slice(0, HOECHSTENS).map(alsTreffer);
  const worte = k.split(" ");
  const stufen: Eintrag[][] = Array.from({ length: KEIN_TREFFER * 2 + ORTSTEIL_NACHRANG }, () => []);
  for (const e of eintraege) {
    const r = Math.min(rang(e.lang, l), Math.max(e.lang === e.kurz ? 0 : 1, rang(e.kurz, k)), mitZusatz(e, worte));
    if (r < KEIN_TREFFER) stufen[r * 2 + (e.ortsteil ? ORTSTEIL_NACHRANG : 0)]!.push(e);
  }
  const gesehen = new Set<string>();
  const beste = stufen.flat().filter((e) => {
    const schluessel = `${e.kurz}|${e.stadt.id}`;
    return !gesehen.has(schluessel) && Boolean(gesehen.add(schluessel));
  });
  return beste.slice(0, HOECHSTENS).map(alsTreffer);
}

const alsTreffer = (e: Eintrag): Treffer =>
  e.ortsteil ? { id: e.stadt.id, name: e.name, zusatz: `gehört zu ${e.stadt.name}${umgebung(e.stadt) ? `, ${umgebung(e.stadt)}` : ""}` } : { id: e.stadt.id, name: e.name, zusatz: umgebung(e.stadt) };
