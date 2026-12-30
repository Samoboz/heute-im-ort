import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { BereichName } from "../src/modell.ts";
import type { Stamm } from "./stamm.ts";

interface Fund {
  p: number;
  url: string;
  text: string;
  wo: "startseite" | "sitemap";
}
interface Ergebnis {
  start: string | null;
  status: number | string | null;
  funde: Partial<Record<BereichName, Fund>>;
}
interface Verweis {
  url: string;
  text: string;
}
interface Regeln {
  regeln: [erlaubt: boolean, muster: string][];
  karten: string[];
}

const BEREICHE: BereichName[] = ["muell", "baustellen", "veranstaltungen"];
const GLEICHZEITIG = 48;
const HOECHSTENS_MS = 45000;
const PASSEND: Record<BereichName, [RegExp, number][]> = {
  muell: [
    [/abfallkalender|abfuhrkalender|m(ü|ue)llkalender|abfuhrtermine|abfalltermine|abfuhrplan|m(ü|ue)llabfuhr|abfallabfuhr|entsorgungskalender/i, 5],
    [/abfall|m(ü|ue)ll\b|m(ü|ue)llentsorgung/i, 3],
    [/entsorgung|wertstoff/i, 1],
  ],
  baustellen: [
    [/baustellen(kalender|info|übersicht|uebersicht|karte|plan)?\b|verkehrsbehinderung|stra(ß|ss)ensperrung|sperrungen/i, 5],
    [/baustelle|baumaßnahmen|verkehrshinweise|verkehrsinfo/i, 2],
  ],
  veranstaltungen: [
    [/veranstaltungskalender|eventkalender/i, 6],
    [/^\s*(alle |aktuelle )?veranstaltungen\s*$/i, 5],
    [/veranstaltungen|events?\b/i, 3],
    [/terminkalender|\btermine\b|was ist los/i, 1],
  ],
};
const UNPASSEND: Record<BereichName, RegExp> = {
  muell: /abwasser|kanal|winterdienst|stellen(angebot|ausschreibung)|\.pdf|satzung|gebühr|vermeidung|wilde|kriegs|verschieb|vorgezogen|weihnacht|feiertag|meldung|grünabfall|gruenabfall|windel|container|sperrm|schadstoff|elektro|biotonne|praktik|ausbildung/i,
  baustellen: /\.pdf|baustellen(schild|verordnung|einrichtung)|ausschreib|baustellenführung|im bild|glasfaser|meldungen|pressemit|neubaugebiet|richtfest/i,
  veranstaltungen: /\.pdf|anmeld|melden|eintragen|raum|räume|archiv|rückblick|genehmig|anzeige|sicherheit|gremien|sitzung|abgesagt|rathaus.*termin|terminvereinbarung|terminbuchung|online-termin/i,
};

const roh = (name: string) => new URL(`./roh/${name}`, import.meta.url);
const lesen = <T>(name: string): T => JSON.parse(readFileSync(roh(name), "utf8")) as T;

async function holen(url: string, zeit = 12000, groesse = 4e6) {
  const antwort = await fetch(url, {
    headers: { "user-agent": "city-overview/1.0", accept: "text/html,application/xml;q=.9,*/*;q=.5", "accept-language": "de" },
    signal: AbortSignal.timeout(zeit),
  });
  const inhalt = Buffer.from(await antwort.arrayBuffer()).subarray(0, groesse);
  const schrift = antwort.headers.get("content-type")?.match(/charset=([\w-]+)/i)?.[1] ?? inhalt.subarray(0, 2500).toString("latin1").match(/charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
  let text: string;
  try {
    text = new TextDecoder(schrift).decode(inhalt);
  } catch {
    text = inhalt.toString("utf8");
  }
  return { ok: antwort.ok, status: antwort.status, url: antwort.url, text };
}

const bekannteRegeln = new Map<string, Promise<Regeln>>();

function regelnHolen(herkunft: string): Promise<Regeln> {
  const vorhanden = bekannteRegeln.get(herkunft);
  if (vorhanden) return vorhanden;
  const neu = holen(`${herkunft}/robots.txt`, 7000, 2e5)
    .then((a) => (a.ok && !/<html/i.test(a.text) ? regelnLesen(a.text) : { regeln: [], karten: [] }))
    .catch(() => ({ regeln: [], karten: [] }));
  bekannteRegeln.set(herkunft, neu);
  return neu;
}

function regelnLesen(text: string): Regeln {
  const ergebnis: Regeln = { regeln: [], karten: [] };
  let gilt = false;
  let vorherName = false;
  for (const zeile of text.split(/\r?\n/)) {
    const [, feld, wert] = zeile.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!feld || wert === undefined) continue;
    const art = feld.toLowerCase();
    if (art === "sitemap") ergebnis.karten.push(wert);
    else if (art === "user-agent") {
      gilt = (vorherName && gilt) || wert === "*";
      vorherName = true;
    } else {
      vorherName = false;
      if (gilt && wert && (art === "allow" || art === "disallow")) ergebnis.regeln.push([art === "allow", wert]);
    }
  }
  return ergebnis;
}

