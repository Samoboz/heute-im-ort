import type { Abholung } from "../src/modell.ts";
import { berlinDatum, datumText, tagePlus } from "../src/zeit.ts";
import { kalenderdateiLesen, tonnenart } from "./kalenderdatei.ts";
import { merken } from "./merken.ts";
import { abendSatz, alleTermine, feiertagInWoche, gueltigeTonne, kalenderSchreiben, naechsteTage, type Termin, termineVon, type Tonne } from "./tonnen.ts";

const eins = <E extends Element>(wahl: string, wo: ParentNode = document) => wo.querySelector<E>(wahl);
const tagLang = (datum: string) => datumText(datum, { weekday: "long", day: "numeric", month: "long" });
const heute = () => berlinDatum(new Date());

function neu<K extends keyof HTMLElementTagNameMap>(art: K, text = "", klasse = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(art);
  element.textContent = text;
  if (klasse) element.className = klasse;
  return element;
}

export class Muelltafel {
  private plan: Record<string, Abholung[]> = {};
  private readonly stadt: string;
  private readonly hatPlan: boolean;

  constructor(stadt: string, hatPlan: boolean) {
    this.stadt = stadt;
    this.hatPlan = hatPlan;
  }

  einrichten(): void {
    this.formular();
    this.dateiwahl();
    eins("#kalender-export")?.addEventListener("click", () => this.ausgeben());
    this.zeigen();
    if (this.hatPlan) void this.planLaden();
  }

  zeigen(): void {
    const tafel = eins<HTMLElement>("#abholung");
    if (!tafel) return;
    const [tonnen, einzelne] = [this.tonnen(), this.einzelne()];
    const termine = alleTermine(tonnen, einzelne, heute());
    const tage = naechsteTage(termine);
    const ausDatei = merken.liste<Abholung>(`abholung:${this.stadt}`);
    const abgelaufen = ausDatei.length > 0 && !termine.length;
    tafel.hidden = !tage.length && !abgelaufen;
    tafel.replaceChildren(...(tage.length ? [this.liste(tage)] : [neu("p", "In deiner Kalenderdatei steht kein Termin mehr. Öffne die Datei für das neue Jahr.")]));
    eins<HTMLElement>("#kalender-export")!.hidden = !tage.length;
    eins<HTMLElement>("#kalender-weg")!.hidden = !ausDatei.length;
    this.tonnenliste(tonnen);
    this.tonnenbild(tage[0]?.termine ?? []);
    this.satz(tage);
  }

  private tonnen(): Tonne[] {
    return merken.liste<Partial<Tonne>>(`tonnen:${this.stadt}`).filter(gueltigeTonne);
  }

  private einzelne(): Abholung[] {
    const gebiet = merken.lesen(`gebiet:${this.stadt}`);
    return [...merken.liste<Abholung>(`abholung:${this.stadt}`), ...(gebiet ? (this.plan[gebiet] ?? []) : [])];
  }

  private melden(text: string): void {
    const meldung = eins("#kalendermeldung");
    if (meldung) meldung.textContent = text;
  }

  private sichern(tonnen: Tonne[], text: string): void {
    const klappt = merken.schreiben(`tonnen:${this.stadt}`, tonnen.length ? JSON.stringify(tonnen) : null);
    this.melden(klappt ? text : "Dein Browser erlaubt das Speichern nicht. Schalte den privaten Modus aus und versuch es noch einmal.");
    this.zeigen();
  }

  private feiertage(): string[] {
    return (eins<HTMLElement>("#muell")?.dataset.feiertage ?? "").split(" ").filter(Boolean);
  }

  private wann(datum: string): string {
    return datum === heute() ? "Heute" : datum === tagePlus(heute(), 1) ? "Morgen" : tagLang(datum);
  }

  private liste(tage: { datum: string; termine: Termin[] }[]): HTMLElement {
    const feiertage = this.feiertage();
    const liste = neu("dl");
    for (const { datum, termine } of tage) {
      const was = neu("dd", termine.map((t) => t.titel).join(", "));
      liste.append(neu("dt", this.wann(datum)), was);
      for (const t of termine) if (t.tonne && t.geplant && (t.tonne.verschoben[t.geplant] !== undefined || feiertagInWoche(t.geplant, feiertage))) liste.append(this.verschiebewahl(t.tonne, t.geplant));
    }
    return liste;
  }

  private verschiebewahl(tonne: Tonne, geplant: string): HTMLElement {
    const zeile = neu("dd", "", "verschieben");
    const wahl = neu("select");
    const entschieden = tonne.verschoben[geplant];
    if (entschieden === undefined) wahl.add(new Option("noch nicht geprüft", "offen", true, true));
    const moeglich: [string, string][] = [[geplant, "wie immer"], [tagePlus(geplant, -1), "einen Tag früher"], [tagePlus(geplant, 1), "einen Tag später"], ["", "fällt aus"]];
    for (const [wert, text] of moeglich) wahl.add(new Option(wert ? `${text} (${datumText(wert, { weekday: "short", day: "numeric", month: "numeric" })})` : text, wert, false, wert === entschieden));
    wahl.addEventListener("change", () => {
      const verschoben = { ...tonne.verschoben, [geplant]: wahl.value };
      this.sichern(this.tonnen().map((t) => (t.id === tonne.id ? { ...t, verschoben } : t)), `${tonne.titel}: Termin geändert.`);
    });
    const beschriftung = neu("label", `Feiertagswoche, ${tonne.titel} kommt `);
    beschriftung.append(wahl);
    zeile.append(beschriftung);
    return zeile;
  }

