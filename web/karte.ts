import type { LatLngExpression, Map as Karte, Marker, Polyline } from "leaflet";

interface Kartenpunkt {
  n: number;
  l: "voll" | "laeuft" | "geplant";
  p: [number, number];
  w: [number, number][][];
  t: string;
}

export interface Baustellenkarte {
  zeigen(nummern: Set<number>): void;
  hervorheben(nummer: number | null, hin: boolean): void;
}

const drehen = ([lon, lat]: [number, number]): LatLngExpression => [lat, lon];
const FARBEN = { voll: "#d4231c", laeuft: "#e08a00", geplant: "#5c6b78" };

function stilLaden(): Promise<void> {
  return new Promise((fertig) => {
    const stil = document.createElement("link");
    stil.rel = "stylesheet";
    stil.href = new URL("./leaflet.css", import.meta.url).href;
    stil.onload = stil.onerror = () => fertig();
    document.head.prepend(stil);
  });
}

export async function karteBauen(rahmen: HTMLElement, gewaehlt: (nummer: number) => void): Promise<Baustellenkarte> {
  const [L] = await Promise.all([import("leaflet"), stilLaden()]);
  const punkte = JSON.parse(rahmen.dataset.punkte!) as Kartenpunkt[];
  const mitte = rahmen.dataset.mitte!.split(",").map(Number) as [number, number];
  const finger = matchMedia("(pointer: coarse)").matches;
  const karte: Karte = L.map(rahmen, { scrollWheelZoom: false, dragging: !finger, attributionControl: false, minZoom: 7, maxZoom: 17, zoomSnap: 0.5 });
  L.tileLayer("/karte/{z}/{x}/{y}.png", { minZoom: 6, maxZoom: 17 }).addTo(karte);
  L.marker(mitte, { icon: L.divIcon({ className: "stadtmarke", html: `<span>${rahmen.dataset.name}</span>`, iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(karte);
  const marken = new Map<number, { marke: Marker; linien: Polyline[] }>();
  for (const b of punkte) {
    const linien = b.w.map((w) => L.polyline(w.map(drehen), { color: FARBEN[b.l], weight: 4, opacity: 0.75, interactive: false }));
    const marke = L.marker(drehen(b.p), { icon: L.divIcon({ className: `marke ${b.l}`, html: String(b.n), iconSize: [28, 28] }), title: b.t, alt: `Baustelle ${b.n}: ${b.t}`, riseOnHover: true });
    marke.on("click", () => gewaehlt(b.n));
    marken.set(b.n, { marke, linien });
  }
  const rahmenVon = (nummern: Set<number>) => L.latLngBounds([mitte, ...punkte.filter((b) => nummern.has(b.n)).map((b) => drehen(b.p) as [number, number])]);
  const zeigen = (nummern: Set<number>) => {
    for (const [n, { marke, linien }] of marken) for (const teil of [...linien, marke]) nummern.has(n) ? teil.addTo(karte) : teil.remove();
    karte.fitBounds(rahmenVon(nummern).pad(0.12), { maxZoom: 13, animate: false });
  };
  zeigen(new Set(punkte.map((b) => b.n)));
  rahmen.classList.add("da");
  return {
    zeigen,
    hervorheben(nummer, hin) {
      for (const [n, { marke, linien }] of marken) {
        marke.getElement()?.classList.toggle("aktiv", n === nummer);
        marke.setZIndexOffset(n === nummer ? 1000 : 0);
        for (const l of linien) l.setStyle({ weight: n === nummer ? 8 : 4, opacity: n === nummer ? 1 : 0.75 });
      }
      const ziel = nummer === null ? undefined : marken.get(nummer);
      if (ziel && hin) karte.setView(ziel.marke.getLatLng(), Math.max(12, karte.getZoom()), { animate: !matchMedia("(prefers-reduced-motion: reduce)").matches });
    },
  };
}
