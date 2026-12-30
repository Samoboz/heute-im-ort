interface Treffer {
  id: string;
  name: string;
  zusatz: string;
}
type Lage = [id: string, name: string, lat: number, lon: number];

const PAUSE_BEIM_TIPPEN = 120;
const entfernung = (lat: number, lon: number, e: Lage) => Math.hypot((e[2] - lat) * 111.2, (e[3] - lon) * 111.2 * Math.cos((lat * Math.PI) / 180));

export function stadtsucheEinrichten(): void {
  const fenster = document.querySelector<HTMLDialogElement>("#stadtsuche");
  const feld = document.querySelector<HTMLInputElement>("#suchfeld");
  const treffer = document.querySelector<HTMLUListElement>("#treffer");
  const meldung = document.querySelector<HTMLParagraphElement>("#suchmeldung");
  const naehe = document.querySelector<HTMLButtonElement>("#naehe");
  if (!fenster || !feld || !treffer || !meldung || !naehe) return;
  let aktiv = 0;
  let warten = 0;
  let laufend = new AbortController();

  const markieren = (n: number) => {
    const zeilen = [...treffer.children];
    aktiv = Math.max(0, Math.min(zeilen.length - 1, n));
    zeilen.forEach((z, i) => z.setAttribute("aria-selected", String(i === aktiv)));
    if (zeilen[aktiv]) feld.setAttribute("aria-activedescendant", zeilen[aktiv].id);
    else feld.removeAttribute("aria-activedescendant");
    zeilen[aktiv]?.scrollIntoView({ block: "nearest" });
  };
  const zeigen = (orte: Treffer[]) => {
    treffer.replaceChildren(
      ...orte.map((o, i) => {
        const zeile = document.createElement("li");
        zeile.id = `t${i}`;
        zeile.role = "option";
        const link = document.createElement("a");
        link.href = `/${o.id}`;
        link.tabIndex = -1;
        const name = document.createElement("strong");
        name.textContent = o.name;
        const zusatz = document.createElement("span");
        zusatz.textContent = o.zusatz;
        link.append(name, zusatz);
        zeile.append(link);
        return zeile;
      }),
    );
    markieren(0);
  };
  const suchen = async () => {
    laufend.abort();
    laufend = new AbortController();
    const { signal } = laufend;
    try {
      const antwort = await fetch(`/api/suche?frage=${encodeURIComponent(feld.value.trim())}`, { signal });
      if (!antwort.ok) throw new Error();
      const orte = (await antwort.json()) as Treffer[];
      if (signal.aborted) return;
      meldung.textContent = orte.length ? "" : "Dazu finden wir keinen Ort. Prüfe die Schreibweise oder nimm die Postleitzahl.";
      zeigen(orte);
    } catch {
      if (!signal.aborted) meldung.textContent = "Die Suche antwortet gerade nicht. Versuch es gleich noch einmal.";
    }
  };

  document.addEventListener("click", (e) => {
    const ziel = e.target as Element;
    const mitStandort = ziel.closest(".standort") !== null;
    if (mitStandort || ziel.closest("#ortstafel, .ortswechsel")) {
      fenster.showModal();
      feld.value = "";
      if (mitStandort) return naehe.click();
      feld.focus();
      void suchen();
    } else if (ziel === fenster) fenster.close();
  });
  feld.addEventListener("input", () => {
    clearTimeout(warten);
    warten = window.setTimeout(suchen, PAUSE_BEIM_TIPPEN);
  });
  feld.addEventListener("keydown", async (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      markieren(aktiv + (e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(warten);
      if (feld.value.trim()) await suchen();
      treffer.children[aktiv]?.querySelector("a")?.click();
    }
  });
  naehe.addEventListener("click", () => {
    if (!navigator.geolocation) return void (meldung.textContent = "Dein Browser gibt keinen Standort weiter. Tippe den Namen ein.");
    meldung.textContent = "Standort wird gesucht.";
    navigator.geolocation.getCurrentPosition(
      async ({ coords: { latitude, longitude } }) => {
        const antwort = await fetch("/api/staedte").catch(() => null);
        if (!antwort?.ok) return void (meldung.textContent = "Die Ortsliste lädt gerade nicht. Versuch es gleich noch einmal.");
        const nah = ((await antwort.json()) as Lage[]).map((e) => [entfernung(latitude, longitude, e), e] as const).sort((a, b) => a[0] - b[0]).slice(0, 6);
        meldung.textContent = "Diese Orte liegen am nächsten:";
        zeigen(nah.map(([km, [id, name]]) => ({ id, name, zusatz: km < 1 ? "hier" : `${Math.round(km)} km entfernt` })));
      },
      () => (meldung.textContent = "Der Standort ist nicht freigegeben. Tippe den Namen ein."),
      { maximumAge: 600000, timeout: 10000 },
    );
  });
}
