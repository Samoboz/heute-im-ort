import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Bereich, BereichName, OffizielleSeite, QuellenName, Stadt, Stadtbild, Wand } from "../src/modell.ts";
import type { Stamm } from "./stamm.ts";

interface Fund {
  p: number;
  url: string;
  text: string;
}

interface Seite {
  start?: string | null;
  funde: Partial<Record<BereichName, Fund>>;
}

const lesen = <T>(datei: string): T => JSON.parse(readFileSync(new URL(datei, import.meta.url), "utf8")) as T;
const wennDa = <T>(datei: string, sonst: T): T => (existsSync(new URL(datei, import.meta.url)) ? lesen<T>(datei) : sonst);

const stadtliste = lesen<Stamm[]>("./roh/stamm.json");
const gemeinden = lesen<Stamm[]>("./roh/gemeinden.json");
const stamm = [...stadtliste, ...gemeinden];
const mitStadtrecht = new Set(stadtliste);
const funde = lesen<{ stadt: Record<string, Seite>; kreis: Record<string, Seite> }>("./roh/links.json");
const kuratiert = lesen<Record<string, Record<string, { anbieter: string; url: string }>>>("./roh/kuratiert.json");
const autobahnen = wennDa<Record<string, string[]>>("./roh/autobahnen.json", {});
const bilder = wennDa<Record<string, Stadtbild>>("./roh/bilder.json", {});
const webseiten = wennDa<Record<string, string>>("./roh/webseiten.json", {});
const tote = new Set(wennDa<string[]>("./roh/tote-links.json", []));
const geprueft = lesen<{ orte: { id: string; name: string; bereiche: Record<BereichName, Bereich> }[] }>("../config/orte.json");

const TITEL: Record<BereichName, string> = {
  muell: "Abfuhrtermine",
  baustellen: "Baustellen",
  veranstaltungen: "Veranstaltungen",
};
const RESERVIERT = ["web", "bilder", "karte", "api", "teil", "staedte", "quellen", "manifest"];
const FREIE_DATEN: Record<string, Partial<Record<BereichName, QuellenName[]>>> = {
  "11000000": { baustellen: ["berlin-baustellen"] },
  "09162000": { baustellen: ["muenchen-baustellen"] },
  "05913000": { baustellen: ["dortmund-baustellen"] },
  "13003000": { baustellen: ["rostock-baustellen"] },
  "05315000": { veranstaltungen: ["koeln-veranstaltungen"] },
  "05162024": { veranstaltungen: ["neuss-veranstaltungen"] },
  "09161000": { veranstaltungen: ["ingolstadt-veranstaltungen"] },
  "09663000": { muell: ["wuerzburg-muell"] },
};
const KUERZEL: Record<BereichName, string> = { muell: "m", baustellen: "b", veranstaltungen: "v" };
const UNPASSEND: Record<BereichName, RegExp> = {
  muell: /aktuelles\/\d|newsroom|nachrichten|\/poi\/|searchtips|paten|geb(ü|ue)hr|recht|altlast|upcycling|gartenabf|bioabf|meer|ausschreib|stellen/i,
  baustellen: /aktuelles\/\d|\/news\/|\/detail\/|\/20\d\d\/|vollsperrung|umleitung[_-]|newsroom|nachrichten|baumschutz|genehmigung|abwasser|erdulden/i,
  veranstaltungen: /aktuelles\/\d|newsroom|nachrichten|haus-des-wissens|tickets\/?$/i,
};

