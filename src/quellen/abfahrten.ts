import { abrufen, nurText } from "../abruf.ts";
import { abstandKm } from "../geo.ts";
import type { Stadt } from "../modell.ts";

export interface Haltestelle {
  id: string;
  name: string;
  km: number;
}

export interface Abfahrt {
  linie: string;
  ziel: string;
  soll: string;
  ist: string | null;
  ausfall: boolean;
  zug: boolean;
  bestellung: boolean;
  gleis: string;
}

interface RoheHaltestelle {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  importance?: number;
  modes?: string[];
}

interface RoheAbfahrt {
  mode?: string;
  routeShortName?: string;
  displayName?: string;
  headsign?: string;
  realTime?: boolean;
  cancelled?: boolean;
  tripCancelled?: boolean;
  place: { departure?: string; scheduledDeparture?: string; track?: string; cancelled?: boolean };
}

const BASIS = "https://api.transitous.org/api/v1";
const HOECHSTENS_HALTESTELLEN = 12;
const JE_HALTESTELLE = 40;
const UMKREISE_KM = [2, 6];
const KM_JE_GRAD = 111.2;
const ZUEGE = new Set(["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL", "REGIONAL_FAST_RAIL", "REGIONAL_RAIL", "SUBURBAN", "METRO", "RAIL"]);

const kopf = (kontakt: string) => ({ "user-agent": `city-overview/1.0 (${kontakt})` });

export function ausschnitt({ lat, lon }: Pick<Stadt, "lat" | "lon">, km: number): string {
  const hoch = km / KM_JE_GRAD;
  const breit = hoch / Math.cos((lat * Math.PI) / 180);
  const ecke = (richtung: number) => `${(lat + richtung * hoch).toFixed(4)},${(lon + richtung * breit).toFixed(4)}`;
  return `min=${ecke(-1)}&max=${ecke(1)}`;
}

export async function haltestellenHolen(stadt: Stadt, kontakt: string): Promise<Haltestelle[]> {
  for (const km of UMKREISE_KM) {
    const halte = haltestellenLesen(await abrufen(`${BASIS}/map/stops?${ausschnitt(stadt, km)}`, 10000, kopf(kontakt)), stadt);
    if (halte.length) return halte;
  }
  return [];
}

export const abfahrtenHolen = async (halt: string, kontakt: string) =>
  abfahrtenLesen(await abrufen(`${BASIS}/stoptimes?stopId=${encodeURIComponent(halt)}&n=${JE_HALTESTELLE}`, 10000, kopf(kontakt)));

export function haltestellenLesen(text: string, stadt: Pick<Stadt, "lat" | "lon">): Haltestelle[] {
  const alle = JSON.parse(text) as RoheHaltestelle[];
  if (!Array.isArray(alle)) throw new Error("Unbekannter Aufbau der Haltestellen");
  const deutsche = alle.filter((h) => h.stopId?.startsWith("de-"));
  const hatZug = (h: RoheHaltestelle) => (h.modes?.some((m) => ZUEGE.has(m)) ? 0 : 1);
  const steige = (deutsche.length ? deutsche : alle).filter((h) => h.stopId && h.name).sort((a, b) => hatZug(a) - hatZug(b) || a.stopId.length - b.stopId.length);
  const gefunden = new Map<string, Haltestelle & { gewicht: number }>();
  for (const h of steige) {
    const name = nurText(h.name);
    if (gefunden.has(name)) continue;
    const km = abstandKm([stadt.lon, stadt.lat], [h.lon, h.lat]);
    gefunden.set(name, { id: h.stopId, name, km, gewicht: (h.importance ?? 0) / (km + 0.5) });
  }
  return [...gefunden.values()]
    .sort((a, b) => b.gewicht - a.gewicht || a.km - b.km)
    .slice(0, HOECHSTENS_HALTESTELLEN)
    .map(({ id, name, km }) => ({ id, name, km }));
}

export function abfahrtenLesen(text: string): Abfahrt[] {
  const { stopTimes } = JSON.parse(text) as { stopTimes?: RoheAbfahrt[] };
  if (!stopTimes) throw new Error("Unbekannter Aufbau der Abfahrten");
  const gefunden = new Map<string, Abfahrt>();
  for (const a of stopTimes) {
    const soll = a.place.scheduledDeparture ?? a.place.departure;
    if (!soll) continue;
    const linie = nurText(a.routeShortName || a.displayName).replace(/ \(\d+\)$/, "");
    const ziel = nurText(a.headsign);
    const schluessel = `${linie}|${ziel}|${soll}`;
    if (gefunden.has(schluessel)) continue;
    gefunden.set(schluessel, {
      linie,
      ziel,
      soll,
      ist: a.realTime ? (a.place.departure ?? null) : null,
      ausfall: Boolean(a.cancelled || a.tripCancelled || a.place.cancelled),
      zug: ZUEGE.has(a.mode ?? ""),
      bestellung: a.mode === "ODM",
      gleis: /^\d+[a-z]?$/i.test(a.place.track ?? "") ? a.place.track! : "",
    });
  }
  return [...gefunden.values()].sort((a, b) => Date.parse(a.ist ?? a.soll) - Date.parse(b.ist ?? b.soll));
}
