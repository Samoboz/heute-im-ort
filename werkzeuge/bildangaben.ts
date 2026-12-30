import { readFileSync, writeFileSync } from "node:fs";
import type { Bildinfo } from "./bildwahl.ts";

const KOPF = { "user-agent": "city-overview/1.0" };
const DATEI = new URL("./roh/bildinfo.json", import.meta.url);
export const warten = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));

export async function holen(url: string, optionen: RequestInit = {}): Promise<unknown> {
  for (let versuch = 1; versuch <= 5; versuch++) {
    const antwort = await fetch(url, { ...optionen, headers: { ...KOPF, ...optionen.headers }, signal: AbortSignal.timeout(65000) }).catch(() => null);
    if (antwort?.ok) return antwort.json();
    await warten(1000 * Number(antwort?.headers.get("retry-after") ?? versuch * 4));
  }
  return null;
}

interface Antwort {
  query: {
    normalized?: { from: string; to: string }[];
    pages: { title: string; imageinfo?: { width: number; height: number; mime: string; url: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }[] }[];
  };
}

export async function angabenErgaenzen(bilder: string[]): Promise<string[]> {
  const infos = JSON.parse(readFileSync(DATEI, "utf8")) as Record<string, Bildinfo>;
  const neu = [...new Set(bilder)].filter((b) => !infos[b]);
  for (let i = 0; i < neu.length; i += 50) {
    const gruppe = neu.slice(i, i + 50);
    const antwort = (await holen(
      `https://commons.wikimedia.org/w/api.php?format=json&formatversion=2&action=query&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiextmetadatafilter=LicenseShortName|LicenseUrl|Artist|Credit&titles=${encodeURIComponent(gruppe.map((b) => `File:${b}`).join("|"))}`,
    )) as Antwort | null;
    if (!antwort) continue;
    const vorher = Object.fromEntries((antwort.query.normalized ?? []).map((n) => [n.to, n.from]));
    for (const seite of antwort.query.pages) {
      const x = seite.imageinfo?.[0];
      if (!x) continue;
      infos[(vorher[seite.title] ?? seite.title).replace(/^File:/, "")] = {
        w: x.width,
        h: x.height,
        mime: x.mime,
        url: x.url,
        seite: x.descriptionurl,
        meta: Object.fromEntries(Object.entries(x.extmetadata ?? {}).map(([k, v]) => [k, v.value])),
      };
    }
    writeFileSync(DATEI, JSON.stringify(infos));
    if (i + 50 < neu.length) await warten(900);
  }
  return neu.filter((b) => !infos[b]);
}
