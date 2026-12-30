import { LAENDER } from "../laender.ts";
import type { Ferientag, Lage, Ortsart, Stadt } from "../modell.ts";
import { type Oeffnung, istFeiertag, naechsterMorgen, oeffnungenBei, oeffnungszeitenStand, schliessenFrueher } from "../oeffnungszeiten.ts";
import { berlinDatum, datumText, tagePlus, uhrzeitText, wochentagNummer } from "../zeit.ts";
import { staedteLesen } from "../staedte.ts";
import { startseiteVon } from "./bausteine.ts";
import { aufzaehlen, gekuerzt, html, zahl } from "./text.ts";

interface Gruppe {
  art: Ortsart;
  titel: string;
  umkreis: number;
  zeige: number;
  zuerst: "nahe" | "offene" | "laengste";
  sonntags?: number;
  passt?: RegExp;
}

const GRUPPEN: Gruppe[] = [
  { art: "supermarkt", titel: "Supermärkte", umkreis: 9, zeige: 2, zuerst: "laengste" },
  { art: "baeckerei", titel: "Bäcker", umkreis: 9, zeige: 2, zuerst: "offene", sonntags: 4 },
  { art: "apotheke", titel: "Apotheken", umkreis: 9, zeige: 2, zuerst: "offene" },
  { art: "markt", titel: "Wochenmärkte", umkreis: 9, zeige: 2, zuerst: "offene" },
  { art: "wertstoffhof", titel: "Wertstoffhof", umkreis: 15, zeige: 1, zuerst: "nahe", passt: /^(?!.*(altmetall|schrott|metallhandel|verwertung|gmbh|containerdienst|tiefbau)).*/i },
  { art: "rathaus", titel: "Rathaus", umkreis: 5, zeige: 1, zuerst: "nahe", passt: /rathaus|bürger|(stadt|gemeinde|amts|samtgemeinde)(verwaltung|haus|büro)/i },
  { art: "buecherei", titel: "Bücherei", umkreis: 9, zeige: 1, zuerst: "nahe" },
  { art: "schwimmbad", titel: "Schwimmbäder", umkreis: 15, zeige: 2, zuerst: "nahe", passt: /^(?!.*(schule|verein|club|\bSV\b|\bTSV\b)).*/i },
];
const KURZ_WERKTAGS: Ortsart[] = ["supermarkt", "markt", "apotheke"];
const KURZ_SONNTAGS: Ortsart[] = ["baeckerei", "supermarkt", "apotheke"];
const NUR_IM_ORT: Ortsart[] = ["markt"];
const KETTEN: Ortsart[] = ["supermarkt", "baeckerei"];
const IN_EINER_GRUPPE: Ortsart[] = ["wertstoffhof", "rathaus", "buecherei"];
const BALD_ZU = 3600000;
const MITTAG = 12;
const HOECHSTENS_TAGE_VORAUS = 14;
const FIRMENZUSATZ = /[,\s]+(e\.?\s?K\.?|oHG|GmbH|KG|Inh\.|Inhaber).*$/i;
const NOTDIENST = "https://www.aponet.de/apotheke/notdienstsuche";

const schluss = (bis: Date) => uhrzeitText(bis).replace(/^0\u00a0Uhr$/, "Mitternacht");

export function oeffnungText(o: Pick<Oeffnung, "offen" | "bis" | "ab" | "unklar">, jetzt: Date): string {
  const heute = berlinDatum(jetzt);
  if (o.unklar && !schliessenFrueher(heute)) return "heute unklar";
  if (o.unklar && o.offen) return o.bis ? `sonst bis ${schluss(o.bis)}` : "heute unklar";
  if (o.unklar && o.ab && berlinDatum(o.ab) === heute && o.ab.getHours() >= MITTAG) return "heute unklar";
  if (o.offen) {
    if (!o.bis) return "durchgehend offen";
    const ende = schluss(o.bis);
    if (berlinDatum(o.bis) !== heute && ende !== "Mitternacht") return `offen bis morgen, ${ende}`;
    return o.bis.getTime() - jetzt.getTime() < BALD_ZU ? `schließt um ${ende}` : `offen bis ${ende}`;
  }
  if (!o.ab) return "zu";
  const tag = berlinDatum(o.ab);
  const wann = tag === heute ? "" : tag === tagePlus(heute, 1) ? "morgen, " : `${datumText(tag, tag <= tagePlus(heute, 6) ? { weekday: "short" } : { day: "numeric", month: "short" }).replace(/^(\p{L}{2})\.$/u, "$1")}, `;
  return `zu bis ${wann}${uhrzeitText(o.ab)}`;
}

