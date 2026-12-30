import { umkreisKm } from "../lage.ts";
import type { Lage, OffizielleSeite, OrtBaustelle, Stadt } from "../modell.ts";
import { STADTBAUSTELLEN } from "../quellen/verzeichnis.ts";
import { datumText } from "../zeit.ts";
import { fehlt, quellenzeile, verweise } from "./bausteine.ts";
import { aufzaehlen, html, zahl, zeitraumText } from "./text.ts";

const LAGEN = { voll: "Vollsperrung", laeuft: "läuft", geplant: "geplant" } as const;
type Lagename = keyof typeof LAGEN;
const LAND_UND_BUND: Record<string, OffizielleSeite> = {
  NW: { titel: "Baustellen auf Landes- und Bundesstraßen", anbieter: "Verkehr.NRW", url: "https://www.verkehr.nrw/" },
};
const KURZ = 3;
const HOECHSTENS = 60;
const FOLGE: Record<OrtBaustelle["sperrung"], string> = { voll: "", keine: "", anschluss: "Auf- oder Abfahrt gesperrt", richtung: "eine Fahrtrichtung gesperrt", halb: "halbseitig gesperrt" };

const lagename = (b: OrtBaustelle): Lagename => (b.geplant ? "geplant" : b.sperrung === "voll" ? "voll" : "laeuft");
const strassenname = (name: string) => (/^A\d+[a-z]?$/.test(name) ? `<span class="autobahn">${name}</span>` : `<strong>${html(name)}</strong>`);

function eintrag(b: OrtBaustelle, heute: string): string {
  const lage = lagename(b);
  const abschnitt = b.abschnitt && !b.titel.includes(" bis ") && !b.titel.includes("zwischen") ? b.abschnitt : "";
  const text = [b.titel, FOLGE[b.sperrung], abschnitt].filter(Boolean).join(", ");
  const richtung = b.richtungen.length ? `Richtung ${aufzaehlen(b.richtungen)}, ` : "";
  return `<li id="b${b.nummer}" tabindex="-1" class="baustelle ${lage}" data-b="${b.nummer}" data-strasse="${html(b.strasse)}" data-km="${b.km.toFixed(1)}"><button type="button" class="nr" aria-label="Baustelle ${b.nummer} auf der Karte zeigen">${b.nummer}</button><div><p class="kopf">${strassenname(b.strasse)} <span class="lage">${LAGEN[lage]}</span></p><p>${html(text)}</p><p class="neben">${html(richtung)}${zeitraumText(b, heute)}, ${b.km < 1 ? "mitten im Ort" : `${zahl(b.km, 0)}\u00a0km entfernt`}</p></div></li>`;
}

function filter(liste: OrtBaustelle[], grenze: number, versteckt: boolean): string {
  if (liste.length < 3) return "";
  const strassen = [...new Set(liste.map((b) => b.strasse))].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  return `<div class="filter" id="b-filter"${versteckt ? " hidden" : ""}><label>Straße <select id="f-strasse"><option value="">alle</option>${strassen.map((n) => `<option>${html(n)}</option>`).join("")}</select></label><label>Umkreis <select id="f-km">${[5, 10, grenze].map((k) => `<option value="${k}"${k === grenze ? " selected" : ""}>${k} km</option>`).join("")}</select></label></div>`;
}

export function baustellenbereich(stadt: Stadt, lage: Lage, heute: string): string {
  const alle = lage.baustellen.wert;
  const { fehlend } = lage.baustellen;
  const grenze = umkreisKm(stadt);
  const eigene = stadt.bereiche.baustellen.daten.flatMap((d) => STADTBAUSTELLEN[d] ?? []);
  const liste = alle?.slice(0, HOECHSTENS) ?? [];
  const viele = liste.length > KURZ + 2;
  const punkte = liste.map((b) => ({ n: b.nummer, l: lagename(b), s: b.strasse, km: Number(b.km.toFixed(1)), p: b.naechster, w: b.linien.filter((l) => l.length > 1).map((l) => l.filter((_, i) => i % 4 === 0 || i === l.length - 1)), t: `${b.strasse}: ${b.titel}` }));
  const luecke = fehlend.length ? `<p class="stoerung">Für ${html(aufzaehlen(fehlend))} bekommen wir gerade keine Daten. Dort kann es Sperrungen geben, die hier fehlen.</p>` : "";
  const nichts = !stadt.autobahnen.length && !eigene.length ? `Im Umkreis von ${grenze} km liegt keine Autobahn.` : fehlend.length ? "" : `Im Umkreis von ${grenze} km ist ${eigene.length ? "" : "auf den Autobahnen "}nichts gemeldet.`;
  const rest = (alle?.length ?? 0) - liste.length;
  const inhalt = !alle
    ? fehlt("Die Baustellen", lage.baustellen)
    : liste.length
      ? `${filter(liste, grenze, viele)}<div class="mitkarte"><div><ol class="baustellenliste${viele ? " gekuerzt" : ""}">${liste.map((b) => eintrag(b, heute)).join("")}</ol>${viele ? `<button type="button" class="mehr" id="b-mehr">Alle ${liste.length} Baustellen zeigen</button>` : ""}<p class="leer" id="b-leer" hidden>Mit diesem Filter bleibt nichts übrig. Wähle einen größeren Umkreis oder alle Straßen.</p>${rest > 0 ? `<p class="neben">${rest} weitere sind geplant oder liegen weiter weg.</p>` : ""}</div>
<figure class="kartenrahmen"><div id="karte" role="group" aria-label="Karte der Baustellen" data-mitte="${stadt.lat},${stadt.lon}" data-name="${html(stadt.name)}" data-punkte="${html(JSON.stringify(punkte))}"></div><figcaption>Karte: © <a href="https://basemap.de">basemap.de</a> / BKG (${datumText(heute, { month: "long", year: "numeric" })}), CC BY 4.0</figcaption></figure></div>`
      : nichts ? `<p class="ruhig">${nichts}</p>` : "";
  const herkunft = [...eigene.map((q) => `${html(q.anbieter)} (<a href="${q.lizenzUrl}" rel="license noopener">${q.lizenz}</a>, gekürzt)`), ...(stadt.autobahnen.length ? ["Die Autobahn GmbH des Bundes"] : [])];
  const weitere = LAND_UND_BUND[stadt.land] ? [LAND_UND_BUND[stadt.land]!] : [];
  return `<section id="baustellen"><div class="inhalt"><h2>Baustellen</h2>${luecke}${inhalt}${verweise(stadt, "baustellen", weitere, eigene.length > 0)}${lage.baustellen.stand ? quellenzeile(`Quelle: ${aufzaehlen(herkunft)}.`, lage.baustellen) : ""}</div></section>`;
}
