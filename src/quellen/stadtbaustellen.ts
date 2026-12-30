import { abrufen, nurText } from "../abruf.ts";
import type { Baustelle, Punkt } from "../modell.ts";
import { ausBerlin } from "../zeit.ts";

type Eigenschaften = Record<string, string | number | null | undefined>;
interface Form {
  type: string;
  coordinates?: unknown;
  geometries?: Form[];
}
interface Merkmal {
  properties: Eigenschaften;
  geometry: Form | null;
}
interface Angabe {
  nummer: string;
  strasse: string;
  abschnitt: string;
  titel: string;
  sperrung: Baustelle["sperrung"];
  beginn: string | null;
  ende: string | null;
  linien: Punkt[][];
}

const ADRESSEN = {
  berlin: "https://api.viz.berlin.de/daten/baustellen_sperrungen_viz.json",
  muenchen: "https://geoportal.muenchen.de/geoserver/mor_wfs/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=mor_wfs:baustellen_opendata&outputFormat=application/json&srsName=EPSG:4326",
  dortmund: "https://open-data.dortmund.de/api/v2/catalog/datasets/fb66-baustellen-tagesaktuell/exports/json",
  rostock: "https://geo.sv.rostock.de/download/opendata/baustellen/baustellen.json",
};

export const berlinBaustellenHolen = async (jetzt: Date) => berlinBaustellenLesen(await abrufen(ADRESSEN.berlin), jetzt);
export const muenchenBaustellenHolen = async (jetzt: Date) => muenchenBaustellenLesen(await abrufen(ADRESSEN.muenchen, 40000), jetzt);
export const dortmundBaustellenHolen = async (jetzt: Date) => dortmundBaustellenLesen(await abrufen(ADRESSEN.dortmund), jetzt);
export const rostockBaustellenHolen = async (jetzt: Date) => rostockBaustellenLesen(await abrufen(ADRESSEN.rostock), jetzt);

const OFFENES_ENDE_AB = "2050";
const ausgeschrieben = (strasse: string) => strasse.replace(/(?<=\p{L})str\.(?!\p{L})/gu, "straße").replace(/(?<!\p{L})Str\.(?!\p{L})/gu, "Straße");

function bauen(ort: string, link: string, jetzt: Date, a: Angabe): Baustelle[] {
  if (!a.linien.length || (a.ende && new Date(a.ende) <= jetzt)) return [];
  const ende = a.ende && a.ende < OFFENES_ENDE_AB ? a.ende : null;
  const beginn = a.beginn ?? jetzt.toISOString();
  return [
    {
      id: `${ort}-${a.nummer}`,
      bereich: "baustellen",
      ort,
      titel: a.titel,
      beginn,
      ende,
      ganztaegig: true,
      koordinaten: a.linien[0]![0]!,
      quelle: `${ort}-baustellen`,
      originallink: link,
      abgerufenAm: jetzt.toISOString(),
      strasse: ausgeschrieben(a.strasse),
      abschnitt: a.abschnitt,
      richtungen: [],
      sperrung: a.sperrung,
      geplant: new Date(beginn) > jetzt,
      kurz: false,
      linien: a.linien,
    },
  ];
}

const merkmale = (text: string, pflicht: string): Merkmal[] => {
  const liste = (JSON.parse(text) as { features?: Merkmal[] }).features;
  if (!liste || (liste.length && !(pflicht in liste[0]!.properties))) throw new Error("Unbekannter Aufbau der Baustellendaten");
  return liste;
};
const wert = (e: Eigenschaften, feld: string) => nurText(e[feld]);
const grossAnfang = (text: string) => text.slice(0, 1).toLocaleUpperCase("de") + text.slice(1);

function ortszeit(text: string, tagesende = false): string | null {
  const t = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(text);
  if (!t) return null;
  if (/(Z|[+-]\d{2}:\d{2})$/.test(text)) return new Date(text).toISOString();
  return ausBerlin(+t[1]!, +t[2]!, +t[3]!, t[4] ? +t[4] : tagesende ? 23 : 0, t[5] ? +t[5] : tagesende ? 59 : 0).toISOString();
}

