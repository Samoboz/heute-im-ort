import { abrufen, nurText } from "../abruf.ts";
import type { Punkt, Veranstaltung } from "../modell.ts";
import { ausBerlin, berlinDatum, tagePlus } from "../zeit.ts";
import { ohneDoppelte } from "./moers-veranstaltungen.ts";

interface Angabe {
  nummer: string;
  titel: string;
  tag: string;
  bisTag: string;
  uhr: string;
  bisUhr: string;
  ort: string;
  art: string;
  link: string;
  punkt?: Punkt | null;
  gemeinde?: string;
  dauernd?: boolean;
}

const DAUERHAFT_AB_TAGEN = 60;
const tageZwischen = (von: string, bis: string) => (Date.parse(bis) - Date.parse(von)) / 86400000;

function zeitpunkt(tag: string, uhr: string, ersatz: string): Date {
  const [j, m, t] = tag.split("-").map(Number) as [number, number, number];
  const [h, min] = (/^\d{1,2}:\d{2}/.test(uhr) ? uhr : ersatz).split(":").map(Number) as [number, number];
  return ausBerlin(j, m, t, h, min);
}

function bauen(quelle: string, jetzt: Date, a: Angabe): Veranstaltung[] {
  if (!a.titel || !/^\d{4}-\d{2}-\d{2}$/.test(a.tag)) return [];
  const bisTag = a.bisTag >= a.tag ? a.bisTag : a.tag;
  const ganztaegig = !/^\d{1,2}:\d{2}/.test(a.uhr);
  const beginn = zeitpunkt(a.tag, a.uhr, "00:00");
  const ende = zeitpunkt(bisTag, a.bisUhr, "23:59");
  if (ende < jetzt) return [];
  return [
    {
      id: `${quelle}-${a.nummer}`,
      bereich: "veranstaltungen",
      ort: a.ort || null,
      titel: a.titel,
      beginn: beginn.toISOString(),
      ende: bisTag === a.tag && !a.bisUhr ? null : ende.toISOString(),
      ganztaegig,
      koordinaten: a.punkt ?? null,
      quelle,
      originallink: /^https?:\/\//.test(a.link) ? a.link : "",
      abgerufenAm: jetzt.toISOString(),
      art: a.art || null,
      dauerhaft: Boolean(a.dauernd) || tageZwischen(a.tag, bisTag) > DAUERHAFT_AB_TAGEN,
      ...(a.gemeinde ? { gemeinde: a.gemeinde } : {}),
    },
  ];
}

const sortiert = (liste: Veranstaltung[]) => ohneDoppelte(liste).sort((a, b) => a.beginn.localeCompare(b.beginn));

export const koelnVeranstaltungenHolen = async (jetzt: Date) => koelnVeranstaltungenLesen(await abrufen("https://www.stadt-koeln.de/externe-dienste/open-data/events-od.php"), jetzt);
export const ingolstadtVeranstaltungenHolen = async (jetzt: Date) => ingolstadtVeranstaltungenLesen(await abrufen("https://ingolstadt.live/api/v1/getAllEvents/?type=json", 40000), jetzt);
export const rlpVeranstaltungenHolen = async (jetzt: Date) => rlpVeranstaltungenLesen(await abrufen("https://open-rlp.egovernor.de/metaData/event/data", 40000), jetzt);

export async function neussVeranstaltungenHolen(jetzt: Date): Promise<Veranstaltung[]> {
  const ab = encodeURIComponent(`datetimeend>=date'${berlinDatum(jetzt)}'`);
  return neussVeranstaltungenLesen(await abrufen(`https://opendata.rhein-kreis-neuss.de/api/v2/catalog/datasets/stadt-neuss-veranstaltungskalender/exports/json?where=${ab}&limit=400`), jetzt);
}

function liste<T>(wert: unknown, pflicht: keyof T & string): T[] {
  if (!Array.isArray(wert) || (wert.length && !(pflicht in wert[0]))) throw new Error("Unbekannter Aufbau der Veranstaltungsdaten");
  return wert as T[];
}

type Felder = Record<string, string | undefined>;

