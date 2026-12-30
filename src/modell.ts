export type BereichName = "muell" | "baustellen" | "veranstaltungen";
export type Ortsart = "apotheke" | "wertstoffhof" | "markt" | "rathaus" | "buecherei" | "schwimmbad" | "supermarkt" | "baeckerei";
export type QuellenName =
  | "autobahn"
  | "wesel-baustellen"
  | "berlin-baustellen"
  | "muenchen-baustellen"
  | "dortmund-baustellen"
  | "rostock-baustellen"
  | "moers-veranstaltungen"
  | "koeln-veranstaltungen"
  | "neuss-veranstaltungen"
  | "ingolstadt-veranstaltungen"
  | "rlp-veranstaltungen"
  | "wuerzburg-muell";
export type Wand = "klinker" | "backstein" | "sandstein";

export interface OffizielleSeite {
  titel: string;
  anbieter: string;
  url: string;
}

export interface Bereich {
  daten: QuellenName[];
  links: OffizielleSeite[];
  hinweis: string | null;
}

export interface Stadtbild {
  datei: string;
  breite: number;
  hoehe: number;
  freigestellt: boolean;
  mitte: number;
  motiv: string;
  autor: string;
  lizenz: string;
  lizenzUrl: string | null;
  seite: string;
}

export interface Stadt {
  id: string;
  ags: string;
  name: string;
  stadtrecht: boolean;
  land: string;
  kreis: string | null;
  lat: number;
  lon: number;
  einwohner: number;
  autobahnen: string[];
  wand: Wand;
  webseite: string | null;
  kreisWebseite: string | null;
  bild: Stadtbild | null;
  bereiche: Record<BereichName, Bereich>;
}

export type Punkt = [number, number];

export interface Eintrag {
  id: string;
  bereich: BereichName;
  ort: string | null;
  titel: string;
  beginn: string;
  ende: string | null;
  ganztaegig: boolean;
  koordinaten: Punkt | null;
  quelle: string;
  originallink: string;
  abgerufenAm: string;
}

export interface Baustelle extends Eintrag {
  bereich: "baustellen";
  strasse: string;
  abschnitt: string;
  richtungen: string[];
  sperrung: "voll" | "anschluss" | "richtung" | "halb" | "keine";
  geplant: boolean;
  kurz: boolean;
  linien: Punkt[][];
}

export interface OrtBaustelle extends Baustelle {
  nummer: number;
  km: number;
  naechster: Punkt;
}

export interface Veranstaltung extends Eintrag {
  bereich: "veranstaltungen";
  art: string | null;
  dauerhaft: boolean;
  gemeinde?: string;
  weitere?: number;
}

export interface Wetterstunde {
  zeit: string;
  temperatur: number;
  regen: number;
  regenrisiko: number | null;
  bewoelkung: number;
  wind: number;
  zustand: string;
}

export interface Wettertag {
  datum: string;
  tiefst: number;
  hoechst: number;
  regen: number;
  zustand: string;
}

export interface Warnung {
  titel: string;
  text: string;
  stufe: string;
  beginn: string;
  ende: string | null;
}

export interface Notfallmeldung {
  id: string;
  titel: string;
  absender: string;
  ernst: boolean;
  seit: string;
}

export interface Wetter {
  jetzt: { temperatur: number; zustand: string; bewoelkung: number; wind: number };
  stunden: Wetterstunde[];
  tage: Wettertag[];
}

export interface Ferientag {
  name: string;
  beginn: string;
  ende: string;
  art: "feiertag" | "ferien";
}

export interface Lieferung<T> {
  wert: T | null;
  stand: string | null;
  stoerung: boolean;
}

export interface Baustellenlieferung extends Lieferung<OrtBaustelle[]> {
  fehlend: string[];
}

export interface Lage {
  wetter: Lieferung<Wetter>;
  warnungen: Lieferung<Warnung[]>;
  notfall: Lieferung<Notfallmeldung[]>;
  baustellen: Baustellenlieferung;
  veranstaltungen: Lieferung<Veranstaltung[]>;
  kalender: Lieferung<Ferientag[]>;
}

export interface Abholung {
  datum: string;
  titel: string;
}
