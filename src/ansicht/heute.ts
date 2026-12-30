import type { Ferientag, OrtBaustelle, Veranstaltung, Wetterstunde } from "../modell.ts";
import { berlinDatum, datumText, tagePlus, wochentagNummer } from "../zeit.ts";
import { aufzaehlen } from "./text.ts";

const NEU_SEIT_TAGEN = 14;
const EINZELN_GENANNT = 2;
const sauber = (name: string) => name.replace(". ", ".\u00a0");
const feiertagAm = (kalender: Ferientag[], tag: string) => kalender.find((k) => k.art === "feiertag" && k.beginn <= tag && k.ende >= tag);

export function feiertagSatz(kalender: Ferientag[], heute: string): string | null {
  const am = (tag: string) => (wochentagNummer(tag) === 0 ? undefined : feiertagAm(kalender, tag));
  const [jetzt, morgen] = [am(heute), am(tagePlus(heute, 1))];
  if (jetzt) return `Heute ist Feiertag, die meisten Geschäfte sind zu.`;
  return morgen ? `Morgen ist Feiertag: ${sauber(morgen.name)}.` : null;
}

export function abfuhrHinweis(kalender: Ferientag[], heute: string): string | null {
  const wochentag = wochentagNummer(heute);
  const montag = tagePlus(heute, wochentag === 0 ? 1 : wochentag === 6 ? 2 : 1 - wochentag);
  const tage = Array.from({ length: 6 }, (_, i) => tagePlus(montag, i)).flatMap((tag) => {
    const f = feiertagAm(kalender, tag);
    return f ? [`${sauber(f.name)} (${datumText(tag, { weekday: "long" })})`] : [];
  });
  if (!tage.length) return null;
  return `${montag > heute ? "Nächste Woche" : "Diese Woche"}: ${aufzaehlen(tage)}. Die Abfuhr kann sich um einen Tag verschieben.`;
}

function regenlage(stunden: Wetterstunde[], heute: string) {
  const rest = stunden.filter((s) => s.zeit.startsWith(heute));
  const heuteNoch = rest.length >= 6;
  const betrachtet = heuteNoch ? rest : stunden.slice(0, 12);
  const temperaturen = betrachtet.map((s) => s.temperatur);
  const [tief, hoch] = [Math.round(Math.min(...temperaturen)) || 0, Math.round(Math.max(...temperaturen)) || 0];
  const spanne = `${tief === hoch ? hoch : `${tief} bis ${hoch}`} Grad`.replaceAll("-", "−");
  const staerkste = betrachtet.reduce((a, b) => (b.regen > a.regen ? b : a));
  const stunde = Number(staerkste.zeit.slice(11, 13));
  return {
    heuteNoch,
    spanne,
    trocken: betrachtet.reduce((s, w) => s + w.regen, 0) < 0.3,
    unsicher: betrachtet.some((s) => (s.regenrisiko ?? 0) >= 40),
    schnee: betrachtet.some((s) => s.zustand === "snow"),
    dauernd: betrachtet.filter((s) => s.regen >= 0.1).length / betrachtet.length > 0.6,
    tageszeit: stunde < 6 ? "in der Nacht" : stunde < 12 ? "am Vormittag" : stunde < 18 ? "am Nachmittag" : "am Abend",
  };
}

export function regenSatz(stunden: Wetterstunde[], heute: string): string {
  const { heuteNoch, spanne, trocken, unsicher, schnee, dauernd, tageszeit } = regenlage(stunden, heute);
  const wann = heuteNoch ? "Heute" : "In den nächsten Stunden";
  if (trocken) return `${wann} bleibt es ${unsicher ? "wahrscheinlich " : ""}trocken, ${spanne}.`;
  if (dauernd) return `${wann} ${schnee ? "schneit" : "regnet"} es immer wieder, am meisten ${tageszeit}. ${spanne}.`;
  return `${wann} gibt es ${schnee ? "Schnee" : "Regen"}, vor allem ${tageszeit}. ${spanne}.`;
}

export function wetterKurz(stunden: Wetterstunde[], heute: string): string {
  const { spanne, trocken, unsicher, schnee, dauernd, tageszeit } = regenlage(stunden, heute);
  const was = schnee ? "Schnee" : "Regen";
  return `${spanne}, ${trocken ? `${unsicher ? "wahrscheinlich " : ""}trocken` : dauernd ? `immer wieder ${was}` : `${was} ${tageszeit}`}`;
}

