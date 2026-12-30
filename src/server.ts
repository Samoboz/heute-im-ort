import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import { abfahrtsbereich } from "./ansicht/abfahrten.ts";
import { felderVon, istTeil, type Rahmen, stadtseite, teil, type Teilname } from "./ansicht/seite.ts";
import { fehlerseite, landesliste, quellenseite, staedteliste, startseite } from "./ansicht/start.ts";
import { dateienLaden } from "./dateien.ts";
import { kachelErlaubt, KarteUeberlastet, Kartenlager } from "./kacheln.ts";
import { LAENDER } from "./laender.ts";
import { FRISTEN, lageHolen } from "./lage.ts";
import type { Stadt } from "./modell.ts";
import { abfahrtenHolen, haltestellenHolen } from "./quellen/abfahrten.ts";
import { STADTMUELL } from "./quellen/verzeichnis.ts";
import { Speicher } from "./speicher.ts";
import { staedteLesen } from "./staedte.ts";
import { suchen } from "./suche.ts";

const GEDULD_SEITE = 600;
const GEDULD_NACHLADEN = 25000;
const HALTESTELLEN = { frisch: 14 * 86400000, verfall: 20 * 86400000 };
const ABFAHRTEN = { frisch: 60000, verfall: 300000 };
const BEISPIELE = ["Köln", "Berlin", "Frankfurt am Main", "München", "Hamburg", "Dresden", "Lübeck", "Bremen", "Hannover", "Trier", "Heidelberg", "Aachen", "Schwerin", "Ulm"];
const KOPFZEILEN = {
  "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "permissions-policy": "geolocation=(self), camera=(), microphone=()",
};
const EWIG = "public, max-age=31536000, immutable";
const HTML = "text/html; charset=utf-8";
const JSONTYP = "application/json; charset=utf-8";

const brotli = promisify(brotliCompress);
const packen = promisify(gzip);

async function senden(anfrage: IncomingMessage, antwort: ServerResponse, status: number, typ: string, inhalt: string, zwischenspeicher = "no-cache"): Promise<void> {
  const erlaubt = String(anfrage.headers["accept-encoding"] ?? "");
  const kopf = { ...KOPFZEILEN, "content-type": typ, "cache-control": zwischenspeicher, vary: "accept-encoding" };
  if (erlaubt.includes("br")) {
    antwort.writeHead(status, { ...kopf, "content-encoding": "br" }).end(await brotli(inhalt, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }));
  } else if (erlaubt.includes("gzip")) {
    antwort.writeHead(status, { ...kopf, "content-encoding": "gzip" }).end(await packen(inhalt));
  } else antwort.writeHead(status, kopf).end(inhalt);
}

function pfadteile(pfad: string): string[] | null {
  try {
    return decodeURIComponent(pfad).split("/").filter(Boolean);
  } catch {
    return null;
  }
}

