import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Lieferung } from "./modell.ts";

const MINUTE = 60000;
const LAENGSTE_PAUSE = 15 * MINUTE;
const TAG = 24 * 60 * MINUTE;
const AUFBEWAHREN = 21 * TAG;

export interface Frist {
  frisch: number;
  verfall: number;
}

const alter = (stand: string) => Date.now() - Date.parse(stand);

export class Speicher {
  private readonly db: DatabaseSync;
  private readonly laufend = new Map<string, Promise<void>>();
  private readonly fehlschlaege = new Map<string, { anzahl: number; zuletzt: number }>();
  private aufgeraeumt = 0;

  constructor(pfad: string) {
    if (pfad !== ":memory:") mkdirSync(dirname(pfad), { recursive: true });
    this.db = new DatabaseSync(pfad);
    this.db.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS antworten (schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL, stand TEXT NOT NULL)");
    this.aufraeumen();
  }

  lesen<T>(schluessel: string): { wert: T; stand: string } | null {
    const zeile = this.db.prepare("SELECT wert, stand FROM antworten WHERE schluessel = ?").get(schluessel) as { wert: string; stand: string } | undefined;
    return zeile ? { wert: JSON.parse(zeile.wert) as T, stand: zeile.stand } : null;
  }

  schreiben(schluessel: string, wert: unknown, stand: Date): void {
    this.db.prepare("INSERT OR REPLACE INTO antworten (schluessel, wert, stand) VALUES (?, ?, ?)").run(schluessel, JSON.stringify(wert), stand.toISOString());
    if (Date.now() - this.aufgeraeumt > TAG) this.aufraeumen();
  }

  async liefern<T>(schluessel: string, frist: Frist, geduld: number, holen: (jetzt: Date) => Promise<T>): Promise<Lieferung<T>> {
    const vorhanden = this.lesen<T>(schluessel);
    if (vorhanden && alter(vorhanden.stand) < frist.frisch) return { ...vorhanden, stoerung: false };
    if (!this.inPause(schluessel)) {
      const auftrag = this.laufend.get(schluessel) ?? this.erneuern(schluessel, holen);
      let wecker: NodeJS.Timeout | undefined;
      await Promise.race([auftrag, new Promise((fertig) => (wecker = setTimeout(fertig, geduld)))]);
      clearTimeout(wecker);
    }
    const danach = this.lesen<T>(schluessel);
    const stoerung = this.fehlschlaege.has(schluessel);
    return danach && alter(danach.stand) < frist.verfall ? { ...danach, stoerung } : { wert: null, stand: null, stoerung };
  }

  private aufraeumen(): void {
    this.aufgeraeumt = Date.now();
    this.db.prepare("DELETE FROM antworten WHERE stand < ?").run(new Date(Date.now() - AUFBEWAHREN).toISOString());
  }

  schliessen(): void {
    this.db.close();
  }

  private erneuern<T>(schluessel: string, holen: (jetzt: Date) => Promise<T>): Promise<void> {
    const jetzt = new Date();
    const auftrag = holen(jetzt)
      .then((wert) => {
        this.schreiben(schluessel, wert, jetzt);
        this.fehlschlaege.delete(schluessel);
      })
      .catch((fehler: unknown) => {
        const anzahl = (this.fehlschlaege.get(schluessel)?.anzahl ?? 0) + 1;
        this.fehlschlaege.set(schluessel, { anzahl, zuletzt: Date.now() });
        console.error(`${schluessel}: ${fehler instanceof Error ? fehler.message : String(fehler)}`);
      })
      .finally(() => this.laufend.delete(schluessel));
    this.laufend.set(schluessel, auftrag);
    return auftrag;
  }

  private inPause(schluessel: string): boolean {
    const f = this.fehlschlaege.get(schluessel);
    return f !== undefined && Date.now() - f.zuletzt < Math.min(LAENGSTE_PAUSE, MINUTE * 2 ** (f.anzahl - 1));
  }
}