export function sperrSatz(liste: OrtBaustelle[], fehlend: string[], nurAutobahn: boolean, heute: string): { text: string; dringend: boolean } {
  const laufend = liste.filter((b) => !b.geplant);
  const voll = laufend.filter((b) => b.sperrung === "voll").sort((a, b) => b.beginn.localeCompare(a.beginn));
  const strassen = [...new Set(laufend.map((b) => b.strasse))];
  const luecke = fehlend.length ? ` Für ${aufzaehlen(fehlend)} fehlen gerade die Daten.` : "";
  if (voll.length) {
    const bis = (b: OrtBaustelle) => (b.ende ? ` bis ${datumText(berlinDatum(new Date(b.ende)), { day: "numeric", month: "long", ...(b.ende.slice(0, 4) === heute.slice(0, 4) ? {} : { year: "numeric" }) })}` : "");
    const text = voll.length > EINZELN_GENANNT ? `${voll.length} Vollsperrungen, zuletzt dazugekommen: ${voll[0]!.strasse}.` : `Voll gesperrt: ${voll.map((b) => b.strasse + bis(b)).join(", ")}.`;
    return { text: text + luecke, dringend: voll.length <= EINZELN_GENANNT && berlinDatum(new Date(voll[0]!.beginn)) >= tagePlus(heute, -NEU_SEIT_TAGEN) };
  }
  if (fehlend.length && !strassen.length) return { text: luecke.trim(), dringend: false };
  const anfang = nurAutobahn ? "Autobahnen ohne Vollsperrung" : "Keine Vollsperrung gemeldet";
  const text = strassen.length ? `${anfang}, Baustellen auf ${aufzaehlen(strassen.length > 4 ? [...strassen.slice(0, 3), `${strassen.length - 3} weiteren Straßen`] : strassen)}.` : `${anfang}, keine laufende Baustelle.`;
  return { text: text + luecke, dringend: false };
}

const STUNDE = 3600000;
const dauertAn = (v: Veranstaltung) => v.ende !== null && v.ende > v.beginn;

export function laeuftNoch(v: Veranstaltung, jetzt: Date): boolean {
  const schluss = dauertAn(v) ? Date.parse(v.ende!) : Date.parse(v.beginn) + (v.ganztaegig ? 24 : 3) * STUNDE;
  return schluss > jetzt.getTime();
}

export function laeuftBis(v: Veranstaltung, jetzt: Date): Date | null {
  return !v.ganztaegig && dauertAn(v) && Date.parse(v.beginn) <= jetzt.getTime() ? new Date(v.ende!) : null;
}

function reihenBuendeln(liste: Veranstaltung[], schonGenannt: Veranstaltung[]): Veranstaltung[] {
  const gleich = (v: Veranstaltung) => `${v.titel}|${v.ort}`.toLowerCase();
  const bekannt = new Set(schonGenannt.map(gleich));
  const reihen = new Map<string, Veranstaltung>();
  for (const v of liste) {
    if (bekannt.has(gleich(v))) continue;
    const erste = reihen.get(gleich(v));
    reihen.set(gleich(v), erste ? { ...erste, weitere: (erste.weitere ?? 0) + 1 } : v);
  }
  return [...reihen.values()];
}

export function gruppieren(alle: Veranstaltung[], heute: string) {
  const einmalig = alle.filter((v) => !v.dauerhaft);
  const samstag = tagePlus(heute, (6 - wochentagNummer(heute) + 7) % 7);
  const wochenende = wochentagNummer(heute) === 0 ? [heute] : [samstag, tagePlus(samstag, 1)];
  const am = (v: Veranstaltung) => berlinDatum(new Date(v.beginn));
  const jetzt = einmalig.filter((v) => am(v) <= heute);
  const baldig = reihenBuendeln(einmalig.filter((v) => am(v) > heute && wochenende.includes(am(v))), []);
  const vorher = reihenBuendeln(einmalig.filter((v) => am(v) > heute && am(v) < wochenende[0]!), jetzt);
  const spaeter = reihenBuendeln(einmalig.filter((v) => am(v) > wochenende.at(-1)!), [...jetzt, ...vorher, ...baldig]);
  return [
    { titel: "Heute", eintraege: jetzt },
    { titel: "Diese Woche", eintraege: vorher },
    { titel: "Dieses Wochenende", eintraege: baldig },
    { titel: "Später", eintraege: spaeter },
    { titel: "Dauerausstellungen", eintraege: alle.filter((v) => v.dauerhaft) },
  ];
}