async function erlaubt(url: string): Promise<boolean> {
  const { origin, pathname, search } = new URL(url);
  const { regeln } = await regelnHolen(origin);
  let staerkste: [boolean, string] = [true, ""];
  for (const [darf, muster] of regeln) {
    const ausdruck = new RegExp(`^${muster.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}`);
    if (ausdruck.test(pathname + search) && (muster.length > staerkste[1].length || (muster.length === staerkste[1].length && darf))) staerkste = [darf, muster];
  }
  return staerkste[0];
}

const UMLAUTE: [RegExp, string][] = [[/&nbsp;|&#160;/g, " "], [/&amp;/g, "&"], [/&uuml;|&#252;/g, "ü"], [/&auml;|&#228;/g, "ä"], [/&ouml;|&#246;/g, "ö"], [/&szlig;|&#223;/g, "ß"], [/&shy;|\u00ad/g, ""]];
const klartext = (html: string) => UMLAUTE.reduce((t, [von, nach]) => t.replace(von, nach), html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function verweiseLesen(html: string, basis: string): Verweis[] {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].flatMap(([, merkmale = "", inhalt = ""]) => {
    const ziel = merkmale.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const titel = merkmale.match(/(?:title|aria-label)\s*=\s*"([^"]*)"/i)?.[1] ?? "";
    try {
      const url = new URL(klartext(ziel?.[1] ?? ziel?.[2] ?? ziel?.[3] ?? ""), basis);
      if (!/^https?:$/.test(url.protocol)) return [];
      url.hash = "";
      return [{ url: url.href, text: (klartext(inhalt) || klartext(titel)).slice(0, 120) }];
    } catch {
      return [];
    }
  });
}

function pfadtext(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/%(?![0-9a-f]{2})/gi, "")).replace(/[-_/]/g, " ");
  } catch {
    return "";
  }
}

function besterFund(bereich: BereichName, verweise: Verweis[], wo: Fund["wo"]): Fund | null {
  let bester: Fund | null = null;
  for (const { url, text } of verweise) {
    if (UNPASSEND[bereich].test(text) || UNPASSEND[bereich].test(url)) continue;
    const pfad = pfadtext(url);
    let p = 0;
    for (const [muster, wert] of PASSEND[bereich]) {
      if (muster.test(text)) p = Math.max(p, wert + 0.5);
      if (muster.test(pfad)) p = Math.max(p, wert - 0.5);
    }
    if (p <= 0) continue;
    p -= (text.length > 60 ? 1.5 : 0) + Math.min(1, pfad.length / 200);
    if (p > (bester?.p ?? 0.4)) bester = { p, url, text, wo };
  }
  return bester;
}

