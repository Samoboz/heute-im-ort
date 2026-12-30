import type { Baustelle, Veranstaltung } from "../modell.ts";
import { berlinDatum, datumText, tagePlus, uhrzeitText } from "../zeit.ts";

export const html = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const grad = (wert: number) => `${Math.round(wert) || 0}°`.replace("-", "−");
export const zahl = (wert: number, stellen = 1) => wert.toFixed(stellen).replace(".", ",");
export const anzahl = (n: number, eins: string, viele: string) => (n === 1 ? eins : `${n} ${viele}`);

export const ZUSTAND: Record<string, string> = {
  "clear-day": "klar",
  "clear-night": "klar",
  "partly-cloudy-day": "teils bewölkt",
  "partly-cloudy-night": "teils bewölkt",
  cloudy: "bedeckt",
  fog: "Nebel",
  wind: "windig",
  rain: "Regen",
  sleet: "Schneeregen",
  snow: "Schnee",
  hail: "Hagel",
  thunderstorm: "Gewitter",
};

export function aufzaehlen(liste: string[]): string {
  return liste.length < 2 ? (liste[0] ?? "") : `${liste.slice(0, -1).join(", ")} und ${liste.at(-1)}`;
}

export function gekuerzt(titel: string, hoechstens = 52): string {
  if (titel.length <= hoechstens) return titel;
  const stelle = titel.lastIndexOf(" ", hoechstens);
  return `${titel.slice(0, stelle > 20 ? stelle : hoechstens).replace(/[\s,;:|–-]+$/, "")} …`;
}

export function standText(stand: string): string {
  const zeit = new Date(stand);
  const tag = berlinDatum(zeit);
  return tag === berlinDatum(new Date()) ? `heute, ${uhrzeitText(zeit)}` : `${datumText(tag, { day: "numeric", month: "long" })}, ${uhrzeitText(zeit)}`;
}

const jahrWennAnders = (datum: string, heute: string) => (datum.slice(0, 4) === heute.slice(0, 4) ? {} : { year: "numeric" as const });

export function zeitraumText(b: Baustelle, heute: string): string {
  const von = berlinDatum(new Date(b.beginn));
  const bis = b.ende ? berlinDatum(new Date(b.ende)) : null;
  const lang = (d: string) => datumText(d, { day: "numeric", month: "long", ...jahrWennAnders(d, heute) });
  if (!b.geplant) return bis ? `bis ${lang(bis)}` : "Ende offen";
  return bis && bis !== von ? `${lang(von)} bis ${lang(bis)}` : `am ${lang(von)}`;
}

const JAHR_KLAR_BIS_TAGE = 180;

export function wannText(v: Veranstaltung, heute: string): string {
  const beginn = new Date(v.beginn);
  const tag = berlinDatum(beginn);
  const name = tag === heute ? "Heute" : datumText(tag, { weekday: "short", day: "numeric", month: "short", ...(tag > tagePlus(heute, JAHR_KLAR_BIS_TAGE) ? jahrWennAnders(tag, heute) : {}) });
  return v.ganztaegig ? name : `${name}, ${uhrzeitText(beginn)}`;
}