export function koelnVeranstaltungenLesen(text: string, jetzt: Date): Veranstaltung[] {
  const eintraege = liste<Felder>((JSON.parse(text) as { items: unknown }).items, "beginndatum");
  return sortiert(
    eintraege.flatMap((e) => {
      const uhr = /^(\d{1,2})(?::(\d{2}))?(?: bis (\d{1,2})(?::(\d{2}))?)? Uhr$/.exec(nurText(e.uhrzeit));
      const [lat, lon] = [Number(e.latitude), Number(e.longitude)];
      return bauen("koeln-veranstaltungen", jetzt, {
        nummer: /daten\/(\d+)/.exec(e.link ?? "")?.[1] ?? `${e.beginndatum}-${e.title}`,
        titel: nurText(e.title),
        tag: e.beginndatum ?? "",
        bisTag: e.endedatum ?? "",
        uhr: uhr ? `${uhr[1]!.padStart(2, "0")}:${uhr[2] ?? "00"}` : "",
        bisUhr: uhr?.[3] ? `${uhr[3].padStart(2, "0")}:${uhr[4] ?? "00"}` : "",
        ort: nurText(e.veranstaltungsort),
        art: "",
        link: (e.link ?? "").replace(/^http:/, "https:"),
        punkt: lat && lon ? [lon, lat] : null,
      });
    }),
  );
}

export function neussVeranstaltungenLesen(text: string, jetzt: Date): Veranstaltung[] {
  return sortiert(
    liste<Felder>(JSON.parse(text), "datetimestart").flatMap((e) => {
      const teile = (wert?: string) => (wert ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" }).format(new Date(wert)).split(" ") : ["", ""]);
      const [tag = "", uhr = ""] = teile(e.datetimestart);
      const [bisTag = "", bisUhr = ""] = teile(e.datetimeend);
      return bauen("neuss-veranstaltungen", jetzt, { nummer: String(e.id), titel: nurText(e.name), tag, bisTag, uhr: uhr === "00:00" ? "" : uhr, bisUhr: bisUhr === "00:00" ? "" : bisUhr, ort: nurText(e.ort), art: nurText(e.kategorie), link: e.url ?? "" });
    }),
  );
}

interface Ingolstaedter {
  id: string;
  eventURL: string;
  name: string;
  isCancelled: boolean;
  isPermanent: boolean;
  categories: string[] | null;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  nextDate: string | null;
}

export function ingolstadtVeranstaltungenLesen(text: string, jetzt: Date): Veranstaltung[] {
  const heute = berlinDatum(jetzt);
  return sortiert(
    liste<Ingolstaedter>((JSON.parse(text) as { data: unknown }).data, "startDate").flatMap((e) => {
      if (e.isCancelled) return [];
      const lang = e.endDate > e.startDate && e.endDate >= heute;
      const naechster = e.nextDate?.slice(0, 10) ?? "";
      const tag = lang || e.startDate >= heute || e.isPermanent ? e.startDate : naechster;
      const dauernd = e.isPermanent || (lang && tageZwischen(e.startDate, e.endDate) > DAUERHAFT_AB_TAGEN);
      return bauen("ingolstadt-veranstaltungen", jetzt, {
        nummer: e.id,
        titel: nurText(e.name).replace(/\s*\(Kopie\)$/i, ""),
        tag,
        bisTag: e.isPermanent ? tagePlus(heute, 365) : lang ? e.endDate : tag,
        uhr: e.startTime,
        bisUhr: e.endTime > e.startTime ? e.endTime : "",
        ort: "",
        art: nurText(e.categories?.[0]),
        link: e.eventURL,
        dauernd,
      });
    }),
  );
}

interface RlpTermin {
  name: string;
  startDate: string;
  endDate: string;
  rgs?: string;
  location?: { name?: string; addressLocality?: string };
}

export function rlpVeranstaltungenLesen(text: string, jetzt: Date): Veranstaltung[] {
  const heute = berlinDatum(jetzt);
  return sortiert(
    liste<RlpTermin>(JSON.parse(text), "startDate").flatMap((e, i) => {
      if (!/^07\d{10}$/.test(e.rgs ?? "") || (e.endDate || e.startDate).slice(0, 10) < heute) return [];
      return bauen("rlp-veranstaltungen", jetzt, {
        nummer: `${e.rgs}-${i}`,
        titel: nurText(e.name),
        tag: e.startDate.slice(0, 10),
        bisTag: (e.endDate ?? "").slice(0, 10),
        uhr: e.startDate.slice(11, 16),
        bisUhr: (e.endDate ?? "").slice(11, 16),
        ort: nurText(e.location?.name ?? e.location?.addressLocality),
        art: "",
        link: "",
        gemeinde: e.rgs!.slice(0, 5) + e.rgs!.slice(9),
      });
    }),
  );
}