async function sitemapLesen(start: string): Promise<Verweis[]> {
  const { origin } = new URL(start);
  const karten = [...new Set([...(await regelnHolen(origin)).karten, `${origin}/sitemap.xml`])].slice(0, 3);
  const adressen: string[] = [];
  for (let gelesen = 0; karten.length && gelesen < 6; gelesen++) {
    const karte = karten.shift()!;
    try {
      if (!(await erlaubt(karte))) continue;
      const antwort = await holen(karte, 10000, 6e6);
      if (!antwort.ok || !/<(urlset|sitemapindex)/i.test(antwort.text)) continue;
      const orte = [...antwort.text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+)/gi)].map((m) => klartext(m[1]!));
      if (/<sitemapindex/i.test(antwort.text)) karten.push(...orte.filter((o) => !/news|image|bild|post|artikel|press/i.test(o)).slice(0, 4));
      else adressen.push(...orte);
    } catch {
      continue;
    }
  }
  return adressen.map((url) => ({ url, text: "" }));
}

async function seitePruefen(web: string | null): Promise<Ergebnis> {
  const ergebnis: Ergebnis = { start: null, status: null, funde: {} };
  if (!web) return ergebnis;
  let text = "";
  for (const adresse of new Set([web.replace(/^http:/, "https:"), web])) {
    try {
      if (!(await erlaubt(adresse))) return { ...ergebnis, status: "robots" };
      const antwort = await holen(adresse);
      ergebnis.status = antwort.status;
      if (!antwort.ok) continue;
      ergebnis.start = antwort.url;
      text = antwort.text;
      break;
    } catch (fehler) {
      ergebnis.status = (fehler as Error).name;
    }
  }
  if (!ergebnis.start) return ergebnis;
  const verweise = verweiseLesen(text, ergebnis.start);
  for (const b of BEREICHE) {
    const fund = besterFund(b, verweise, "startseite");
    if (fund) ergebnis.funde[b] = fund;
  }
  const schwach = BEREICHE.filter((b) => (ergebnis.funde[b]?.p ?? 0) < 2.5);
  if (!schwach.length) return ergebnis;
  const weitere = await sitemapLesen(ergebnis.start);
  for (const b of schwach) {
    const fund = besterFund(b, weitere, "sitemap");
    if (fund && fund.p > (ergebnis.funde[b]?.p ?? 0)) ergebnis.funde[b] = fund;
  }
  return ergebnis;
}

const ziel = roh("links.json");
const links = existsSync(ziel) ? lesen<{ stadt: Record<string, Ergebnis>; kreis: Record<string, Ergebnis> }>("links.json") : { stadt: {}, kreis: {} };
const alle = [...lesen<Stamm[]>("stamm.json"), ...lesen<Stamm[]>("gemeinden.json")];
const offen = [
  ...alle.filter((s) => !links.stadt[s.id]).map((s) => ({ art: "stadt" as const, schluessel: s.id, web: s.web })),
  ...[...new Set(alle.map((s) => s.kreisWeb))].filter((w): w is string => w !== null && !links.kreis[w]).map((w) => ({ art: "kreis" as const, schluessel: w, web: w })),
];
const gesamt = offen.length;
let fertig = 0;

function sichern(): void {
  writeFileSync(roh("links.json.neu"), JSON.stringify(links));
  renameSync(roh("links.json.neu"), ziel);
}

async function arbeiten(): Promise<void> {
  for (let a = offen.shift(); a; a = offen.shift()) {
    const zuLange = new Promise<Ergebnis>((ende) => setTimeout(() => ende({ start: null, status: "zeit", funde: {} }), HOECHSTENS_MS).unref());
    links[a.art][a.schluessel] = await Promise.race([seitePruefen(a.web), zuLange]).catch((f: Error): Ergebnis => ({ start: null, status: f.name, funde: {} }));
    if (++fertig % 400 === 0) {
      sichern();
      console.log(`${fertig} von ${gesamt}`);
    }
  }
}

await Promise.all(Array.from({ length: GLEICHZEITIG }, arbeiten));
sichern();
for (const art of ["stadt", "kreis"] as const) {
  const werte = Object.values(links[art]);
  console.log(art, werte.length, "erreichbar", werte.filter((w) => w.start).length, ...BEREICHE.flatMap((b) => [b, werte.filter((w) => w.funde[b]).length]));
}
process.exit(0);
