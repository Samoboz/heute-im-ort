import { abrufen, nurText } from "../abruf.ts";
import type { Notfallmeldung } from "../modell.ts";

interface Rohmeldung {
  id: string;
  payload: { type?: string; data: { headline: string; provider: string; severity?: string; msgType?: string; valid?: boolean } };
  i18nTitle?: { de?: string };
  sent: string;
}

const ABSENDER: Record<string, string> = { MOWAS: "Katastrophenschutz", KATWARN: "Katwarn", BIWAPP: "Biwapp", LHP: "Hochwasserzentrale", POLICE: "Polizei" };

export const notfallHolen = async (ags: string) => notfallLesen(await abrufen(`https://warnung.bund.de/api31/dashboard/${ags.slice(0, 5)}0000000.json`));

export function notfallLesen(text: string): Notfallmeldung[] {
  const liste = JSON.parse(text) as Rohmeldung[];
  if (!Array.isArray(liste)) throw new Error("Unbekannter Aufbau der Warnmeldungen");
  return liste
    .filter(({ payload: { type, data } }) => data.provider !== "DWD" && data.valid !== false && data.msgType !== "Cancel" && type !== "CANCEL")
    .map(({ id, payload: { data }, i18nTitle, sent }) => ({
      id,
      titel: nurText(i18nTitle?.de ?? data.headline).replace(/^\d+\. AKTUALISIERUNG: /i, ""),
      absender: ABSENDER[data.provider] ?? "Bevölkerungsschutz",
      ernst: /severe|extreme/i.test(data.severity ?? ""),
      seit: sent,
    }))
    .sort((a, b) => Number(b.ernst) - Number(a.ernst) || b.seit.localeCompare(a.seit));
}
