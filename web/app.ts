import { berlinDatum } from "../src/zeit.ts";
import { himmelZeigen } from "./himmel.ts";
import type { Baustellenkarte } from "./karte.ts";
import { merken } from "./merken.ts";
import { Muelltafel } from "./muell.ts";
import { stadtsucheEinrichten } from "./suche.ts";

const VIERTELSTUNDE = 900000;
const MINUTE = 60000;
const eins = <E extends Element>(wahl: string, wo: ParentNode = document) => wo.querySelector<E>(wahl);
const alle = <E extends Element>(wahl: string, wo: ParentNode = document) => [...wo.querySelectorAll<E>(wahl)];
const haupt = eins<HTMLElement>("main")!;
const stadt = haupt.dataset.stadt;
const muelltafel = stadt ? new Muelltafel(stadt, "abfuhrplan" in haupt.dataset) : null;
let himmelBeenden = () => {};
let karte: Baustellenkarte | null = null;

function himmel(): void {
  himmelBeenden();
  himmelBeenden = himmelZeigen();
}

function muellwagen(): void {
  const strasse = eins(".fahrbahn");
  if (!strasse) return;
  new IntersectionObserver(
    ([e], beobachter) => {
      if (!e!.isIntersecting) return;
      strasse.classList.add("faehrt");
      beobachter.disconnect();
    },
    { threshold: 0.6 },
  ).observe(strasse);
}

function lkwLaden(): void {
  const bild = eins<HTMLImageElement>(".lkw img[data-src]");
  if (!bild || !document.documentElement.classList.contains("malen")) return;
  bild.src = bild.dataset.src!;
  delete bild.dataset.src;
}

function oberflaechen(): void {
  const malen = () => {
    document.documentElement.classList.add("malen");
    lkwLaden();
  };
  if (document.readyState === "complete") malen();
  else addEventListener("load", malen, { once: true });
}

function verlauf(): void {
  const ausgabe = eins<HTMLElement>("#ablesen");
  if (!ausgabe) return;
  for (const bild of alle<SVGSVGElement>(".verlauf")) {
    const texte = JSON.parse(bild.dataset.stunden!) as string[];
    const zeile = eins<SVGRectElement>(".zeile", bild)!;
    const lesen = (x: number) => {
      const rahmen = bild.getBoundingClientRect();
      const n = Math.max(0, Math.min(texte.length - 1, Math.floor(((x - rahmen.left) / rahmen.width) * texte.length)));
      zeile.setAttribute("x", String((n * bild.viewBox.baseVal.width) / texte.length));
      ausgabe.textContent = texte[n]!;
    };
    const weg = () => {
      zeile.setAttribute("x", "-99");
      ausgabe.textContent = ausgabe.dataset.jetzt!;
    };
    bild.addEventListener("pointermove", (e) => lesen(e.clientX));
    bild.addEventListener("pointerdown", (e) => lesen(e.clientX));
    bild.addEventListener("pointerleave", weg);
  }
}

function mehrKnoepfe(wo: ParentNode): void {
  for (const knopf of alle<HTMLButtonElement>(".mehr", wo))
    knopf.addEventListener("click", () => {
      const liste = knopf.previousElementSibling!;
      const neu = ([...liste.children] as HTMLElement[]).find((z) => getComputedStyle(z).display === "none");
      liste.classList.remove("gekuerzt");
      if (knopf.id === "b-mehr") eins("#b-filter")?.removeAttribute("hidden");
      knopf.remove();
      if (neu) (eins<HTMLElement>("button, a", neu) ?? neu).focus();
    });
}