export function badHatSaison(name: string, jetzt: Date): boolean {
  const monat = Number(berlinDatum(jetzt).slice(5, 7));
  return !/(frei|strand|natur|wald|see)bad/i.test(name) || /hallen|kombi/i.test(name) || (monat >= 5 && monat <= 9);
}

const LADENSCHLUSS_HEILIGABEND = 14;
const ladenschlussHeute = (tag: string) => tag.endsWith("-12-24") && wochentagNummer(tag) !== 0;
const nachLadenschluss = (jetzt: Date) => ladenschlussHeute(berlinDatum(jetzt)) && jetzt.getHours() >= LADENSCHLUSS_HEILIGABEND;

function eindeutig(orte: Oeffnung[]): Oeffnung[] {
  const kette = (o: Oeffnung) => `${o.stadt}|${o.name.split(" ")[0]!.toLowerCase()}`;
  const filialen = Map.groupBy(orte, kette);
  return orte.filter((o) => o.strasse || filialen.get(kette(o))!.length === 1);
}

function auswahl(stadt: Stadt, g: Gruppe, jetzt: Date): Oeffnung[] {
  const spaetestens = jetzt.getTime() + HOECHSTENS_TAGE_VORAUS * 86400000;
  const fremd = (o: Oeffnung) => Number(o.stadt !== stadt.id);
  const jetztOffen = (o: Oeffnung) => Number(o.offen && !o.unklar);
  const ende = (o: Oeffnung) => (g.zuerst === "laengste" && o.offen ? -(o.bis?.getTime() ?? Number.MAX_SAFE_INTEGER) : 0);
  const anfang = (o: Oeffnung) => o.ab?.getTime() ?? 0;
  const schonZu = KETTEN.includes(g.art) && nachLadenschluss(jetzt);
  const bekannte = oeffnungenBei(stadt, g.art, g.umkreis, schonZu ? naechsterMorgen(jetzt) : jetzt);
  const alle = (KETTEN.includes(g.art) ? eindeutig(bekannte) : bekannte)
    .filter((o) => !schonZu || !o.unklar)
    .filter((o) => g.art !== "supermarkt" || !o.unklar || schliessenFrueher(berlinDatum(jetzt)))
    .filter((o) => (o.offen ? o.bis !== null || KETTEN.includes(g.art) : o.ab !== null && o.ab.getTime() < spaetestens))
    .filter((o) => g.art !== "rathaus" || !fremd(o))
    .filter((o) => !g.passt || g.passt.test(o.name))
    .filter((o) => g.art !== "schwimmbad" || badHatSaison(o.name, jetzt));
  if (g.zuerst !== "nahe") alle.sort((a, b) => jetztOffen(b) - jetztOffen(a) || Number(b.offen) - Number(a.offen) || fremd(a) - fremd(b) || ende(a) - ende(b) || anfang(a) - anfang(b) || a.km - b.km);
  return alle.slice(0, wochentagNummer(berlinDatum(jetzt)) === 0 ? (g.sonntags ?? g.zeige) : g.zeige);
}

