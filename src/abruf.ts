export const wiederholung = { pauseMs: 1000 };

export class AbrufFehler extends Error {}

const warte = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));

export async function abrufen(url: string, zeitlimitMs = 20000, kopf: Record<string, string> = {}): Promise<string> {
  let letzterGrund = "";
  for (let versuch = 0; versuch < 3; versuch++) {
    if (versuch > 0) await warte(wiederholung.pauseMs * 3 ** (versuch - 1));
    try {
      const antwort = await fetch(url, {
        headers: { accept: "application/json, text/csv, */*", ...kopf },
        signal: AbortSignal.timeout(zeitlimitMs),
      });
      if (antwort.ok) return await antwort.text();
      letzterGrund = `HTTP ${antwort.status}`;
      if (antwort.status < 500 && antwort.status !== 429) break;
    } catch (fehler) {
      letzterGrund = fehler instanceof Error ? fehler.message : String(fehler);
    }
  }
  throw new AbrufFehler(letzterGrund);
}

const ZEICHEN: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function nurText(roh: unknown): string {
  return String(roh ?? "")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name: string) => ZEICHEN[name]!)
    .replace(/&#(\d+);/g, (_, zahl: string) => String.fromCodePoint(Number(zahl)))
    .replace(/\s+/g, " ")
    .trim();
}
