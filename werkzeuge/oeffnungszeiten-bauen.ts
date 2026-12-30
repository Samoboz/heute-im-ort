import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { abstandKm } from "../src/geo.ts";
import type { Ortsart, Stadt } from "../src/modell.ts";

interface Element {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
}
type Ort = [art: Ortsart, name: string, lat: number, lon: number, zeiten: string, strasse: string, web: string, stadt: string];

const NAHE_GRAD = 0.03;
const HOECHSTENS_KM = 25;
const ERSATZNAME: Record<Ortsart, string> = { apotheke: "Apotheke", wertstoffhof: "Wertstoffhof", markt: "Wochenmarkt", rathaus: "Rathaus", buecherei: "Bücherei", schwimmbad: "Schwimmbad", supermarkt: "Supermarkt", baeckerei: "Bäckerei" };
const AMTSART: Record<string, Ortsart> = { pharmacy: "apotheke", marketplace: "markt", townhall: "rathaus", library: "buecherei", recycling: "wertstoffhof" };
const LADENART: Record<string, Ortsart> = { supermarket: "supermarkt", bakery: "baeckerei" };
const ziel = new URL("../daten/oeffnungszeiten.json", import.meta.url);

const lesen = (pfad: string) => JSON.parse(readFileSync(new URL(pfad, import.meta.url), "utf8")) as unknown;
const staedte = lesen("../daten/staedte.json") as Stadt[];
const nachAgs = new Map(staedte.map((s) => [s.ags, s]));
const klein = (name: string) => name.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();
const nachName = Map.groupBy(staedte, (s) => klein(s.name));
const nachPlz = new Map((lesen("../daten/suche.json") as { plz: string[][] }).plz.map(([nummer, ...ids]) => [nummer!, ids]));
const felder = new Map<string, { lat: number; lon: number; stadt: string | undefined }[]>();
const feld = (lat: number, lon: number, hoch = 0, rechts = 0) => `${Math.floor(lat / NAHE_GRAD) + hoch}|${Math.floor(lon / NAHE_GRAD) + rechts}`;
for (const zeile of readFileSync(new URL("./roh/geonames/orte.txt", import.meta.url), "utf8").split("\n")) {
  const f = zeile.split("\t");
  if (f[6] !== "P") continue;
  const punkt: [number, number] = [Number(f[4]), Number(f[5])];
  const hier = feld(...punkt);
  felder.set(hier, [...(felder.get(hier) ?? []), { lat: punkt[0], lon: punkt[1], stadt: nachAgs.get(f[13] ?? "")?.id }]);
}

function inDeutschland(lat: number, lon: number, t: Record<string, string>): boolean {
  if (t["addr:country"] && t["addr:country"] !== "DE") return false;
  if (t["addr:postcode"] && !/^\d{5}$/.test(t["addr:postcode"])) return false;
  const telefon = t.phone ?? t["contact:phone"] ?? "";
  if (/^(\+|00)(?!49)/.test(telefon)) return false;
  if (/\.(at|ch|nl|be|lu|fr|dk|pl|cz)(\/|$)/.test(t.website ?? t["contact:website"] ?? "")) return false;
  return siedlungenBei(lat, lon).length > 0;
}

function siedlungenBei(lat: number, lon: number) {
  return [-1, 0, 1].flatMap((dy) => [-1, 0, 1].flatMap((dx) => felder.get(feld(lat, lon, dy, dx)) ?? []));
}

function stadtVon(lat: number, lon: number, t: Record<string, string>): string {
  const km = (o: { lat: number; lon: number }) => abstandKm([lon, lat], [o.lon, o.lat]);
  const benannt = (nachName.get(klein(t["addr:city"] ?? "")) ?? []).filter((s) => km(s) < HOECHSTENS_KM).sort((a, b) => km(a) - km(b))[0];
  if (benannt) return benannt.id;
  const zurPlz = nachPlz.get(t["addr:postcode"] ?? "");
  if (zurPlz?.length === 1) return zurPlz[0]!;
  return siedlungenBei(lat, lon).filter((s) => s.stadt).sort((a, b) => km(a) - km(b))[0]?.stadt ?? "";
}

const orte: Ort[] = [];
const gesehen = new Set<string>();

function uebernehmen(e: Element): void {
  const kennung = `${e.type}${e.id}`;
  const [lat, lon, t] = [e.lat ?? e.center?.lat, e.lon ?? e.center?.lon, e.tags];
  if (gesehen.has(kennung) || lat === undefined || lon === undefined || ["private", "no", "members"].includes(t.access ?? "") || !inDeutschland(lat, lon, t)) return;
  gesehen.add(kennung);
  const art = LADENART[t.shop ?? ""] ?? AMTSART[t.amenity ?? ""] ?? "schwimmbad";
  const strasse = t["addr:street"] ? [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ") : "";
  const web = t.website ?? t["contact:website"] ?? "";
  orte.push([art, t.name ?? t.brand ?? ERSATZNAME[art], Number(lat.toFixed(5)), Number(lon.toFixed(5)), t.opening_hours!, strasse, /^https?:\/\/\S+$/.test(web) ? web : "", stadtVon(lat, lon, t)]);
}

const { stand, elemente } = lesen("./roh/osm/deutschland.json") as { stand: string; elemente: Element[] };
elemente.forEach(uebernehmen);
orte.sort((a, b) => a[0].localeCompare(b[0]) || a[7].localeCompare(b[7]) || a[1].localeCompare(b[1]));
const vorlaeufig = new URL("../daten/oeffnungszeiten.json.neu", import.meta.url);
writeFileSync(vorlaeufig, `{"stand":"${stand}","orte":[\n${orte.map((o) => JSON.stringify(o)).join(",\n")}\n]}\n`);
renameSync(vorlaeufig, ziel);
console.log(Object.entries(Object.groupBy(orte, ([art]) => art)).map(([art, l]) => `${art} ${l!.length}`).join(", "));
