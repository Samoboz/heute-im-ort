import type { Abholung } from "../src/modell.ts";
import { tagePlus, wochentagNummer } from "../src/zeit.ts";

export type Tonnenart = "rest" | "bio" | "papier" | "gelb" | "glas" | "andere";

interface Ereignis {
  titel: string;
  datum: string | null;
  regel: string | null;
  ausnahmen: string[];
  zusaetzlich: string[];
  kennung: string;
  ersetzt: string | null;
  abgesagt: boolean;
}

const ARTEN: [Tonnenart, RegExp][] = [
  ["papier", /papier|pappe|blaue/i],
  ["bio", /bio|braune|grünschnitt|grünabfall/i],
  ["gelb", /gelb|wertstoff|leichtverpack|verpackung|\blvp\b/i],
  ["glas", /glas/i],
  ["rest", /rest|hausm(ü|ue)ll|graue|schwarze/i],
];
const TAGE_VORAUS = 400;
const WOCHENTAGE = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const berlin = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", dateStyle: "short" });

export const tonnenart = (titel: string): Tonnenart => ARTEN.find(([, muster]) => muster.test(titel))?.[0] ?? "andere";

function tag(wert: string): string | null {
  const t = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/.exec(wert.trim());
  if (!t) return null;
  const datum = `${t[1]}-${t[2]}-${t[3]}`;
  return t[7] === "Z" ? berlin.format(new Date(`${datum}T${t[4]}:${t[5]}:${t[6]}Z`)) : datum;
}

const tage = (wert: string) => wert.split(",").flatMap((w) => tag(w.split("/")[0]!) ?? []);

function serie(start: string, regel: string, bis: string): string[] {
  const werte = Object.fromEntries(regel.split(";").map((t) => t.trim().toUpperCase().split("=") as [string, string]));
  const { FREQ, INTERVAL = "1", COUNT, UNTIL, BYDAY, WKST, ...unbekannt } = werte;
  const abstand = Number(INTERVAL);
  const anzahl = COUNT ? Number(COUNT) : Infinity;
  const wochentage = BYDAY ? BYDAY.split(",") : null;
  const lesbar = (FREQ === "WEEKLY" || (FREQ === "DAILY" && !BYDAY)) && abstand > 0 && !Object.keys(unbekannt).length && (wochentage ?? []).every((w) => WOCHENTAGE.includes(w));
  if (!lesbar) throw new Error("Diese Datei enthält Serientermine, die wir nicht sicher lesen können. Trag deine Tonnen bitte selbst ein.");
  const ende = [bis, UNTIL ? (tag(UNTIL) ?? bis) : bis].sort()[0]!;
  const montag = tagePlus(start, -((wochentagNummer(start) + 6) % 7));
  const versatz = wochentage ? wochentage.map((w) => (WOCHENTAGE.indexOf(w) + 6) % 7).sort((a, b) => a - b) : [(wochentagNummer(start) + 6) % 7];
  const ergebnis: string[] = [];
  for (let n = 0; ergebnis.length < anzahl; n++) {
    const block = FREQ === "DAILY" ? [tagePlus(start, n * abstand)] : versatz.map((v) => tagePlus(montag, n * abstand * 7 + v));
    if (block[0]! > ende) break;
    for (const d of block) if (d >= start && d <= ende && ergebnis.length < anzahl) ergebnis.push(d);
  }
  return ergebnis;
}

export function kalenderdateiLesen(text: string, heute: string): Abholung[] {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("Das ist keine Kalenderdatei. Sie endet meist auf .ics.");
  const ereignisse: Ereignis[] = [];
  let e: Ereignis | null = null;
  let tiefe = 0;
  for (const zeile of text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
    const trenner = zeile.indexOf(":");
    const name = zeile.slice(0, trenner).split(";")[0]!.toUpperCase();
    const wert = zeile.slice(trenner + 1);
    if (name === "BEGIN") {
      if (wert.trim() === "VEVENT") e = { titel: "", datum: null, regel: null, ausnahmen: [], zusaetzlich: [], kennung: "", ersetzt: null, abgesagt: false };
      else if (e) tiefe++;
    } else if (name === "END") {
      if (tiefe) tiefe--;
      else if (e && wert.trim() === "VEVENT") {
        ereignisse.push(e);
        e = null;
      }
    } else if (!e || tiefe) continue;
    else if (name === "DTSTART") e.datum = tag(wert);
    else if (name === "SUMMARY") e.titel = wert.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
    else if (name === "RRULE") e.regel = wert;
    else if (name === "EXDATE") e.ausnahmen.push(...tage(wert));
    else if (name === "RDATE") e.zusaetzlich.push(...tage(wert));
    else if (name === "UID") e.kennung = wert.trim();
    else if (name === "RECURRENCE-ID") e.ersetzt = tag(wert);
    else if (name === "STATUS") e.abgesagt = /CANCELLED/i.test(wert);
  }
  const ersetzt = new Set(ereignisse.filter((x) => x.ersetzt).map((x) => `${x.kennung}|${x.ersetzt}`));
  const gefunden = new Map<string, Abholung>();
  for (const x of ereignisse) {
    if (!x.datum || !x.titel || x.abgesagt) continue;
    const termine = [...(x.regel ? serie(x.datum, x.regel, tagePlus(heute, TAGE_VORAUS)) : [x.datum]), ...x.zusaetzlich];
    for (const datum of termine) {
      if (x.ausnahmen.includes(datum) || (!x.ersetzt && ersetzt.has(`${x.kennung}|${datum}`))) continue;
      gefunden.set(`${datum}|${x.titel}`, { datum, titel: x.titel });
    }
  }
  return [...gefunden.values()].sort((a, b) => a.datum.localeCompare(b.datum) || a.titel.localeCompare(b.titel, "de"));
}