function baustellen(): void {
  const eintraege = alle<HTMLLIElement>(".baustelle");
  const rahmen = eins<HTMLElement>("#karte");
  if (!eintraege.length || !rahmen) return;
  const strasse = eins<HTMLSelectElement>("#f-strasse");
  const km = eins<HTMLSelectElement>("#f-km");
  const waehlen = (nummer: number | null, hin = false) => {
    for (const e of eintraege) e.classList.toggle("aktiv", Number(e.dataset.b) === nummer);
    karte?.hervorheben(nummer, hin);
  };
  const sichtbare = () => eintraege.filter((e) => !e.hidden);
  const filtern = () => {
    for (const e of eintraege) e.hidden = Boolean((strasse?.value && e.dataset.strasse !== strasse.value) || (km && Number(e.dataset.km) > Number(km.value)));
    eins(".baustellenliste")?.classList.remove("gekuerzt");
    eins("#b-mehr")?.remove();
    eins<HTMLElement>("#b-leer")!.hidden = sichtbare().length > 0;
    karte?.zeigen(new Set(sichtbare().map((e) => Number(e.dataset.b))));
  };
  strasse?.addEventListener("change", filtern);
  km?.addEventListener("change", filtern);
  for (const e of eintraege) {
    const nummer = Number(e.dataset.b);
    e.addEventListener("pointerenter", (z) => z.pointerType === "mouse" && waehlen(nummer));
    e.addEventListener("pointerleave", (z) => z.pointerType === "mouse" && waehlen(null));
    eins(".nr", e)?.addEventListener("click", () => {
      waehlen(nummer, true);
      if (innerWidth < 900) rahmen.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }
  const laden = new IntersectionObserver(
    async ([e]) => {
      if (!e!.isIntersecting) return;
      laden.disconnect();
      const { karteBauen } = await import("./karte.ts");
      karte = await karteBauen(rahmen, (nummer) => {
        const ziel = eintraege.find((z) => Number(z.dataset.b) === nummer);
        eins(".baustellenliste")?.classList.remove("gekuerzt");
        eins("#b-mehr")?.remove();
        waehlen(nummer);
        ziel?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        ziel?.focus({ preventScroll: true });
      });
      if (strasse?.value || km) karte.zeigen(new Set(sichtbare().map((z) => Number(z.dataset.b))));
    },
    { rootMargin: "300px" },
  );
  laden.observe(rahmen);
}

function veranstaltungen(): void {
  const art = eins<HTMLSelectElement>("#f-art");
  const wo = eins<HTMLSelectElement>("#f-wo");
  if (!art || !wo) return;
  const filtern = () => {
    for (const gruppe of alle<HTMLElement>(".gruppe")) {
      const zeilen = alle<HTMLElement>("li", gruppe);
      if (!zeilen.length) continue;
      for (const z of zeilen) z.hidden = Boolean((art.value && z.dataset.art !== art.value) || (wo.value && z.dataset.wo !== wo.value));
      eins(".termine", gruppe)?.classList.remove("gekuerzt");
      eins(".mehr", gruppe)?.remove();
      gruppe.hidden = zeilen.every((z) => z.hidden);
    }
  };
  art.addEventListener("change", filtern);
  wo.addEventListener("change", filtern);
}

function muellzeile(): void {
  eins("#muellzeile")?.addEventListener("click", () => {
    const eintragen = eins<HTMLDetailsElement>("#tonnen-eintragen");
    if (eintragen && eins<HTMLElement>("#abholung")?.hidden) eintragen.open = true;
  });
}

function abfahrtzeile(): void {
  const antwort = eins("#abfahrtzeile .antwort");
  const kurz = eins("#abfahrtkurz");
  if (antwort && kurz) antwort.innerHTML = kurz.innerHTML;
}

function abfahrten(): void {
  abfahrtzeile();
  const wahl = eins<HTMLSelectElement>("#halt");
  wahl?.addEventListener("change", () => {
    merken.schreiben(`halt:${stadt}`, wahl.value);
    void teilLaden("abfahrten").then(() => eins<HTMLSelectElement>("#halt")?.focus());
  });
}

const EINRICHTEN: Record<string, () => void> = {
  heute: () => {
    himmel();
    muellzeile();
    abfahrtzeile();
    muelltafel?.zeigen();
  },
  muell: () => {
    muelltafel?.einrichten();
    lkwLaden();
    muellwagen();
  },
  wetter: verlauf,
  offen: () => {},
  abfahrten,
  baustellen,
  veranstaltungen,
};

function heuteErsetzen(alt: HTMLElement, neu: HTMLElement): void {
  const himmelVon = (teil: HTMLElement) => eins<HTMLElement>("#himmel", teil)?.dataset.himmel;
  if (himmelVon(alt) === himmelVon(neu)) {
    eins(".ansage", alt)!.replaceWith(eins(".ansage", neu)!);
    muellzeile();
    abfahrtzeile();
    muelltafel?.zeigen();
    return;
  }
  const [altesBild, neuesBild] = [eins(".stadtbild", alt), eins(".stadtbild", neu)];
  if (altesBild && neuesBild) neuesBild.replaceWith(altesBild);
  alt.replaceWith(neu);
  EINRICHTEN.heute!();
}

async function teilLaden(name: string): Promise<void> {
  const halt = name === "abfahrten" ? merken.lesen(`halt:${stadt}`) : null;
  const antwort = await fetch(`/teil/${stadt}/${name}${halt ? `?halt=${encodeURIComponent(halt)}` : ""}`).catch(() => null);
  const alt = document.getElementById(name);
  if (!alt) return;
  if (!antwort?.ok) {
    const laedt = eins(".laedt", alt);
    if (laedt) laedt.textContent = "Das lädt gerade nicht. Prüfe deine Verbindung und lade die Seite neu.";
    return;
  }
  const huelle = document.createElement("template");
  huelle.innerHTML = await antwort.text();
  const neu = huelle.content.firstElementChild as HTMLElement;
  if (name === "heute") return heuteErsetzen(alt, neu);
  if (name === "baustellen") karte = null;
  alt.replaceWith(neu);
  mehrKnoepfe(neu);
  EINRICHTEN[name]!();
}

async function nachladen(teile: string[]): Promise<void> {
  if (!teile.length) return;
  await Promise.all(
    teile
      .filter((name) => name !== "heute")
      .map(async (name) => {
        await teilLaden(name);
        if (name === "wetter") await teilLaden("heute");
      }),
  );
  await teilLaden("heute");
}

stadtsucheEinrichten();
oberflaechen();
if (stadt) {
  merken.schreiben("stadt", stadt);
  for (const [name, einrichten] of Object.entries(EINRICHTEN)) if (document.getElementById(name)) einrichten();
  mehrKnoepfe(document);
  void nachladen((haupt.dataset.offen ?? "").split(" ").filter(Boolean));
  let geladen = Date.now();
  let tag = berlinDatum(new Date());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || Date.now() - geladen < VIERTELSTUNDE) return;
    const neuerTag = berlinDatum(new Date()) !== tag;
    [geladen, tag] = [Date.now(), berlinDatum(new Date())];
    void nachladen(Object.keys(EINRICHTEN).filter((name) => document.getElementById(name) && (name !== "muell" || neuerTag)));
  });
  if (document.getElementById("abfahrten")) {
    let zuletzt = Date.now();
    const auffrischen = () => {
      if (document.hidden || document.activeElement?.id === "halt" || Date.now() - zuletzt < MINUTE) return;
      zuletzt = Date.now();
      void teilLaden("abfahrten");
    };
    setInterval(auffrischen, 2 * MINUTE);
    document.addEventListener("visibilitychange", auffrischen);
  }
} else {
  const gemerkt = merken.lesen("stadt");
  if (location.pathname === "/" && !location.search && gemerkt) location.replace(`/${gemerkt}`);
  himmel();
}