function zeile(o: Oeffnung, stadt: Stadt, jetzt: Date): string {
  const name = o.web ? `<a href="${html(o.web)}" rel="noopener">${html(o.name)}</a>` : `<strong>${html(o.name)}</strong>`;
  const nachbar = o.stadt === stadt.id ? undefined : staedteLesen().nachId.get(o.stadt)?.name;
  const lage = [o.strasse, nachbar ? `${nachbar}, etwa ${zahl(Math.max(1, o.km), 0)} km` : ""].filter(Boolean).join(", ");
  return `<li class="${o.offen && !o.unklar ? "auf" : "geschlossen"}">${name}<span class="bis">${oeffnungText(o, jetzt)}</span>${lage ? `<span class="neben">${html(lage)}</span>` : ""}</li>`;
}

export function ferienSatz(kalender: Ferientag[], heute: string, land: string): string | null {
  const wo = land === "SL" ? "im Saarland" : `in ${LAENDER[land]}`;
  const ferien = kalender.filter((k) => k.art === "ferien" && k.ende >= heute);
  const lang = (d: string) => datumText(d, { day: "numeric", month: "long" });
  const jetzt = ferien.find((k) => k.beginn <= heute);
  if (jetzt) return `Schulferien ${wo}: ${jetzt.name}${jetzt.ende === heute ? ", heute ist der letzte Tag" : ` bis ${lang(jetzt.ende)}`}.`;
  const naechste = ferien[0];
  return naechste ? `Nächste Schulferien ${wo}: ${naechste.name} ab ${lang(naechste.beginn)}.` : null;
}

export function geradeOffen(stadt: Stadt, jetzt: Date): { text: string; aufruf?: boolean } {
  const heute = berlinDatum(jetzt);
  const arten = wochentagNummer(heute) === 0 || istFeiertag(jetzt, stadt.land) ? KURZ_SONNTAGS : KURZ_WERKTAGS;
  const benannt = (o: Oeffnung, art: Ortsart) => {
    const nachbar = o.stadt === stadt.id ? "" : (staedteLesen().nachId.get(o.stadt)?.name ?? "");
    const schlicht = o.name.replace(/\s*\([^)]*\)/g, "").replace(FIRMENZUSATZ, "").trim() || o.name;
    const name = gekuerzt(art === "markt" && !/markt/i.test(schlicht) ? `Markt ${schlicht}` : schlicht, 32);
    const strasse = name.includes(o.strasse.replace(/ \d.*$/, "")) ? "" : o.strasse.replace(/ \d.*$/, "");
    const wo = nachbar ? (name.includes(nachbar) ? "" : ` in ${nachbar}`) : KETTEN.includes(art) && strasse ? ` (${strasse})` : "";
    return `${name}${wo} ${o.bis ? `bis ${schluss(o.bis)}` : "rund um die Uhr"}`;
  };
  const gefunden = new Map(arten.map((art) => [art, auswahl(stadt, GRUPPEN.find((g) => g.art === art)!, jetzt)]));
  const offene = [...gefunden].flatMap(([art, orte]) => {
    const erster = orte.find((o) => o.offen && !o.unklar && (!NUR_IM_ORT.includes(art) || o.stadt === stadt.id));
    return erster ? [benannt(erster, art)] : [];
  });
  if (offene.length) return { text: `${offene.slice(0, 2).join(", ")}.` };
  return { text: gefunden.get("apotheke")!.length ? "Keine Apotheke regulär offen, zum Notdienst" : "Notdienst-Apotheke finden", aufruf: true };
}

export function morgenFrueherSatz(kalender: Ferientag[], heute: string): string | null {
  const [morgen, danach] = [tagePlus(heute, 1), tagePlus(heute, 2)];
  if (!schliessenFrueher(morgen) || wochentagNummer(morgen) === 0) return null;
  const frei = wochentagNummer(danach) !== 0 && kalender.some((k) => k.art === "feiertag" && k.beginn <= danach && k.ende >= danach);
  const satz = ladenschlussHeute(morgen) ? "Morgen haben Geschäfte meist nur bis 14\u00a0Uhr offen" : "Morgen schließen viele früher";
  return `${satz}${frei ? `, ${datumText(danach, { weekday: "long" })} ist Feiertag` : ""}.`;
}

