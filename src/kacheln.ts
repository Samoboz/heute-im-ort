import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

const QUELLE = "https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_grau/default/GLOBAL_WEBMERCATOR";
const [KLEINSTE, GROESSTE] = [6, 17];
const HOECHSTENS_DATEIEN = 12000;
const HOECHSTALTER = 30 * 86400000;
const GLEICHZEITIG = 8;
const JE_MINUTE = 900;
const RAHMEN = { west: 5.5, ost: 15.3, sued: 47, nord: 55.3 };

const spalte = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const zeile = (lat: number, z: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);

export function kachelErlaubt(z: number, x: number, y: number): boolean {
  if (z < KLEINSTE || z > GROESSTE) return false;
  return x >= spalte(RAHMEN.west, z) && x <= spalte(RAHMEN.ost, z) && y >= zeile(RAHMEN.nord, z) && y <= zeile(RAHMEN.sued, z);
}

export class KarteUeberlastet extends Error {}

export class Kartenlager {
  private anzahl: Promise<number> | null = null;
  private laufend = 0;
  private readonly wartend: (() => void)[] = [];
  private minute = 0;
  private inDieserMinute = 0;
  private readonly ordner: string;
  private readonly hoechstens: number;

  constructor(ordner: string, hoechstens = HOECHSTENS_DATEIEN) {
    this.ordner = ordner;
    this.hoechstens = hoechstens;
  }

  async holen(z: number, x: number, y: number): Promise<Buffer> {
    const datei = join(this.ordner, String(z), `${x}-${y}.png`);
    const alter = await stat(datei).then((s) => Date.now() - s.mtimeMs, () => Infinity);
    const vorhanden = alter < Infinity ? await readFile(datei).catch(() => null) : null;
    if (vorhanden && alter < HOECHSTALTER) return vorhanden;
    try {
      const bild = await this.laden(z, x, y);
      await mkdir(join(this.ordner, String(z)), { recursive: true });
      await writeFile(datei, bild);
      if (!vorhanden) await this.mitzaehlen();
      return bild;
    } catch (fehler) {
      if (vorhanden) return vorhanden;
      throw fehler;
    }
  }

  private async laden(z: number, x: number, y: number): Promise<Buffer> {
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== this.minute) [this.minute, this.inDieserMinute] = [minute, 0];
    if (++this.inDieserMinute > JE_MINUTE) throw new KarteUeberlastet("Zu viele neue Kartenbilder in einer Minute");
    if (this.laufend >= GLEICHZEITIG) await new Promise<void>((dran) => this.wartend.push(dran));
    else this.laufend++;
    try {
      const antwort = await fetch(`${QUELLE}/${z}/${y}/${x}.png`, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "city-overview/1.0" } });
      if (!antwort.ok || !antwort.headers.get("content-type")?.startsWith("image/")) throw new Error(`Kachel ${antwort.status}`);
      return Buffer.from(await antwort.arrayBuffer());
    } finally {
      const naechster = this.wartend.shift();
      if (naechster) naechster();
      else this.laufend--;
    }
  }

  private async mitzaehlen(): Promise<void> {
    this.anzahl = this.anzahl === null ? this.bestand().then((b) => b.length) : this.anzahl.then((n) => n + 1);
    if ((await this.anzahl) <= this.hoechstens) return;
    const alle = await this.bestand();
    const zuViel = alle.sort((a, b) => a.zeit - b.zeit).slice(0, alle.length - Math.floor(this.hoechstens * 0.8));
    await Promise.all(zuViel.map((d) => unlink(d.pfad).catch(() => {})));
    this.anzahl = Promise.resolve(alle.length - zuViel.length);
  }

  private async bestand(): Promise<{ pfad: string; zeit: number }[]> {
    const namen = await readdir(this.ordner, { recursive: true });
    const dateien = namen.filter((n) => /^\d+[\\/]\d+-\d+\.png$/.test(n)).map((n) => join(this.ordner, n));
    return Promise.all(dateien.map(async (pfad) => ({ pfad, zeit: await stat(pfad).then((s) => s.mtimeMs, () => 0) })));
  }
}
