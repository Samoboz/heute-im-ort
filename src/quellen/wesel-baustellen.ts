import { abrufen, nurText } from "../abruf.ts";
import { utm32NachGrad } from "../geo.ts";
import type { Baustelle } from "../modell.ts";
import { ausBerlin } from "../zeit.ts";

const ADRESSE = "https://geoportal.wesel.de/opendata/Baustellen/Baustellen.csv";

export async function weselBaustellenHolen(jetzt: Date): Promise<Baustelle[]> {
  return weselBaustellenLesen(await abrufen(ADRESSE), jetzt);
}

export function weselBaustellenLesen(csv: string, jetzt: Date): Baustelle[] {
  const [kopf, ...zeilen] = csvZeilen(csv.replace(/^\uFEFF/, ""));
  if (!kopf?.includes("rechtswert_epsg25832")) throw new Error("Unbekannter Aufbau der Weseler Baustellendatei");
  return zeilen
    .map((werte) => Object.fromEntries(kopf.map((name, i) => [name, nurText(werte[i])])))
    .filter((z) => z.baustelle && z.rechtswert_epsg25832)
    .map((z) => {
      const punkt = utm32NachGrad(Number(z.rechtswert_epsg25832), Number(z.hochwert_epsg25832));
      const beginn = tagLesen(z.beginn!, false);
      return {
        id: `wesel-${z.linkgis_wesel?.match(/\d+$/)?.[0] ?? z.datensatznummer}`,
        bereich: "baustellen" as const,
        ort: "wesel",
        titel: z.massnahme_art || "Baustelle",
        beginn: beginn ?? jetzt.toISOString(),
        ende: tagLesen(z.ende!, true),
        ganztaegig: true,
        koordinaten: punkt,
        quelle: "wesel-baustellen",
        originallink: z.linkgis_wesel!,
        abgerufenAm: jetzt.toISOString(),
        strasse: z.baustelle!,
        abschnitt: z.ortsteil!,
        richtungen: [],
        sperrung: /vollsperrung/i.test(z.verkehrseinschraenkungen ?? "") ? ("voll" as const) : ("keine" as const),
        geplant: beginn !== null && new Date(beginn) > jetzt,
        kurz: false,
        linien: [[punkt]],
      };
    })
    .filter((b) => !b.ende || new Date(b.ende) > jetzt);
}

function tagLesen(wert: string, tagesende: boolean): string | null {
  const t = wert.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!t) return null;
  return ausBerlin(+t[1]!, +t[2]!, +t[3]!, tagesende ? 23 : 0, tagesende ? 59 : 0).toISOString();
}

function csvZeilen(text: string): string[][] {
  const zeilen: string[][] = [[""]];
  let inAnfuehrung = false;
  for (let i = 0; i < text.length; i++) {
    const zeichen = text[i]!;
    const zeile = zeilen.at(-1)!;
    if (zeichen === '"') {
      if (inAnfuehrung && text[i + 1] === '"') {
        zeile[zeile.length - 1] += '"';
        i++;
      } else inAnfuehrung = !inAnfuehrung;
    } else if (zeichen === ";" && !inAnfuehrung) zeile.push("");
    else if (zeichen === "\n" && !inAnfuehrung) zeilen.push([""]);
    else if (zeichen !== "\r") zeile[zeile.length - 1] += zeichen;
  }
  return zeilen.filter((z) => z.some(Boolean));
}
