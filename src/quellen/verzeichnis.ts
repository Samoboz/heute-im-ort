import type { Baustelle, QuellenName, Veranstaltung } from "../modell.ts";
import { moersVeranstaltungenHolen } from "./moers-veranstaltungen.ts";
import { berlinBaustellenHolen, dortmundBaustellenHolen, muenchenBaustellenHolen, rostockBaustellenHolen } from "./stadtbaustellen.ts";
import { ingolstadtVeranstaltungenHolen, koelnVeranstaltungenHolen, neussVeranstaltungenHolen, rlpVeranstaltungenHolen } from "./stadtveranstaltungen.ts";
import { weselBaustellenHolen } from "./wesel-baustellen.ts";
import { type Abfuhrplan, wuerzburgMuellHolen } from "./wuerzburg-muell.ts";

export interface Stadtquelle<T> {
  anbieter: string;
  lizenz: string;
  lizenzUrl: string;
  holen: (jetzt: Date) => Promise<T[]>;
}

const ZERO = { lizenz: "Datenlizenz Deutschland Zero 2.0", lizenzUrl: "https://www.govdata.de/dl-de/zero-2-0" };
const NAMENSNENNUNG = { lizenz: "Datenlizenz Deutschland Namensnennung 2.0", lizenzUrl: "https://www.govdata.de/dl-de/by-2-0" };
const CC_BY = { lizenz: "CC BY 4.0", lizenzUrl: "https://creativecommons.org/licenses/by/4.0/deed.de" };
const CC0 = { lizenz: "CC0", lizenzUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.de" };

export const STADTBAUSTELLEN: Partial<Record<QuellenName, Stadtquelle<Baustelle>>> = {
  "wesel-baustellen": { anbieter: "Stadt Wesel", ...ZERO, holen: weselBaustellenHolen },
  "berlin-baustellen": { anbieter: "Digitale Plattform Stadtverkehr Berlin", ...NAMENSNENNUNG, holen: berlinBaustellenHolen },
  "muenchen-baustellen": { anbieter: "Landeshauptstadt München", ...NAMENSNENNUNG, holen: muenchenBaustellenHolen },
  "dortmund-baustellen": { anbieter: "Stadt Dortmund", ...ZERO, holen: dortmundBaustellenHolen },
  "rostock-baustellen": { anbieter: "Hanse- und Universitätsstadt Rostock", ...CC0, holen: rostockBaustellenHolen },
};

export const STADTVERANSTALTUNGEN: Partial<Record<QuellenName, Stadtquelle<Veranstaltung>>> = {
  "moers-veranstaltungen": { anbieter: "Stadt Moers", ...ZERO, holen: moersVeranstaltungenHolen },
  "koeln-veranstaltungen": { anbieter: "Stadt Köln", ...ZERO, holen: koelnVeranstaltungenHolen },
  "neuss-veranstaltungen": { anbieter: "Stadt Neuss", ...CC_BY, holen: neussVeranstaltungenHolen },
  "ingolstadt-veranstaltungen": { anbieter: "IFG Ingolstadt AöR", ...CC_BY, holen: ingolstadtVeranstaltungenHolen },
  "rlp-veranstaltungen": { anbieter: "rlpDirekt, Land Rheinland-Pfalz", ...ZERO, holen: rlpVeranstaltungenHolen },
};

export interface Muellquelle {
  anbieter: string;
  lizenz: string;
  lizenzUrl: string;
  frage: string;
  holen: (jetzt: Date) => Promise<Abfuhrplan>;
}

export const STADTMUELL: Partial<Record<QuellenName, Muellquelle>> = {
  "wuerzburg-muell": { anbieter: "Stadt Würzburg", ...NAMENSNENNUNG, frage: "Dein Stadtteil", holen: wuerzburgMuellHolen },
};