export function kurzname(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const pfadLeer = (url: string) => new URL(url).pathname.length < 2 && !new URL(url).search;

function brauchbar(bereich: BereichName, seite: Seite | undefined): Fund | null {
  const fund = seite?.funde[bereich];
  if (!fund || fund.p < 2.4 || tote.has(fund.url)) return null;
  const text = `${decodeURIComponent(fund.url.replace(/%(?![0-9a-f]{2})/gi, ""))} ${fund.text}`;
  if (UNPASSEND[bereich].test(text)) return null;
  if (seite?.start && pfadLeer(fund.url) && new URL(fund.url).host === new URL(seite.start).host) return null;
  return fund;
}

function linksFuer(s: Stamm, bereich: BereichName, stadtrecht: boolean): OffizielleSeite[] {
  const titel = `${TITEL[bereich]} ${s.name}`;
  const hand = stadtrecht ? kuratiert[s.name]?.[KUERZEL[bereich]] : undefined;
  if (hand) return [{ titel, anbieter: hand.anbieter, url: hand.url }];
  const eigen = brauchbar(bereich, funde.stadt[s.id]);
  if (eigen) return [{ titel, anbieter: `${stadtrecht ? "Stadt" : "Gemeinde"} ${s.name}`, url: eigen.url }];
  if (bereich !== "muell" || !s.kreisWeb) return [];
  const kreis = brauchbar(bereich, funde.kreis[s.kreisWeb]);
  return kreis ? [{ titel, anbieter: s.kreis ?? "Landkreis", url: kreis.url }] : [];
}

function wandFuer(s: Stamm): Wand {
  if (["SH", "HH", "HB", "NI", "MV", "NW", "BB", "BE"].includes(s.land)) return "klinker";
  if (s.land === "BY" && !/^09[456]/.test(s.ags)) return "backstein";
  return "sandstein";
}

const kreisNachSchluessel = new Map(stamm.filter((s) => s.kreis).map((s) => [s.ags.slice(0, 5), s] as const));
const kreisname = (s: Stamm) => kurzname(s.kreis?.replace(/^(Landkreis|Kreis) /, "") ?? s.land);

function datenFuer(s: Stamm, bereich: BereichName): QuellenName[] {
  const eigene = FREIE_DATEN[s.ags]?.[bereich] ?? [];
  if (bereich === "veranstaltungen" && s.land === "RP") return ["rlp-veranstaltungen"];
  return bereich === "baustellen" ? [...eigene, "autobahn"] : eigene;
}

function alsStadt(s: Stamm, id: string): Stadt {
  const stadtrecht = mitStadtrecht.has(s);
  const nachbar = kreisNachSchluessel.get(s.ags.slice(0, 5));
  const kreisfrei = s.ags.endsWith("000") && stadtrecht;
  const kreis = kreisfrei ? null : (s.kreis ?? nachbar?.kreis ?? null);
  const kreisWeb = kreisfrei ? null : (s.kreisWeb ?? nachbar?.kreisWeb ?? null);
  const bekannt = stadtrecht && s.land === "NW" ? geprueft.orte.find((o) => o.name === s.name) : undefined;
  const bereich = (name: BereichName): Bereich =>
    bekannt
      ? { daten: bekannt.bereiche[name].daten, links: bekannt.bereiche[name].links, hinweis: bekannt.bereiche[name].hinweis }
      : { daten: datenFuer(s, name), links: linksFuer({ ...s, kreis, kreisWeb }, name, stadtrecht), hinweis: null };
  return {
    id,
    ags: s.ags,
    name: s.name,
    stadtrecht,
    land: s.land,
    kreis,
    lat: Number(s.lat.toFixed(4)),
    lon: Number(s.lon.toFixed(4)),
    einwohner: s.einwohner,
    autobahnen: autobahnen[s.id] ?? [],
    wand: wandFuer(s),
    webseite: webseiten[s.id] ?? [funde.stadt[s.id]?.start, s.web].find((w): w is string => Boolean(w) && !tote.has(w!)) ?? null,
    kreisWebseite: kreisWeb && !tote.has(kreisWeb) ? kreisWeb : null,
    bild: bilder[s.id] ?? null,
    bereiche: { muell: bereich("muell"), baustellen: bereich("baustellen"), veranstaltungen: bereich("veranstaltungen") },
  };
}

const gleichnamige = new Map<string, number>();
for (const s of stadtliste) gleichnamige.set(kurzname(s.name), (gleichnamige.get(kurzname(s.name)) ?? 0) + 1);
const vergeben = new Set(RESERVIERT);
const kennungen = new Map<Stamm, string>();
for (const s of stadtliste) {
  const basis = kurzname(s.name);
  const kreis = s.ags.endsWith("000") ? null : (s.kreis ?? kreisNachSchluessel.get(s.ags.slice(0, 5))?.kreis ?? null);
  const id = gleichnamige.get(basis)! > 1 ? `${basis}-${kreisname({ ...s, kreis })}` : basis;
  if (vergeben.has(id)) throw new Error(`Doppelter Kurzname: ${id}`);
  vergeben.add(id);
  kennungen.set(s, id);
}
for (const s of [...gemeinden].sort((a, b) => b.einwohner - a.einwohner)) {
  const basis = kurzname(s.name);
  const kreis = s.kreis ?? kreisNachSchluessel.get(s.ags.slice(0, 5))?.kreis ?? null;
  const id = [basis, `${basis}-${kreisname({ ...s, kreis })}`, `${basis}-${s.ags}`].find((k) => !vergeben.has(k))!;
  vergeben.add(id);
  kennungen.set(s, id);
}
const staedte = stamm.map((s) => alsStadt(s, kennungen.get(s)!));

const zieldatei = new URL("../daten/staedte.json", import.meta.url);
const vorlaeufig = new URL("../daten/staedte.json.neu", import.meta.url);
writeFileSync(vorlaeufig, `[\n${staedte.map((s) => JSON.stringify(s)).join(",\n")}\n]\n`);
renameSync(vorlaeufig, zieldatei);
const mit = (name: BereichName) => staedte.filter((s) => s.bereiche[name].links.length).length;
console.log(`${staedte.length} Orte, davon ${stadtliste.length} Städte, Müll ${mit("muell")}, Baustellen ${mit("baustellen")}, Veranstaltungen ${mit("veranstaltungen")}, Bilder ${staedte.filter((s) => s.bild).length}, Autobahnen ${staedte.filter((s) => s.autobahnen.length).length}`);
