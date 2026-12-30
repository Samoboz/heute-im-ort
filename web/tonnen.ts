import type { Abholung } from "../src/modell.ts";
import { tagePlus, wochentagNummer } from "../src/zeit.ts";

export interface Tonne {
  id: string;
  titel: string;
  start: string;
  wochen: number;
  verschoben: Record<string, string>;
}

export interface Termin extends Abholung {
  tonne?: Tonne;
  geplant?: string;
}

const ENTFAELLT = "";
const ERINNERUNG_UHR = "180000";
const TAGE_IM_KALENDER = 365;
const TAG_MS = 86400000;

export const gueltigeTonne = (t: Partial<Tonne> | null): t is Tonne =>
  typeof t?.id === "string" && typeof t.titel === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.start ?? "") && Number.isInteger(t.wochen) && t.wochen! > 0 && typeof t.verschoben === "object" && t.verschoben !== null;

const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(bis) - Date.parse(von)) / TAG_MS);
export const montagVon = (datum: string) => tagePlus(datum, -((wochentagNummer(datum) + 6) % 7));

export function termineVon(t: Tonne, ab: string, bis: string): Termin[] {
  const schritt = t.wochen * 7;
  const erster = Math.max(0, Math.floor((tageZwischen(t.start, ab) - 7) / schritt));
  const termine: Termin[] = [];
  for (let n = erster; ; n++) {
    const geplant = tagePlus(t.start, n * schritt);
    if (geplant > tagePlus(bis, 7)) break;
    const datum = t.verschoben[geplant] ?? geplant;
    if (datum !== ENTFAELLT && datum >= ab && datum <= bis) termine.push({ datum, titel: t.titel, tonne: t, geplant });
  }
  return termine;
}

export function alleTermine(tonnen: Tonne[], einzelne: Abholung[], heute: string): Termin[] {
  const bis = tagePlus(heute, TAGE_IM_KALENDER);
  const gesehen = new Set<string>();
  return [...tonnen.flatMap((t) => termineVon(t, heute, bis)), ...einzelne.filter((e) => e.datum >= heute)]
    .filter((t) => !gesehen.has(`${t.datum}|${t.titel}`) && Boolean(gesehen.add(`${t.datum}|${t.titel}`)))
    .sort((a, b) => a.datum.localeCompare(b.datum) || a.titel.localeCompare(b.titel, "de"));
}

export function naechsteTage(termine: Termin[], anzahl = 3): { datum: string; termine: Termin[] }[] {
  const nach = new Map<string, Termin[]>();
  for (const t of termine) nach.set(t.datum, [...(nach.get(t.datum) ?? []), t]);
  return [...nach].slice(0, anzahl).map(([datum, liste]) => ({ datum, termine: liste }));
}

export function feiertagInWoche(datum: string, feiertage: string[]): boolean {
  const montag = montagVon(datum);
  return feiertage.some((f) => f >= montag && f <= tagePlus(montag, 5));
}

export const ungeprueft = (t: Termin, feiertage: string[]) => t.tonne !== undefined && t.geplant !== undefined && t.tonne.verschoben[t.geplant] === undefined && feiertagInWoche(t.geplant, feiertage);

export function abendSatz(datum: string, termine: Termin[], feiertage: string[], heute: string): string {
  const namen = termine.map((t) => t.titel).join(", ");
  const wann = datum === heute ? "heute" : "morgen";
  const offen = termine.some((t) => ungeprueft(t, feiertage));
  if (offen && feiertage.includes(datum)) return `Eigentlich ${wann} Abfuhr: ${namen}. Da ist aber Feiertag, prüfe den Termin.`;
  return `${datum === heute ? "Heute wird abgeholt" : "Heute Abend rausstellen"}: ${namen}.${offen ? " Wegen des Feiertags bitte prüfen." : ""}`;
}

const alsKalendertag = (datum: string) => datum.replaceAll("-", "");
const maskiert = (text: string) => text.replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");

function gefaltet(zeile: string): string {
  const stuecke: string[] = [];
  let stueck = "";
  let laenge = 0;
  for (const zeichen of zeile) {
    const bytes = new TextEncoder().encode(zeichen).length;
    if (laenge + bytes > 73) {
      stuecke.push(stueck);
      [stueck, laenge] = ["", 0];
    }
    stueck += zeichen;
    laenge += bytes;
  }
  return [...stuecke, stueck].join("\r\n ");
}

const ZEITZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Berlin",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0200",
  "TZNAME:CEST",
  "DTSTART:19700329T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0200",
  "TZOFFSETTO:+0100",
  "TZNAME:CET",
  "DTSTART:19701025T030000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

export function kalenderSchreiben(tonnen: Tonne[], einzelne: Abholung[], heute: string, stempel: Date): string {
  const bis = tagePlus(heute, TAGE_IM_KALENDER);
  const jetzt = stempel.toISOString().replace(/[-:]|\.\d+/g, "");
  const vorabend = (datum: string) => `${alsKalendertag(tagePlus(datum, -1))}T${ERINNERUNG_UHR}`;
  const eintrag = (kennung: string, titel: string, datum: string, regeln: string[] = []) => [
    "BEGIN:VEVENT",
    `UID:${kennung}@stadt-heute`,
    `DTSTAMP:${jetzt}`,
    `DTSTART;TZID=Europe/Berlin:${vorabend(datum)}`,
    "DURATION:PT15M",
    ...regeln,
    `SUMMARY:${maskiert(titel)} rausstellen`,
    "DESCRIPTION:Wird morgen abgeholt.",
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${maskiert(titel)} rausstellen`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
  ];
  const serien = tonnen.flatMap((t) => {
    const ohneAenderung = { ...t, verschoben: {} };
    const erster = termineVon(ohneAenderung, heute, bis)[0];
    if (!erster) return [];
    const geaendert = Object.entries(t.verschoben).filter(([geplant, neu]) => geplant !== neu && geplant >= erster.datum && geplant <= bis);
    const ausnahmen = geaendert.map(([geplant]) => `EXDATE;TZID=Europe/Berlin:${vorabend(geplant)}`);
    return [
      ...eintrag(t.id, t.titel, erster.datum, [`RRULE:FREQ=WEEKLY;INTERVAL=${t.wochen};UNTIL=${alsKalendertag(bis)}T220000Z`, ...ausnahmen]),
      ...geaendert.filter(([, neu]) => neu !== ENTFAELLT).flatMap(([geplant, neu]) => eintrag(`${t.id}-${geplant}`, t.titel, neu)),
    ];
  });
  const einmalig = einzelne.filter((e) => e.datum > heute && e.datum <= bis).flatMap((e, i) => eintrag(`${e.datum}-${i}`, e.titel, e.datum));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Heute im Ort//Abfuhrtermine//DE", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Müllabfuhr", ...ZEITZONE, ...serien, ...einmalig, "END:VCALENDAR", ""].map(gefaltet).join("\r\n");
}