  private tonnenliste(tonnen: Tonne[]): void {
    const rhythmus = (wochen: number) => (wochen === 1 ? "jede Woche" : `alle ${wochen} Wochen`);
    eins("#tonnenliste")?.replaceChildren(
      ...tonnen.map((t) => {
        const naechster = termineVon(t, heute(), tagePlus(heute(), 366))[0];
        const zeile = neu("li");
        const weg = neu("button", "Entfernen");
        weg.type = "button";
        weg.setAttribute("aria-label", `${t.titel} entfernen`);
        weg.addEventListener("click", () => this.sichern(this.tonnen().filter((x) => x.id !== t.id), `${t.titel} ist entfernt.`));
        const text = neu("span", `${rhythmus(t.wochen)}${naechster ? `, wieder am ${tagLang(naechster.datum)}` : ""}`);
        zeile.append(neu("strong", t.titel), text, weg);
        return zeile;
      }),
    );
  }

  private tonnenbild(termine: Termin[]): void {
    const buehne = eins("#tonnen");
    const vorlage = eins<HTMLTemplateElement>("#tonnenvorlage");
    if (!buehne || !vorlage) return;
    buehne.replaceChildren(
      ...termine.slice(0, 3).map((t) => {
        const tonne = vorlage.content.firstElementChild!.cloneNode(true) as SVGElement;
        tonne.classList.add(tonnenart(t.titel));
        return tonne;
      }),
    );
  }

  private satz(tage: { datum: string; termine: Termin[] }[]): void {
    const zeile = eins<HTMLElement>("#muellzeile");
    const antwort = zeile && eins(".antwort", zeile);
    if (!antwort) return;
    zeile.dataset.leer ??= antwort.innerHTML;
    const [naechster] = tage;
    if (!naechster) {
      antwort.innerHTML = zeile.dataset.leer;
      return;
    }
    const bald = tage.filter((t) => t.datum <= tagePlus(heute(), 1));
    const saetze = bald.length
      ? bald.map(({ datum, termine }) => neu("mark", abendSatz(datum, termine, this.feiertage(), heute())))
      : [neu("span", `${tagLang(naechster.datum)}: ${naechster.termine.map((t) => t.titel).join(", ")}`)];
    antwort.replaceChildren(
      ...saetze.map((satz) => {
        const huelle = neu("span");
        huelle.append(satz);
        return huelle;
      }),
    );
  }

  private formular(): void {
    const formular = eins<HTMLFormElement>("#tonne-neu");
    if (!formular) return;
    const tag = eins<HTMLInputElement>("[name=start]", formular)!;
    tag.min = tagePlus(heute(), -60);
    tag.max = tagePlus(heute(), 120);
    formular.addEventListener("submit", (e) => {
      e.preventDefault();
      const werte = new FormData(formular);
      const tonne = { id: `t${Date.now().toString(36)}`, titel: String(werte.get("titel")), start: String(werte.get("start")), wochen: Number(werte.get("wochen")), verschoben: {} };
      if (!gueltigeTonne(tonne)) return;
      this.sichern([...this.tonnen(), tonne], `${tonne.titel} ist eingetragen.`);
      tag.value = "";
    });
  }

  private dateiwahl(): void {
    const wahl = eins<HTMLInputElement>("#kalenderdatei");
    wahl?.addEventListener("change", async () => {
      const datei = wahl.files?.[0];
      if (!datei) return;
      try {
        if (datei.size > 2_000_000) throw new Error("Die Datei ist zu groß für einen Abfuhrkalender.");
        const termine = kalenderdateiLesen(await datei.text(), heute()).filter((t) => t.datum >= heute());
        if (!termine.length) throw new Error("In dieser Datei stehen keine kommenden Termine.");
        const klappt = merken.schreiben(`abholung:${this.stadt}`, JSON.stringify(termine));
        this.melden(klappt ? `${termine.length} Termine übernommen. Sie bleiben auf diesem Gerät.` : "Dein Browser erlaubt das Speichern nicht.");
        this.zeigen();
      } catch (fehler) {
        this.melden((fehler as Error).message);
      }
      wahl.value = "";
    });
    eins("#kalender-weg")?.addEventListener("click", () => {
      merken.schreiben(`abholung:${this.stadt}`, null);
      this.melden("Die Termine aus der Datei sind entfernt.");
      this.zeigen();
    });
  }

  private async planLaden(): Promise<void> {
    const wahl = eins<HTMLSelectElement>("#gebiet");
    if (!wahl) return;
    if (!Object.keys(this.plan).length) {
      const antwort = await fetch(`/api/muell/${this.stadt}`).catch(() => null);
      if (!antwort?.ok) return this.melden("Die Abfuhrtermine der Stadt sind gerade nicht erreichbar.");
      this.plan = ((await antwort.json()) as { wert: Record<string, Abholung[]> }).wert;
    }
    for (const gebiet of Object.keys(this.plan).sort((a, b) => a.localeCompare(b, "de"))) wahl.add(new Option(gebiet, gebiet));
    wahl.value = merken.lesen(`gebiet:${this.stadt}`) ?? "";
    if (wahl.selectedIndex < 0) wahl.value = "";
    wahl.addEventListener("change", () => {
      merken.schreiben(`gebiet:${this.stadt}`, wahl.value || null);
      this.zeigen();
    });
    this.zeigen();
  }

  private ausgeben(): void {
    const datei = new Blob([kalenderSchreiben(this.tonnen(), this.einzelne(), heute(), new Date())], { type: "text/calendar;charset=utf-8" });
    const link = neu("a");
    link.href = URL.createObjectURL(datei);
    link.download = "muellabfuhr.ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    this.melden("Öffne die geladene Datei mit deinem Kalender. Er erinnert dich am Abend vorher um 18 Uhr, ein Jahr lang.");
  }
}
