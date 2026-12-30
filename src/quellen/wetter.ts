import { abrufen, nurText } from "../abruf.ts";
import type { Stadt, Warnung, Wetter, Wetterstunde, Wettertag } from "../modell.ts";
import { berlinDatum, tagePlus } from "../zeit.ts";

interface RoheStunde {
  timestamp: string;
  temperature: number | null;
  precipitation: number | null;
  precipitation_probability: number | null;
  cloud_cover: number | null;
  wind_speed: number | null;
  icon: string | null;
}

interface RoheWarnung {
  headline_de: string | null;
  event_de: string | null;
  description_de: string | null;
  severity: string;
  onset: string;
  expires: string | null;
}

const BASIS = "https://api.brightsky.dev";
const STUNDE = 3600000;
const VORRAT_STUNDEN = 40;
const ANZEIGE_STUNDEN = 25;
const MINDESTENS_STUNDEN = 12;
const MESSUNG_GILT = 1.5 * STUNDE;

export type Lagepunkt = Pick<Stadt, "lat" | "lon">;

const stelle = (ort: Lagepunkt) => `lat=${ort.lat}&lon=${ort.lon}&tz=Europe/Berlin`;

export async function wetterHolen(ort: Lagepunkt, jetzt: Date): Promise<Wetter> {
  const heute = berlinDatum(jetzt);
  const [aktuell, vorhersage] = await Promise.all([
    abrufen(`${BASIS}/current_weather?${stelle(ort)}`),
    abrufen(`${BASIS}/weather?${stelle(ort)}&date=${heute}&last_date=${tagePlus(heute, 8)}`),
  ]);
  return wetterLesen(aktuell, vorhersage, jetzt);
}

export async function warnungenHolen(ort: Lagepunkt): Promise<Warnung[]> {
  return warnungenLesen(await abrufen(`${BASIS}/alerts?${stelle(ort)}`));
}

export function warnungenLesen(text: string): Warnung[] {
  return (JSON.parse(text) as { alerts: RoheWarnung[] }).alerts.map(alsWarnung);
}

export function wetterLesen(aktuell: string, vorhersage: string, jetzt: Date): Wetter {
  const alle = (JSON.parse(vorhersage) as { weather: RoheStunde[] }).weather.filter((s) => s.temperature !== null).map(alsStunde);
  const abJetzt = alle.filter((s) => new Date(s.zeit).getTime() > jetzt.getTime() - STUNDE);
  if (abJetzt.length < VORRAT_STUNDEN) throw new Error("Vorhersage unvollständig");
  const a = (JSON.parse(aktuell) as { weather: Record<string, number | string | null> }).weather;
  return {
    jetzt: {
      temperatur: Number(a.temperature ?? abJetzt[0]!.temperatur),
      zustand: String(a.icon ?? abJetzt[0]!.zustand),
      bewoelkung: Number(a.cloud_cover ?? abJetzt[0]!.bewoelkung),
      wind: Number(a.wind_speed_30 ?? abJetzt[0]!.wind),
    },
    stunden: abJetzt.slice(0, VORRAT_STUNDEN),
    tage: tageBilden(alle, abJetzt, berlinDatum(jetzt)),
  };
}

export function wetterAb(w: Wetter, stand: string, jetzt: Date): Wetter | null {
  const heute = berlinDatum(jetzt);
  const stunden = w.stunden.filter((s) => new Date(s.zeit).getTime() > jetzt.getTime() - STUNDE);
  const erste = stunden[0];
  if (!erste || stunden.length < MINDESTENS_STUNDEN) return null;
  const veraltet = jetzt.getTime() - Date.parse(stand) > MESSUNG_GILT;
  const resttag = tageBilden([], stunden, heute).slice(0, 1);
  return {
    jetzt: veraltet ? { temperatur: erste.temperatur, zustand: erste.zustand, bewoelkung: erste.bewoelkung, wind: erste.wind } : w.jetzt,
    stunden: stunden.slice(0, ANZEIGE_STUNDEN),
    tage: [...resttag, ...w.tage.filter((t) => t.datum > heute)],
  };
}

function alsStunde(s: RoheStunde): Wetterstunde {
  return {
    zeit: s.timestamp,
    temperatur: s.temperature!,
    regen: s.precipitation ?? 0,
    regenrisiko: s.precipitation_probability,
    bewoelkung: s.cloud_cover ?? 0,
    wind: s.wind_speed ?? 0,
    zustand: s.icon ?? "cloudy",
  };
}

function alsWarnung(w: RoheWarnung): Warnung {
  return {
    titel: ohneVersalien(nurText(w.event_de ?? w.headline_de)),
    text: nurText(w.description_de),
    stufe: w.severity,
    beginn: w.onset,
    ende: w.expires,
  };
}

function tageBilden(alle: Wetterstunde[], abJetzt: Wetterstunde[], heute: string): Wettertag[] {
  return Array.from({ length: 7 }, (_, i) => tagePlus(heute, i)).flatMap((datum) => {
    const am = (datum === heute ? abJetzt : alle).filter((s) => s.zeit.startsWith(datum));
    if (am.length < (datum === heute ? 1 : 20)) return [];
    const temperaturen = am.map((s) => s.temperatur);
    const regen = am.reduce((summe, s) => summe + s.regen, 0);
    return [{ datum, tiefst: Math.min(...temperaturen), hoechst: Math.max(...temperaturen), regen, zustand: tageszustand(am, regen) }];
  });
}

function tageszustand(stunden: Wetterstunde[], regen: number): string {
  const helle = stunden.filter((s) => Number(s.zeit.slice(11, 13)) >= 8 && Number(s.zeit.slice(11, 13)) <= 18);
  const tagsueber = helle.length ? helle : stunden;
  if (tagsueber.some((s) => s.zustand === "snow")) return "snow";
  if (regen >= 1) return "rain";
  const wolken = tagsueber.reduce((summe, s) => summe + s.bewoelkung, 0) / Math.max(1, tagsueber.length);
  return wolken > 75 ? "cloudy" : wolken > 30 ? "partly-cloudy-day" : "clear-day";
}

export function ohneVersalien(text: string): string {
  return text.replace(/\p{Lu}{3,}/gu, (wort) => wort[0] + wort.slice(1).toLocaleLowerCase("de"));
}