function linien(form: Form | null): Punkt[][] {
  if (!form) return [];
  if (form.type === "GeometryCollection") {
    const teile = (form.geometries ?? []).flatMap(linien);
    const strecken = teile.filter((l) => l.length > 1);
    return strecken.length ? strecken : teile;
  }
  const k = form.coordinates;
  if (form.type === "Point") return [[k as Punkt]];
  if (form.type === "LineString") return [k as Punkt[]];
  if (form.type === "MultiLineString") return k as Punkt[][];
  if (form.type === "Polygon") return [[mitte((k as Punkt[][])[0]!)]];
  if (form.type === "MultiPolygon") return [[mitte((k as Punkt[][][])[0]![0]!)]];
  return [];
}

function mitte(ring: Punkt[]): Punkt {
  const summe = ring.reduce(([x, y], p) => [x + p[0], y + p[1]] as Punkt, [0, 0]);
  return [summe[0] / ring.length, summe[1] / ring.length];
}

const ersterSatz = (text: string) => text.split(/(?<=(?<!\b(?:ca|Nr|Str|bzw|z|u|St|Dr|Hs|km))\.)\s+(?=\p{Lu})/u)[0]!.replace(/\.$/, "");

export function berlinBaustellenLesen(text: string, jetzt: Date): Baustelle[] {
  return merkmale(text, "severity").flatMap(({ properties: e, geometry }) => {
    const zeit = (e as unknown as { validity?: { from?: string; to?: string } }).validity;
    const schwere = wert(e, "severity");
    return bauen("berlin", "https://viz.berlin.de/", jetzt, {
      nummer: wert(e, "id").replace(/\W+/g, "-"),
      strasse: wert(e, "street"),
      abschnitt: wert(e, "section"),
      titel: grossAnfang(ersterSatz(wert(e, "content")).replace(/^Vollsperrung,\s*/, "")) || wert(e, "subtype"),
      sperrung: schwere === "Vollsperrung" ? "voll" : schwere === "Fahrtrichtungssperrung" ? "richtung" : "keine",
      beginn: ortszeit(zeit?.from ?? ""),
      ende: ortszeit(zeit?.to ?? "", true),
      linien: linien(geometry),
    });
  });
}

const deutscherTag = (text: string) => text.replace(/^(\d{2})\.(\d{2})\.(\d{4})(?: (\d{2}:\d{2}))?.*$/, (_, t, m, j, uhr) => `${j}-${m}-${t}${uhr ? `T${uhr}` : ""}`);
const NUR_FUSS = /geh|fu(ß|ss)|park|rad(weg|fahr)|haltverbot|gerüst/i;

function muenchenSperrung(folgen: string): Baustelle["sperrung"] | null {
  const teile = folgen.split(/,|\s-\s/).map((t) => t.trim());
  if (teile.some((t) => /voll(e )?sperr/i.test(t) && !NUR_FUSS.test(t) && !/zeitweise|kurzzeitig/i.test(t))) return "voll";
  if (/einbahn|richtung gesperrt/i.test(folgen)) return "richtung";
  if (/halbseit|auf eine spur|einspurig/i.test(folgen)) return "halb";
  return /zeitweise vollsperr|wegfall einer fahrspur|spur(en)? (entf|gesperrt)|umleitung(?! (von )?(fu|geh|zu fu))|fahrbahn gesperrt/i.test(folgen) ? "keine" : null;
}

export function muenchenBaustellenLesen(text: string, jetzt: Date): Baustelle[] {
  return merkmale(text, "strasse_hausnr").flatMap(({ properties: e, geometry }, i) => {
    const strasse = wert(e, "strasse_hausnr");
    const folgen = wert(e, "beeintraechtigung");
    const sperrung = muenchenSperrung(folgen);
    if (e.art !== "Baumaßnahme" || !strasse || !sperrung || !/Fahrbahn/.test(wert(e, "betroffene_bereiche"))) return [];
    const titel = wert(e, "beschreibung").replace(/Baustellen-?\s?[Ee]inrichtungsfläche/g, "Baustelle");
    return bauen("muenchen", "https://stadt.muenchen.de/infos/baustellen-verkehr-muenchen.html", jetzt, {
      nummer: String(i),
      strasse,
      abschnitt: "",
      titel: titel.length > 90 || !titel || /\p{Ll}\.\p{L}|\+|\bBE\b/u.test(titel) ? "Bauarbeiten" : grossAnfang(titel),
      sperrung,
      beginn: ortszeit(deutscherTag(wert(e, "beginn_datum_kombiniert"))),
      ende: ortszeit(deutscherTag(wert(e, "ende_datum_kombiniert")), true),
      linien: linien(geometry),
    });
  });
}

