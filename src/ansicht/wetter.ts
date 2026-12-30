import type { Lage, Stadt, Warnung, Wetter, Wetterstunde } from "../modell.ts";
import { sonnenstand } from "../sonne.ts";
import { berlinDatum, berlinStunde, datumText } from "../zeit.ts";
import { fehlt, quellenzeile, wettersymbol } from "./bausteine.ts";
import { regenSatz } from "./heute.ts";
import { grad, html, standText, zahl, ZUSTAND } from "./text.ts";

const uhr = (h: Wetterstunde) => berlinStunde(new Date(h.zeit));
const regenText = (mm: number) => (mm >= 0.1 ? `${zahl(mm)} mm Regen` : "trocken");

function verlauf(stadt: Stadt, stunden: Wetterstunde[], heute: string, breite: number, hoehe: number, klasse: string): string {
  const schmal = breite < 600;
  const schritt = breite / stunden.length;
  const boden = hoehe - 30;
  const regenOben = hoehe * 0.62;
  const [oben, unten] = [40, hoehe * 0.46];
  const werte = stunden.map((h) => h.temperatur);
  const spanne = Math.max(6, Math.max(...werte) - Math.min(...werte));
  const mitte = (Math.max(...werte) + Math.min(...werte)) / 2;
  const punkte = werte.map((t, i) => [(i + 0.5) * schritt, unten - ((t - mitte) / spanne + 0.5) * (unten - oben)] as const);
  const kurve = punkte.map(([x, y], i) => {
    if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
    const [vx, vy] = punkte[i - 1]!;
    const m = ((vx + x) / 2).toFixed(1);
    return `C${m} ${vy.toFixed(1)} ${m} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  const nacht = stunden.map((h, i) =>
    sonnenstand(new Date(new Date(h.zeit).getTime() + 1800000), stadt.lat, stadt.lon).hoehe > -0.8 ? "" : `<rect class="nacht" x="${(i * schritt).toFixed(1)}" width="${(schritt + 0.5).toFixed(1)}" height="${boden}"/>`,
  );
  const groesster = Math.max(1, ...stunden.map((h) => h.regen));
  const b = Math.min(24, schritt - 3);
  const balken = stunden.map((h, i) => {
    if (h.regen < 0.05) return "";
    const hoch = Math.max(3, (h.regen / groesster) * (boden - regenOben));
    return `<path class="balken" d="M${(i * schritt + (schritt - b) / 2).toFixed(1)} ${boden}v${(3 - hoch).toFixed(1)}q0-3 3-3h${(b - 6).toFixed(1)}q3 0 3 3V${boden}z"/>`;
  });
  const staerkste = stunden.reduce((a, h, i) => (h.regen > stunden[a]!.regen ? i : a), 0);
  const uhren = stunden.map((h, i) => (i > (schmal ? 3 : 1) && uhr(h) % (schmal ? 4 : 3) === 0 ? `<text class="uhr" x="${((i + 0.5) * schritt).toFixed(1)}" y="${hoehe - 9}">${uhr(h)}</text>` : ""));
  const gradzahlen = [0, 6, 12, 18, 23].filter((i) => punkte[i]).map((i) => `<text class="gradzahl" x="${Math.min(breite - 16, Math.max(16, punkte[i]![0])).toFixed(1)}" y="${(punkte[i]![1] - 12).toFixed(1)}">${grad(werte[i]!)}</text>`);
  const texte = stunden.map((h, i) => `${i ? `${uhr(h)} Uhr` : "Jetzt"}: ${grad(h.temperatur)}, ${regenText(h.regen)}`);
  return `<svg class="verlauf ${klasse}" viewBox="0 0 ${breite} ${hoehe}" data-stunden="${html(JSON.stringify(texte))}" role="img" aria-label="Temperatur und Regen der nächsten 24 Stunden. ${html(regenSatz(stunden, heute))} Alle Werte stehen in der Tabelle darunter.">
${nacht.join("")}<text class="achse" x="8" y="18">Temperatur</text><text class="achse" x="8" y="${(regenOben - 26).toFixed(1)}">Regen je Stunde</text>
${balken.join("")}<path class="boden" d="M0 ${boden}H${breite}"/><path class="kurve" d="${kurve.join("")}"/>${gradzahlen.join("")}
${stunden[staerkste]!.regen >= 0.1 ? `<text class="mm" x="${Math.min(breite - 26, Math.max(26, (staerkste + 0.5) * schritt)).toFixed(1)}" y="${(regenOben - 8).toFixed(1)}">${zahl(stunden[staerkste]!.regen)} mm</text>` : ""}
<text class="uhr jetzt" x="4" y="${hoehe - 9}">jetzt</text>${uhren.join("")}<rect class="zeile" x="-99" width="${schritt.toFixed(2)}" height="${boden}"/></svg>`;
}

function tage(w: Wetter, heute: string): string {
  const tief = Math.min(...w.tage.map((t) => t.tiefst));
  const hoch = Math.max(...w.tage.map((t) => t.hoechst));
  const stelle = (t: number) => `${(((t - tief) / Math.max(1, hoch - tief)) * 100).toFixed(1)}%`;
  const zeilen = w.tage.map(
    (t, i) =>
      `<tr><th scope="row">${i || t.datum !== heute ? datumText(t.datum, { weekday: "short" }).replace(".", "") : "Heute noch"}</th><td class="zustand">${wettersymbol(t.zustand)}<span>${ZUSTAND[t.zustand] ?? "bedeckt"}</span></td><td class="mm">${t.regen >= 0.1 ? `${zahl(t.regen)} mm` : "trocken"}</td><td class="grad">${grad(t.tiefst)}</td><td class="spanne" aria-hidden="true"><span><i style="left:${stelle(t.tiefst)};right:${stelle(hoch + tief - t.hoechst)}"></i></span></td><td class="grad">${grad(t.hoechst)}</td></tr>`,
  );
  return `<table class="tage"><caption class="versteckt">Wetter der nächsten sieben Tage</caption><thead class="versteckt"><tr><th>Tag</th><th>Wetter</th><th>Regen</th><th>Tiefst</th><th>Spanne</th><th>Höchst</th></tr></thead><tbody>${zeilen.join("")}</tbody></table>`;
}

function stundenTabelle(stunden: Wetterstunde[]): string {
  const zeilen = stunden.map((h, i) => `<tr><th scope="row">${i ? `${uhr(h)} Uhr` : "Jetzt"}</th><td>${grad(h.temperatur)}</td><td>${regenText(h.regen)}</td><td>${ZUSTAND[h.zustand] ?? "bedeckt"}</td></tr>`);
  return `<details class="tabelle"><summary>Alle Stunden als Tabelle</summary><table><thead><tr><th>Zeit</th><th>Grad</th><th>Regen</th><th>Himmel</th></tr></thead><tbody>${zeilen.join("")}</tbody></table></details>`;
}

export const istLeicht = (w: Warnung) => w.stufe === "minor";

export function warnungen(stadt: Stadt, lage: Lage, jetzt = new Date()): string {
  const { wert: liste, stand, stoerung } = lage.warnungen;
  if (!liste) return fehlt("Die Wetterwarnungen", lage.warnungen);
  const gueltig = liste.filter((w) => !w.ende || new Date(w.ende) > jetzt);
  const alt = stoerung ? ` Stand: ${standText(stand!)}, neuere Warnungen kommen gerade nicht an.` : "";
  if (!gueltig.length) return `<p class="keinewarnung">Keine amtliche Wetterwarnung für ${html(stadt.name)}.${alt}</p>`;
  return gueltig.map((w) => `<div class="warnung${istLeicht(w) ? " leicht" : ""}"${istLeicht(w) ? "" : ` role="alert"`}><strong>${html(w.titel)}</strong><p>${html(w.text)}</p></div>`).join("") + (alt ? `<p class="keinewarnung">${alt}</p>` : "");
}

function notfaelle(stadt: Stadt, lage: Lage): string {
  const { wert: liste } = lage.notfall;
  if (!liste) return lage.notfall.stoerung ? `<p class="keinewarnung">Meldungen vom Katastrophenschutz sind gerade nicht erreichbar. <a href="https://warnung.bund.de/meldungen" rel="noopener">Direkt nachsehen</a></p>` : "";
  if (!liste.length) return "";
  const gebiet = stadt.kreis && !stadt.ags.endsWith("000") ? html(stadt.kreis) : html(stadt.name);
  const zeilen = liste.slice(0, 5).map((n) => `<li${n.ernst ? ` class="ernst"` : ""}><strong>${html(n.titel)}</strong><span>${html(n.absender)}, seit ${datumText(berlinDatum(new Date(n.seit)), { day: "numeric", month: "long" })}</span></li>`);
  return `<div class="notfall"><h3>Meldungen vom Bevölkerungsschutz</h3><p>Für das Gebiet ${gebiet}, ob dein Ort betroffen ist, steht in der Meldung.</p><ul>${zeilen.join("")}</ul><a href="https://warnung.bund.de/meldungen" rel="noopener">Alle Meldungen im Wortlaut lesen</a></div>`;
}

export function wetterbereich(stadt: Stadt, lage: Lage, heute: string): string {
  const w = lage.wetter.wert;
  const quelle = `Quelle: <a href="https://www.dwd.de/">Deutscher Wetterdienst</a>, über Bright Sky aufbereitet.`;
  const verlaufsstunden = w?.stunden.slice(0, 24) ?? [];
  const inhalt = w
    ? `<p class="jetzt">${wettersymbol(w.jetzt.zustand)}<span id="ablesen" data-jetzt="${html(`Jetzt: ${grad(w.jetzt.temperatur)}, ${ZUSTAND[w.jetzt.zustand] ?? "bedeckt"}`)}">Jetzt: ${grad(w.jetzt.temperatur)}, ${ZUSTAND[w.jetzt.zustand] ?? "bedeckt"}</span></p>
<div class="zweispaltig"><div>${verlauf(stadt, verlaufsstunden, heute, 390, 250, "schmal")}${verlauf(stadt, verlaufsstunden, heute, 720, 330, "breit")}${stundenTabelle(verlaufsstunden)}</div>${tage(w, heute)}</div>`
    : fehlt("Die Wetterdaten", lage.wetter);
  return `<section id="wetter"><div class="inhalt"><h2>Wetter und Warnungen</h2>${warnungen(stadt, lage)}${notfaelle(stadt, lage)}${inhalt}${quellenzeile(quelle, lage.wetter)}</div></section>`;
}
