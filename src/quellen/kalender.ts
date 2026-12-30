import { abrufen, nurText } from "../abruf.ts";
import type { Ferientag } from "../modell.ts";
import { berlinDatum, tagePlus } from "../zeit.ts";

interface Roheintrag {
  startDate: string;
  endDate: string;
  regionalScope: string;
  name: { language: string; text: string }[];
}

export async function kalenderHolen(land: string, jetzt: Date): Promise<Ferientag[]> {
  const heute = berlinDatum(jetzt);
  const auswahl = `countryIsoCode=DE&subdivisionCode=DE-${land}&languageIsoCode=DE&validFrom=${tagePlus(heute, -7)}&validTo=${tagePlus(heute, 365)}`;
  const [feiertage, ferien] = await Promise.all([
    abrufen(`https://openholidaysapi.org/PublicHolidays?${auswahl}`),
    abrufen(`https://openholidaysapi.org/SchoolHolidays?${auswahl}`),
  ]);
  return kalenderLesen(feiertage, ferien);
}

export function kalenderLesen(feiertage: string, ferien: string): Ferientag[] {
  const wandeln = (text: string, art: Ferientag["art"]) =>
    (JSON.parse(text) as Roheintrag[])
      .filter((e) => e.regionalScope !== "Local")
      .map((e) => ({ name: nurText(e.name[0]?.text), beginn: e.startDate, ende: e.endDate, art }));
  return [...wandeln(feiertage, "feiertag"), ...wandeln(ferien, "ferien")].sort((a, b) => a.beginn.localeCompare(b.beginn));
}
