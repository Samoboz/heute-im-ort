export const ZONE = "Europe/Berlin";

const teile = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function berlinTeile(zeitpunkt: Date): Record<string, string> {
  return Object.fromEntries(teile.formatToParts(zeitpunkt).map((t) => [t.type, t.value]));
}

export function berlinDatum(zeitpunkt: Date): string {
  const t = berlinTeile(zeitpunkt);
  return `${t.year}-${t.month}-${t.day}`;
}

export function berlinStunde(zeitpunkt: Date): number {
  return Number(berlinTeile(zeitpunkt).hour);
}

function versatzMinuten(zeitpunkt: Date): number {
  const t = berlinTeile(zeitpunkt);
  const alsUtc = Date.UTC(+t.year!, +t.month! - 1, +t.day!, +t.hour!, +t.minute!, +t.second!);
  return Math.round((alsUtc - zeitpunkt.getTime()) / 60000);
}

export function ausBerlin(jahr: number, monat: number, tag: number, stunde = 0, minute = 0): Date {
  const naiv = Date.UTC(jahr, monat - 1, tag, stunde, minute);
  const erster = new Date(naiv - versatzMinuten(new Date(naiv)) * 60000);
  return new Date(naiv - versatzMinuten(erster) * 60000);
}

export function tagePlus(datum: string, anzahl: number): string {
  const [j, m, t] = datum.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(j, m - 1, t + anzahl)).toISOString().slice(0, 10);
}

export function wochentagNummer(datum: string): number {
  return new Date(`${datum}T12:00:00Z`).getUTCDay();
}

export function datumText(datum: string, optionen: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", ...optionen }).format(new Date(`${datum}T12:00:00Z`)).replace(/(\d\.) /g, "$1\u00a0");
}

export function uhrzeitText(zeitpunkt: Date): string {
  const t = berlinTeile(zeitpunkt);
  return t.minute === "00" ? `${Number(t.hour)}\u00a0Uhr` : `${Number(t.hour)}:${t.minute}\u00a0Uhr`;
}
