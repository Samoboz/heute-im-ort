import { himmelsbild, alsCss, type Himmelsbild } from "../himmelsfarben.ts";
import { LAENDER } from "../laender.ts";
import type { Lage, Stadt, Stadtbild } from "../modell.ts";
import { sonnenstand } from "../sonne.ts";
import { datumText } from "../zeit.ts";
import { html } from "./text.ts";
import { ueberblickListe, type Zeile } from "./ueberblick.ts";

export interface Himmelslage {
  bild: Himmelsbild;
  daten: { hoehe: number; azimut: number; wolken: number; regen: number; wind: number; zustand: string };
}

export function himmelslage(ort: { lat: number; lon: number }, lage: Lage | null, jetzt: Date): Himmelslage {
  const { hoehe, azimut } = sonnenstand(jetzt, ort.lat, ort.lon);
  const w = lage?.wetter.wert;
  const wolken = w ? w.jetzt.bewoelkung : 35;
  const regen = w ? (w.stunden[0]?.regen ?? 0) : 0;
  return {
    bild: himmelsbild(hoehe, wolken),
    daten: { hoehe, azimut, wolken, regen, wind: w?.jetzt.wind ?? 8, zustand: w?.jetzt.zustand ?? "cloudy" },
  };
}

export function himmelStil({ bild }: Himmelslage): string {
  return `--oben:${alsCss(bild.oben)};--mitte:${alsCss(bild.mitte)};--unten:${alsCss(bild.unten)}`;
}

export function tageslicht({ bild }: Himmelslage): string {
  const { helligkeit, saettigung: s, ton, tonstaerke } = bild.foto;
  const hoechster = Math.max(...ton);
  const anteile = [0.2126, 0.7152, 0.0722];
  const zeilen = ton.map((t, kanal) => {
    const staerke = helligkeit * (1 - tonstaerke + (tonstaerke * t) / hoechster);
    const werte = anteile.map((a, i) => ((a * (1 - s) + (i === kanal ? s : 0)) * staerke).toFixed(3));
    return `${werte.join(" ")} 0 ${((tonstaerke * t * 0.1) / 255).toFixed(3)}`;
  });
  return `<svg class="versteckt" aria-hidden="true"><filter id="tageslicht" color-interpolation-filters="sRGB"><feColorMatrix values="${zeilen.join(" ")} 0 0 0 1 0"/></filter></svg>`;
}

export function himmelFlaeche(h: Himmelslage): string {
  return `<canvas id="himmel" aria-hidden="true" data-himmel="${html(JSON.stringify({ ...h.daten, bild: h.bild }))}"></canvas>`;
}

export const bildnachweis = (b: Stadtbild) =>
  `${html(b.motiv)}. Foto: <a href="${html(b.seite)}" rel="noopener">${html(b.autor)}</a>, ${b.lizenzUrl ? `<a href="${html(b.lizenzUrl)}" rel="license noopener">${html(b.lizenz)}</a>` : html(b.lizenz)}${b.freigestellt ? ", Himmel ersetzt" : ""}`;

export const BILDGROESSEN = "(max-width: 700px) 175vw, 100vw";

const PANORAMA_AB = 2.4;

function stadtbild(s: Stadt): string {
  const b = s.bild;
  if (!b) return `<div class="stadtbild ohne" aria-hidden="true"></div>`;
  const klein = b.datei.replace(".avif", "-klein.avif");
  return `<figure class="stadtbild${b.freigestellt ? "" : " ganz"}${b.breite / b.hoehe < PANORAMA_AB ? " seitlich" : ""}" style="--seiten:${(b.breite / b.hoehe).toFixed(3)};--mitte-x:${b.mitte}"><img src="/bilder/${b.datei}" srcset="/bilder/${klein} 960w, /bilder/${b.datei} ${b.breite}w" sizes="${BILDGROESSEN}" width="${b.breite}" height="${b.hoehe}" alt="${html(b.motiv)}" fetchpriority="high"></figure>`;
}

const ortszusatz = (s: Stadt) => s.kreis ?? (LAENDER[s.land] === s.name ? "" : LAENDER[s.land]!);

export function ortstafel(name: string, zusatz: string): string {
  const laenge = Math.max(...name.split(/[\s-]/).map((w) => w.length));
  return `<button type="button" class="ortstafel${name.length > 16 || laenge > 13 ? " lang" : ""}" id="ortstafel" aria-haspopup="dialog"><span class="ortsname">${html(name)}</span>${zusatz ? `<span class="ortszusatz">${html(zusatz)}</span>` : ""}<span class="versteckt">Anderen Ort wählen</span></button>`;
}

export function held(stadt: Stadt, lage: Lage, zeilen: Zeile[], heute: string, jetzt: Date): string {
  const himmel = himmelslage(stadt, lage, jetzt);
  return `<section id="heute" class="held${stadt.bild ? "" : " schmal"} schrift-${himmel.bild.schrift}" style="${himmelStil(himmel)}">${himmelFlaeche(himmel)}
<header class="kopf"><h1>${ortstafel(stadt.name, ortszusatz(stadt))}</h1><div class="datum"><p>${datumText(heute, { weekday: "long" })},<br>${datumText(heute, { day: "numeric", month: "long" })}</p><button type="button" class="ortswechsel"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/></svg>Ort wechseln</button></div></header>
<div class="ansage">${ueberblickListe(zeilen)}</div>${tageslicht(himmel)}${stadtbild(stadt)}<canvas id="niederschlag" aria-hidden="true"></canvas>${stadt.bild ? `<p class="bildnachweis">${bildnachweis(stadt.bild)}</p>` : ""}</section>`;
}