const manifest = (fassung: string) =>
  JSON.stringify({
    name: "Heute im Ort",
    short_name: "Heute im Ort",
    lang: "de",
    start_url: "/",
    display: "standalone",
    background_color: "#f8b80c",
    theme_color: "#f8b80c",
    icons: [192, 512].map((n) => ({ src: `/web/${fassung}/zeichen-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })),
  });

export function serverBauen(speicher: Speicher, ablage: string, kontakt = ""): Server {
  const { fassung, dateien } = dateienLaden();
  const bilder = fileURLToPath(new URL("../bilder/", import.meta.url));
  const rahmen: Rahmen = { fassung, mitAbfahrten: kontakt !== "" };
  const kartenlager = new Kartenlager(join(ablage, "kacheln"));

  async function abfahrten(stadt: Stadt, wunsch: string | null): Promise<string> {
    const halte = await speicher.liefern(`halte:${stadt.id}`, HALTESTELLEN, GEDULD_NACHLADEN, () => haltestellenHolen(stadt, kontakt));
    const halt = halte.wert?.find((h) => h.id === wunsch) ?? halte.wert?.[0];
    if (!halt) return abfahrtsbereich(stadt, { halte, gewaehlt: "", abfahrten: { wert: null, stand: null, stoerung: false } });
    return abfahrtsbereich(stadt, { halte, gewaehlt: halt.id, abfahrten: await speicher.liefern(`abfahrten:${halt.id}`, ABFAHRTEN, GEDULD_NACHLADEN, () => abfahrtenHolen(halt.id, kontakt)) });
  }

  async function teilseite(name: Teilname, stadt: Stadt, wunsch: string | null): Promise<string | null> {
    if (name === "abfahrten") return kontakt ? abfahrten(stadt, wunsch) : null;
    const lage = await lageHolen(stadt, speicher, name === "heute" ? GEDULD_SEITE : GEDULD_NACHLADEN, felderVon(name));
    return teil(name, stadt, lage, rahmen, new Date());
  }

  async function beantworten(anfrage: IncomingMessage, antwort: ServerResponse): Promise<void> {
    const { pathname, searchParams } = new URL(anfrage.url ?? "/", "http://localhost");
    const probe = new Date(searchParams.get("himmel") ?? Number.NaN);
    const himmelszeit = Number.isNaN(probe.getTime()) ? new Date() : probe;
    const { staedte, nachId, suchliste } = staedteLesen();
    const teile = pfadteile(pathname);
    if (!teile) return senden(anfrage, antwort, 404, HTML, fehlerseite(rahmen));
    const [erster = "", zweiter = "", dritter = ""] = teile;
    if (anfrage.method !== "GET" && anfrage.method !== "HEAD") return void antwort.writeHead(405).end();
    if (!teile.length) {
      const beispiele = BEISPIELE.map((n) => staedte.find((s) => s.name === n && s.bild?.freigestellt)).filter((s): s is Stadt => s !== undefined);
      return senden(anfrage, antwort, 200, HTML, startseite(beispiele, rahmen, himmelszeit));
    }
    if (erster === "web") {
      const datei = dateien.get(dritter);
      if (!datei) return void antwort.writeHead(404).end();
      const art = String(anfrage.headers["accept-encoding"] ?? "");
      const [gepackt, name] = art.includes("br") && datei.br ? [datei.br, "br"] : art.includes("gzip") && datei.gz ? [datei.gz, "gzip"] : [datei.roh, null];
      return void antwort
        .writeHead(200, { ...KOPFZEILEN, "content-type": datei.typ, "cache-control": zweiter === fassung ? EWIG : "no-cache", vary: "accept-encoding", "content-length": gepackt.length, ...(name ? { "content-encoding": name } : {}) })
        .end(gepackt);
    }
    if (erster === "manifest.webmanifest") return senden(anfrage, antwort, 200, "application/manifest+json", manifest(fassung));
    if (erster === "bilder" && /^[0-9a-f]{12}(-klein)?\.avif$/.test(zweiter)) {
      const bild = await readFile(join(bilder, zweiter)).catch(() => null);
      return void (bild ? antwort.writeHead(200, { ...KOPFZEILEN, "content-type": "image/avif", "cache-control": "public, max-age=2592000", "content-length": bild.length }).end(bild) : antwort.writeHead(404).end());
    }
    if (erster === "karte") {
      const [z, x, y] = [zweiter, dritter, teile[3]?.replace(".png", "")].map(Number) as [number, number, number];
      if (![z, x, y].every(Number.isInteger) || !kachelErlaubt(z, x, y)) return void antwort.writeHead(404).end();
      const kachel = await kartenlager.holen(z, x, y).catch((fehler: unknown) => (fehler instanceof KarteUeberlastet ? 429 : 502));
      return void (typeof kachel === "number" ? antwort.writeHead(kachel).end() : antwort.writeHead(200, { ...KOPFZEILEN, "content-type": "image/png", "cache-control": "public, max-age=604800" }).end(kachel));
    }
    if (erster === "api") return api(anfrage, antwort, zweiter, dritter, searchParams, suchliste, nachId);
    if (erster === "teil") {
      const stadt = nachId.get(zweiter);
      const inhalt = stadt && istTeil(dritter) ? await teilseite(dritter, stadt, searchParams.get("halt")) : null;
      return inhalt === null ? void antwort.writeHead(404).end() : senden(anfrage, antwort, 200, HTML, inhalt);
    }
    if (erster === "staedte" && !zweiter) return senden(anfrage, antwort, 200, HTML, staedteliste(staedte, rahmen));
    if (erster === "staedte" && zweiter.toUpperCase() in LAENDER && !dritter) return senden(anfrage, antwort, 200, HTML, landesliste(staedte, zweiter.toUpperCase(), rahmen));
    if (erster === "quellen" && !zweiter) return senden(anfrage, antwort, 200, HTML, quellenseite(staedte, rahmen));
    const stadt = teile.length === 1 ? nachId.get(erster) : undefined;
    if (stadt) return senden(anfrage, antwort, 200, HTML, stadtseite(stadt, await lageHolen(stadt, speicher, GEDULD_SEITE), rahmen, new Date(), himmelszeit));
    return senden(anfrage, antwort, 404, HTML, fehlerseite(rahmen));
  }

  async function api(anfrage: IncomingMessage, antwort: ServerResponse, was: string, id: string, werte: URLSearchParams, suchliste: string, nachId: Map<string, Stadt>): Promise<void> {
    const alsJson = (wert: unknown, status = 200, zwischenspeicher?: string) => senden(anfrage, antwort, status, JSONTYP, JSON.stringify(wert), zwischenspeicher);
    if (was === "staedte") return senden(anfrage, antwort, 200, JSONTYP, suchliste, "public, max-age=86400");
    if (was === "suche") return alsJson(suchen((werte.get("frage") ?? "").slice(0, 80)), 200, "public, max-age=3600");
    const stadt = nachId.get(id);
    if (!stadt) return alsJson({ fehler: "Diesen Ort gibt es hier nicht." }, 404);
    if (was === "stadt") return alsJson({ stadt, lage: await lageHolen(stadt, speicher, GEDULD_NACHLADEN) });
    const name = stadt.bereiche.muell.daten.find((d) => STADTMUELL[d]);
    if (was !== "muell" || !name) return alsJson({ fehler: "Diese Daten gibt es hier nicht." }, 404);
    const plan = await speicher.liefern(`muell:${name}`, FRISTEN.kalender, GEDULD_NACHLADEN, STADTMUELL[name]!.holen);
    return plan.wert ? alsJson(plan) : alsJson({ fehler: "Die Abfuhrtermine sind gerade nicht erreichbar." }, 503);
  }

  return createServer((anfrage, antwort) => {
    beantworten(anfrage, antwort).catch((fehler: unknown) => {
      console.error(fehler instanceof Error ? fehler.message : String(fehler));
      if (!antwort.headersSent) antwort.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      antwort.end("Das hat gerade nicht geklappt. Lade die Seite in einer Minute noch einmal.");
    });
  });
}

if (import.meta.main) {
  const ablage = process.env.ABLAGE ?? fileURLToPath(new URL("../speicher", import.meta.url));
  const port = Number(process.env.PORT ?? 4189);
  const adresse = process.env.ADRESSE ?? "127.0.0.1";
  serverBauen(new Speicher(join(ablage, "antworten.db")), ablage, (process.env.KONTAKT ?? "").trim()).listen(port, adresse, () => console.log(`Bereit: http://localhost:${port}`));
}
