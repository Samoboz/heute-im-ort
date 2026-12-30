export type Farbe = [number, number, number];

export interface Himmelsbild {
  oben: Farbe;
  mitte: Farbe;
  unten: Farbe;
  wolkeHell: Farbe;
  wolkeDunkel: Farbe;
  schrift: "hell" | "dunkel";
  foto: { helligkeit: number; saettigung: number; ton: Farbe; tonstaerke: number };
}

type Stufe = [hoehe: number, oben: Farbe, mitte: Farbe, unten: Farbe];

const TAG_AB = 0;

const DUNKEL: Stufe[] = [
  [-18, [8, 15, 36], [18, 31, 62], [62, 66, 96]],
  [-9, [12, 24, 54], [30, 48, 90], [84, 88, 124]],
  [-4, [20, 34, 72], [48, 60, 106], [190, 122, 108]],
  [-0.5, [32, 54, 98], [74, 84, 128], [240, 158, 104]],
  [TAG_AB, [44, 76, 124], [84, 106, 146], [250, 196, 138]],
];

const HELL: Stufe[] = [
  [TAG_AB, [120, 164, 206], [170, 196, 216], [250, 214, 168]],
  [10, [104, 158, 212], [160, 198, 228], [214, 228, 234]],
  [30, [84, 148, 214], [142, 192, 232], [204, 226, 240]],
];

const BEDECKT: Record<"nacht" | "daemmerung" | "tag", [Farbe, Farbe, Farbe]> = {
  nacht: [[20, 28, 44], [36, 45, 64], [78, 78, 92]],
  daemmerung: [[54, 64, 84], [80, 88, 108], [146, 134, 138]],
  tag: [[158, 172, 184], [182, 194, 203], [208, 215, 220]],
};

const mischen = (a: Farbe, b: Farbe, t: number): Farbe => a.map((v, i) => v + (b[i]! - v) * t) as Farbe;
const grenzen = (t: number) => Math.min(1, Math.max(0, t));

function stufe(stufen: Stufe[], hoehe: number): [Farbe, Farbe, Farbe] {
  const ueber = stufen.findIndex((s) => s[0] >= hoehe);
  if (ueber === 0) return [stufen[0]![1], stufen[0]![2], stufen[0]![3]];
  const [a, b] = ueber < 0 ? [stufen.at(-1)!, stufen.at(-1)!] : [stufen[ueber - 1]!, stufen[ueber]!];
  const t = a === b ? 0 : (hoehe - a[0]) / (b[0] - a[0]);
  return [mischen(a[1], b[1], t), mischen(a[2], b[2], t), mischen(a[3], b[3], t)];
}

export function himmelsbild(sonnenhoehe: number, wolken: number): Himmelsbild {
  const hell = sonnenhoehe >= TAG_AB;
  const klar = stufe(hell ? HELL : DUNKEL, sonnenhoehe);
  const abend = grenzen((sonnenhoehe + 9) / 9);
  const grau = hell ? BEDECKT.tag : (BEDECKT.nacht.map((f, i) => mischen(f, BEDECKT.daemmerung[i]!, abend)) as [Farbe, Farbe, Farbe]);
  const anteil = grenzen(wolken / 100) ** 1.6 * 0.92;
  const [oben, mitte, unten] = klar.map((f, i) => mischen(f, grau[i]!, anteil)) as [Farbe, Farbe, Farbe];
  return {
    oben,
    mitte,
    unten,
    wolkeHell: hell ? mischen([252, 253, 254], [214, 221, 226], anteil) : mischen([62, 72, 96], [132, 104, 116], abend),
    wolkeDunkel: hell ? mischen([188, 202, 215], [146, 160, 172], anteil) : mischen([13, 18, 29], [50, 56, 82], abend),
    schrift: hell ? "dunkel" : "hell",
    foto: hell
      ? { helligkeit: 1.02 - anteil * 0.1, saettigung: 1.05 - anteil * 0.25, ton: [120, 134, 146], tonstaerke: anteil * 0.14 }
      : {
          helligkeit: 0.62 + abend * 0.2,
          saettigung: 0.7 + abend * 0.2,
          ton: mischen([74, 104, 176], [214, 120, 82], abend * (1 - anteil * 0.7)),
          tonstaerke: 0.86 - abend * 0.5,
        },
  };
}

export const alsCss = (f: Farbe) => `rgb(${f.map((v) => Math.round(v)).join(" ")})`;
