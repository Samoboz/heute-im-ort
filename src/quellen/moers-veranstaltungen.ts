import { abrufen, nurText } from "../abruf.ts";
import type { Punkt, Veranstaltung } from "../modell.ts";
import { berlinTeile } from "../zeit.ts";

interface Verweis {
  type: string;
  id: string;
}

interface Knoten {
  type: string;
  id: string;
  attributes: Record<string, any>;
  relationships?: Record<string, { data: Verweis | Verweis[] | null }>;
}

interface Antwort {
  data: Knoten[];
  included?: Knoten[];
  links: { next?: { href: string } };
}

const START =
  "https://www.moers.de/jsonapi/node/event?filter%5Bstatus%5D%5Bvalue%5D=1&include=field_evt_type_ref,field_evt_media_venue_ref";
const DAUERHAFT_AB_TAGEN = 60;

export async function moersVeranstaltungenHolen(jetzt: Date): Promise<Veranstaltung[]> {
  const alle: Veranstaltung[] = [];
  let adresse: string | undefined = START;
  for (let seite = 0; adresse && seite < 20; seite++) {
    const antwort = JSON.parse(await abrufen(adresse)) as Antwort;
    alle.push(...moersVeranstaltungenLesen(antwort, jetzt));
    adresse = antwort.links.next?.href;
  }
  return ohneDoppelte(alle).sort((a, b) => a.beginn.localeCompare(b.beginn));
}

export function moersVeranstaltungenLesen(antwort: Antwort, jetzt: Date): Veranstaltung[] {
  const verzeichnis = new Map((antwort.included ?? []).map((k) => [k.id, k]));
  const verweis = (k: Knoten, feld: string) => {
    const daten = k.relationships?.[feld]?.data;
    const erster = Array.isArray(daten) ? daten[0] : daten;
    return erster ? verzeichnis.get(erster.id) : undefined;
  };
  return antwort.data.flatMap((k) => {
    const zeit = k.attributes.field_evt_date;
    if (!zeit?.value) return [];
    const beginn = new Date(zeit.value);
    const ende = zeit.end_value && zeit.end_value !== zeit.value ? new Date(zeit.end_value) : null;
    const uhr = berlinTeile(beginn);
    const ganztaegig = uhr.hour === "00" && uhr.minute === "00";
    const letzterMoment = ende ?? new Date(beginn.getTime() + (ganztaegig ? 24 : 3) * 3600000);
    if (letzterMoment < jetzt) return [];
    const platz = verweis(k, "field_evt_media_venue_ref")?.attributes;
    const geo = platz?.field_add_geo;
    return [
      {
        id: `moers-${k.attributes.drupal_internal__nid}`,
        bereich: "veranstaltungen" as const,
        ort: nurText(platz?.name) || nurText(k.attributes.field_venue_alt) || null,
        titel: nurText(k.attributes.title),
        beginn: beginn.toISOString(),
        ende: ende?.toISOString() ?? null,
        ganztaegig,
        koordinaten: geo ? ([geo.lon, geo.lat] as Punkt) : null,
        quelle: "moers-veranstaltungen",
        originallink: `https://www.moers.de${k.attributes.path?.alias ?? `/node/${k.attributes.drupal_internal__nid}`}`,
        abgerufenAm: jetzt.toISOString(),
        art: nurText(verweis(k, "field_evt_type_ref")?.attributes.name).replace("Maerkte", "Märkte") || null,
        dauerhaft: ende !== null && ende.getTime() - beginn.getTime() > DAUERHAFT_AB_TAGEN * 86400000,
      },
    ];
  });
}

export function ohneDoppelte(liste: Veranstaltung[]): Veranstaltung[] {
  const gesehen = new Map<string, Veranstaltung>();
  for (const v of liste) {
    const schluessel = [v.titel.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(), v.beginn, (v.ort ?? "").toLowerCase(), v.gemeinde ?? ""].join("|");
    if (!gesehen.has(schluessel)) gesehen.set(schluessel, v);
  }
  return [...gesehen.values()];
}
