import { existsSync, renameSync, writeFileSync } from "node:fs";
import { ergebnisseLesen, fotopfad, infos, ladebreite, naechsteBilder, wahl } from "./bildwahl.ts";

const KOPF = { "user-agent": "city-overview/1.0" };
const VORRAT = 25;
const WARTELISTE = new URL("./roh/warteliste.json", import.meta.url);
const warten = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));
const uebersprungen = new Set<string>();
const abgebrochen = new Map<string, number>();
const uhr = () => new Date().toISOString().slice(11, 19);
const beginn = Date.now();
let abstand = 600;
let geladen = 0;
let gebremst = 0;

function vorschau(bild: string): string {
  const info = infos[bild]!;
  const original = info.url.replace(/\?.*/, "");
  return `${original.replace("https://upload.wikimedia.org/wikipedia/commons/", "https://thumb.wikimedia.org/wikipedia/commons/thumb/")}/${ladebreite(info)}px-${original.split("/").at(-1)}`;
}

for (let schlange = naechsteBilder(ergebnisseLesen(), uebersprungen); schlange.length; schlange = naechsteBilder(ergebnisseLesen(), uebersprungen)) {
  writeFileSync(WARTELISTE, JSON.stringify(schlange));
  const offen = schlange.filter((b) => !existsSync(fotopfad(b))).slice(0, VORRAT);
  if (!offen.length) {
    await warten(10000);
    continue;
  }
  while (offen.length) {
    const bild = offen[0]!;
    const antwort = await fetch(vorschau(bild), { headers: KOPF, signal: AbortSignal.timeout(60000) }).catch(() => null);
    const inhalt = antwort?.ok ? await antwort.arrayBuffer().catch(() => null) : null;
    if (!antwort || (antwort.ok && !inhalt)) {
      const versuche = (abgebrochen.get(bild) ?? 0) + 1;
      abgebrochen.set(bild, versuche);
      if (versuche < 4) {
        await warten(5000 * versuche);
        continue;
      }
    }
    if (antwort?.status === 429 || antwort?.status === 503) {
      const pause = Number(antwort.headers.get("retry-after") ?? 30);
      gebremst++;
      abstand = Math.min(8000, abstand + 200);
      await warten((pause > 5 ? pause + 20 : pause + 1.5) * 1000);
      continue;
    }
    offen.shift();
    if (inhalt) {
      const vorlaeufig = new URL(`${fotopfad(bild).href}.teil`);
      writeFileSync(vorlaeufig, Buffer.from(inhalt));
      renameSync(vorlaeufig, fotopfad(bild));
      geladen++;
      abstand = Math.max(500, abstand - 30);
      if (geladen % 25 === 0) console.log(`${uhr()} ${geladen} geladen, ${gebremst} Bremsen, Abstand ${abstand} ms, ${((Date.now() - beginn) / geladen / 1000).toFixed(1)} s je Bild`);
    } else {
      uebersprungen.add(bild);
      console.log(`${uhr()} ${antwort?.status ?? "keine Antwort"} ${bild}`);
    }
    await warten(abstand);
  }
}
console.log(`${uhr()} fertig, ${geladen} geladen für ${wahl.length} Städte`);
