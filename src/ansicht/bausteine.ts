import type { Bereich, BereichName, Lieferung, OffizielleSeite, Stadt } from "../modell.ts";
import { html, standText } from "./text.ts";

const strich = (inhalt: string) => `<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true">${inhalt}</svg>`;
const wolke = `<path d="M7 17h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 10.1 3.5 3.5 0 0 0 7 17z"/>`;
const wolkeHoch = `<path d="M7 14h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 7.1 3.5 3.5 0 0 0 7 14z"/>`;
const SYMBOLE = {
  sonne: strich(`<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>`),
  mond: strich(`<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z"/>`),
  wolke: strich(wolke),
  teils: strich(`<path d="M15.5 6.2A4 4 0 0 0 8.4 7M12 1.8v1.7M5.6 4.4l1.2 1.2M18.4 4.4l-1.2 1.2"/><path d="M7.5 19h9.6a3.6 3.6 0 0 0 .4-7.18A5.4 5.4 0 0 0 7 12.8 3.1 3.1 0 0 0 7.5 19z"/>`),
  regen: strich(`${wolkeHoch}<path d="M9 17l-1 3.5M13 17l-1 3.5M17 17l-1 3.5"/>`),
  schnee: strich(`${wolkeHoch}<path d="M8 18.5h.01M12 18.5h.01M16 18.5h.01M10 21.5h.01M14 21.5h.01"/>`),
};

export function wettersymbol(zustand: string): string {
  if (/snow|sleet|hail/.test(zustand)) return SYMBOLE.schnee;
  if (/rain|thunder/.test(zustand)) return SYMBOLE.regen;
  if (/partly/.test(zustand)) return SYMBOLE.teils;
  if (zustand === "clear-night") return SYMBOLE.mond;
  return zustand === "clear-day" ? SYMBOLE.sonne : SYMBOLE.wolke;
}

export function seitenlink(l: OffizielleSeite): string {
  return `<a class="amtlich" href="${html(l.url)}" rel="noopener"><span class="amtlich-titel">${html(l.titel)}</span><span class="amtlich-ziel">${html(l.anbieter)}, ${html(new URL(l.url).hostname.replace("www.", ""))}</span></a>`;
}

export const ortsbezeichnung = (s: Stadt) => `${s.stadtrecht ? "Stadt" : "Gemeinde"} ${s.name}`;

export function startseiteVon(stadt: Stadt): OffizielleSeite[] {
  if (stadt.webseite) return [{ titel: `Webseite von ${stadt.name}`, anbieter: ortsbezeichnung(stadt), url: stadt.webseite }];
  return stadt.kreisWebseite ? [{ titel: `Webseite vom ${stadt.kreis?.replace(/^Region /, "Kreis ") ?? "Landkreis"}`, anbieter: stadt.kreis ?? "Landkreis", url: stadt.kreisWebseite }] : [];
}

const NUR_LINK: Record<BereichName, string> = {
  muell: "Abfuhrtermine dürfen wir nur mit Freigabe übernehmen. Deshalb steht hier der Link.",
  baustellen: "Baustellen in den Straßen von ORT zeigt nur der Anbieter selbst, uns fehlt die Freigabe.",
  veranstaltungen: "Diesen Kalender dürfen wir ohne Freigabe nicht übernehmen, nur verlinken.",
};
const NICHTS: Record<BereichName, string> = {
  muell: "Eine eigene Seite mit Abfuhrterminen haben wir nicht gefunden.",
  baustellen: "Eine Übersicht der Straßenbaustellen haben wir für ORT nicht gefunden.",
  veranstaltungen: "Einen Veranstaltungskalender haben wir für ORT nicht gefunden.",
};

export function verweisteile(stadt: Stadt, name: BereichName, weitere: OffizielleSeite[] = [], eigeneDaten = false): { links: string; hinweis: string } {
  const bereich: Bereich = stadt.bereiche[name];
  const ersatz = bereich.links.length || bereich.hinweis || eigeneDaten ? [] : startseiteVon(stadt);
  const hinweis = bereich.hinweis ?? (eigeneDaten ? null : (bereich.links.length ? NUR_LINK : NICHTS)[name].replace("ORT", stadt.name));
  const links = [...bereich.links, ...ersatz, ...weitere];
  return { links: links.length ? `<div class="verweise">${links.map(seitenlink).join("")}</div>` : "", hinweis: hinweis ? `<p class="lizenz">${html(hinweis)}</p>` : "" };
}

export function verweise(...angaben: Parameters<typeof verweisteile>): string {
  const { links, hinweis } = verweisteile(...angaben);
  return links + hinweis;
}

export function quellenzeile(quelle: string, lieferung: Lieferung<unknown>): string {
  if (!lieferung.stand) return `<p class="stand">${quelle}</p>`;
  const stoerung = lieferung.stoerung ? " Die Quelle antwortet gerade nicht vollständig, das sind die letzten guten Daten." : "";
  return `<p class="stand">${quelle} Stand: ${standText(lieferung.stand)}.${stoerung}</p>`;
}

export function fehlt(was: string, lieferung: Lieferung<unknown>): string {
  return lieferung.stoerung
    ? `<p class="stoerung">${was} sind gerade nicht erreichbar. Wir versuchen es in ein paar Minuten wieder.</p>`
    : `<p class="laedt" role="status">${was} werden geladen.</p>`;
}