function dortmunderTitel(teile: string[]): string {
  const ohneSperrung = teile.map((t) => t.replace(/,?\s*(vollsperrung|halbs(eitige|\.)\s*Sp(errung|\.)?)/gi, "").replace(/\b(mit |m\. ?)LSA\b/g, "mit Ampel").replace(/\b(HVST|NotMaßnahme)\b/g, "").replace(/\s+/g, " ").trim());
  return grossAnfang(ohneSperrung.filter((t) => t && t !== "mit Ampel").join(", ").replace(/, \(/g, " (")) || "Bauarbeiten";
}

export function dortmundBaustellenLesen(text: string, jetzt: Date): Baustelle[] {
  const liste = JSON.parse(text) as (Eigenschaften & { geografische_koordinate?: unknown })[];
  if (!Array.isArray(liste) || (liste.length && !("art_der_baumassnahme" in liste[0]!))) throw new Error("Unbekannter Aufbau der Dortmunder Baustellendaten");
  return liste.flatMap((e, i) => {
    const ort = e.geografische_koordinate as { lon: number; lat: number } | null | undefined;
    const [strasse = "", ...folgen] = wert(e, "art_der_baumassnahme").split(/\s+-\s+|\s*\/{2,}\s*|\s+\/\s+/).filter(Boolean);
    const alles = `${folgen.join(", ")} ${wert(e, "einschrankung")}`;
    return bauen("dortmund", "https://open-data.dortmund.de/explore/dataset/fb66-baustellen-tagesaktuell/", jetzt, {
      nummer: String(i),
      strasse,
      abschnitt: wert(e, "stadtbezirk"),
      titel: dortmunderTitel(folgen),
      sperrung: /vollsperr/i.test(alles) ? "voll" : /einbahn|fahrtrichtung/i.test(alles) ? "richtung" : /halbseit|halbs\./i.test(alles) ? "halb" : "keine",
      beginn: ortszeit(wert(e, "von")),
      ende: ortszeit(wert(e, "bis"), true),
      linien: ort ? [[[ort.lon, ort.lat]]] : [],
    });
  });
}

export function rostockBaustellenLesen(text: string, jetzt: Date): Baustelle[] {
  return merkmale(text, "verkehrsbeeintraechtigungen").flatMap(({ properties: e, geometry }) => {
    const folgen = wert(e, "verkehrsbeeintraechtigungen");
    if (!/Vollsperrung|halbseitige|Verkehrsraum/.test(folgen)) return [];
    const [von, nach] = [wert(e, "von"), wert(e, "nach")].map((t) => ausgeschrieben(t.replace(/\s*\(\d+\)/g, ""))) as [string, string];
    const strecke = von && nach && von !== nach ? `${von} bis ${nach}` : von;
    return bauen("rostock", "https://www.opendata-hro.de/dataset/baustellen", jetzt, {
      nummer: wert(e, "uuid"),
      strasse: wert(e, "strasse_name"),
      abschnitt: /^\d/.test(strecke) ? `Hausnummer ${strecke}` : strecke,
      titel: grossAnfang((wert(e, "baumassnahme") || wert(e, "sparte") || "Bauarbeiten").replace(/\s*-\s?(BE-Fläche|urspr\.).*$/, "")),
      sperrung: /Vollsperrung/.test(folgen) ? "voll" : /halbseitige/.test(folgen) ? "halb" : "keine",
      beginn: ortszeit(wert(e, "baubeginn")),
      ende: ortszeit(wert(e, "bauende"), true),
      linien: linien(geometry),
    });
  });
}