export function frueherSatz(jetzt: Date): string {
  if (!ladenschlussHeute(berlinDatum(jetzt))) return "Viele schließen heute früher.";
  return nachLadenschluss(jetzt) ? "Geschäfte haben meist seit 14\u00a0Uhr zu." : "Geschäfte heute meist nur bis 14\u00a0Uhr.";
}

function sondertag(jetzt: Date, land: string): string {
  const tag = berlinDatum(jetzt);
  if (ladenschlussHeute(tag)) return "An Heiligabend müssen Geschäfte meist um 14\u00a0Uhr schließen. Viele andere schließen auch früher als sonst.";
  if (schliessenFrueher(tag)) return `An ${tag.endsWith("24") ? "Heiligabend" : "Silvester"} schließen viele früher als sonst.`;
  return istFeiertag(jetzt, land) ? "Heute ist Feiertag. Die meisten haben zu, einzelne Sonderzeiten können hier fehlen." : "";
}

export function offenbereich(stadt: Stadt, lage: Lage, heute: string, jetzt = new Date()): string {
  const gruppen = GRUPPEN.map((g) => ({ ...g, orte: auswahl(stadt, g, jetzt) }));
  const block = (titel: string, orte: Oeffnung[], zusatz = "") => (orte.length || zusatz ? `<div class="offengruppe"><h3>${titel}</h3>${orte.length ? `<ul>${orte.map((o) => zeile(o, stadt, jetzt)).join("")}</ul>` : ""}${zusatz}</div>` : "");
  const aemter = gruppen.filter((g) => IN_EINER_GRUPPE.includes(g.art) && g.orte.length);
  const orteVon = (art: Ortsart) => gruppen.find((g) => g.art === art)!.orte;
  const [supermaerkte, baecker, apotheken] = [orteVon("supermarkt"), orteVon("baeckerei"), orteVon("apotheke")];
  const supermarkttitel = supermaerkte.some((o) => o.offen && !o.unklar) ? "Supermärkte, lange offen" : "Supermärkte";
  const keineOffen = apotheken.some((o) => o.offen) ? "" : apotheken.length ? "Gerade ist hier keine Apotheke regulär offen. " : "";
  const notdienst = `<p class="notdienst">${keineOffen}Nachts und an Feiertagen: <a href="${NOTDIENST}" rel="noopener">Notdienst-Apotheke finden</a></p>`;
  const hinweis = sondertag(jetzt, stadt.land);
  const ferien = ferienSatz(lage.kalender.wert ?? [], heute, stadt.land);
  const bekannt = gruppen.some((g) => g.orte.length);
  const ersatz = bekannt ? "" : startseiteVon(stadt).map((l) => `<p class="ruhig">Öffnungszeiten für ${html(stadt.name)} sind uns nicht bekannt. <a href="${html(l.url)}" rel="noopener">${html(l.titel)}</a></p>`).join("");
  const quelle = bekannt ? `<p class="stand">Öffnungszeiten: © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap-Mitwirkende</a>, ODbL. Von Freiwilligen eingetragen, Stand: ${datumText(berlinDatum(new Date(oeffnungszeitenStand())), { day: "numeric", month: "long", year: "numeric" })}.</p>` : "";
  return `<section id="offen"><div class="inhalt"><h2>Was hat offen?</h2>${hinweis ? `<p class="feiertag">${hinweis}</p>` : ""}${ersatz}<div class="offenliste">${block(supermarkttitel, supermaerkte)}${block("Bäcker", baecker)}${block("Apotheken", apotheken, notdienst)}${block("Wochenmärkte", orteVon("markt"))}${block(aufzaehlen(aemter.map((g) => g.titel)), aemter.flatMap((g) => g.orte))}${block("Schwimmbäder", orteVon("schwimmbad"))}</div>${ferien ? `<p class="ferien">${html(ferien)}</p>` : ""}${quelle}</div></section>`;
}
